import crypto from 'crypto';
import jwt from 'jsonwebtoken';

// ============================================================================
// 1. REAL FIREBASE ID TOKEN CRYPTOGRAPHIC VERIFICATION (RS256 + GOOGLE X.509)
// ============================================================================
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiry = 0;

async function fetchFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cachedCertsExpiry) {
    return cachedCerts;
  }

  const res = await fetch(FIREBASE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase public signing keys (HTTP ${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, parseInt(maxAgeMatch[1], 10)) : 3600;

  cachedCerts = certs;
  cachedCertsExpiry = now + maxAgeSec * 1000;
  return certs;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  picture?: string;
  authTime?: number;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string
): Promise<VerifiedFirebaseToken> {
  if (!idToken || typeof idToken !== 'string' || idToken.split('.').length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }

  const decodedComplete = jwt.decode(idToken, { complete: true }) as {
    header?: { alg?: string; kid?: string };
    payload?: Record<string, any>;
  } | null;

  if (!decodedComplete?.header?.kid || decodedComplete.header.alg !== 'RS256') {
    throw new Error('Invalid Firebase ID token header or signing algorithm.');
  }

  let certs = await fetchFirebasePublicCerts(false);
  let publicCert = certs[decodedComplete.header.kid];
  if (!publicCert) {
    // Handle Google key rotation gracefully
    certs = await fetchFirebasePublicCerts(true);
    publicCert = certs[decodedComplete.header.kid];
  }
  if (!publicCert) {
    throw new Error('Unknown Firebase signing key ID.');
  }

  const verified = jwt.verify(idToken, publicCert, {
    algorithms: ['RS256'],
    audience: expectedProjectId,
    issuer: `https://securetoken.google.com/${expectedProjectId}`,
  }) as Record<string, any>;

  const uid = typeof verified.sub === 'string' && verified.sub.trim() ? verified.sub.trim() : '';
  const email = typeof verified.email === 'string' ? verified.email.toLowerCase().trim() : '';

  if (!uid || !email) {
    throw new Error('Firebase ID token is missing required user claims.');
  }
  if (verified.email_verified !== true) {
    throw new Error('Your Google account email must be verified to access the admin portal.');
  }

  return {
    uid,
    email,
    emailVerified: true,
    name: typeof verified.name === 'string' ? verified.name : undefined,
    picture: typeof verified.picture === 'string' ? verified.picture : undefined,
    authTime: typeof verified.auth_time === 'number' ? verified.auth_time : undefined,
  };
}

// ============================================================================
// 2. RFC 6238 TOTP (GOOGLE AUTHENTICATOR / AUTHY / MICROSOFT AUTHENTICATOR)
// ============================================================================
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  // 160-bit cryptographically random secret (RFC 4226 / RFC 6238 recommended length)
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(
  email: string,
  secretBase32: string,
  issuer: string = 'Tizzitech Admin'
): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(email)}`;
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

function generateTotpForStep(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = (binary % 1_000_000).toString().padStart(6, '0');
  return otp;
}

export function verifyTotpCode(
  secretBase32: string,
  submittedCode: string,
  window: number = 1,
  lastUsedStep?: number | null
): { valid: boolean; matchedStep?: number; replayed?: boolean } {
  const cleanCode = String(submittedCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleanCode)) {
    return { valid: false };
  }

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const submittedBuf = Buffer.from(cleanCode, 'utf8');

  for (let delta = -window; delta <= window; delta++) {
    const step = currentStep + delta;
    const expected = generateTotpForStep(secretBase32, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      submittedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(submittedBuf, expectedBuf)
    ) {
      if (typeof lastUsedStep === 'number' && step <= lastUsedStep) {
        return { valid: false, replayed: true };
      }
      return { valid: true, matchedStep: step };
    }
  }

  return { valid: false };
}

// ============================================================================
// 3. AES-256-GCM ENCRYPTION FOR TOTP SECRETS AT REST
// ============================================================================
function deriveAesKey(keyMaterial: string): Buffer {
  return crypto.createHash('sha256').update(`tizzitech-totp-key:${keyMaterial}`).digest();
}

export function encryptTotpSecret(plaintextSecret: string, keyMaterial: string): string {
  const key = deriveAesKey(keyMaterial);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintextSecret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptTotpSecret(payload: string, keyMaterial: string): string {
  const parts = String(payload || '').split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted secret format.');
  }
  const key = deriveAesKey(keyMaterial);
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const encrypted = Buffer.from(parts[3], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

// ============================================================================
// 4. ADMIN PASSWORD POLICY
// ============================================================================
export function validateStrongAdminPassword(password: string): string | null {
  if (typeof password !== 'string' || password.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character (e.g. !@#$%).';
  }
  return null;
}
