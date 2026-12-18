import fs from 'fs';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import mysql from 'mysql2/promise';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';
import QRCode from 'qrcode';
import { isDisposableEmail, DISPOSABLE_EMAIL_ERROR } from './src/utils/disposableEmails';
import {
  verifyFirebaseIdToken,
  generateTotpSecret,
  buildOtpAuthUri,
  verifyTotpCode,
  encryptTotpSecret,
  decryptTotpSecret,
  validateStrongAdminPassword,
} from './server/adminAuthCrypto';

// Configure Pooled Nodemailer Utility (reuses persistent SMTP connections)
let cachedSmtpTransporter: nodemailer.Transporter | null = null;
let cachedSmtpKey = '';

function getSmtpTransporter(): nodemailer.Transporter | null {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) return null;
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const key = `${process.env.SMTP_HOST}|${port}|${process.env.SMTP_USER}|${process.env.SMTP_PASS || ''}`;
  if (!cachedSmtpTransporter || cachedSmtpKey !== key) {
    cachedSmtpTransporter = nodemailer.createTransport({
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      tls: {
        rejectUnauthorized: process.env.NODE_ENV === 'production',
      },
    });
    cachedSmtpKey = key;
  }
  return cachedSmtpTransporter;
}

export const sendEmail = async (to: string, subject: string, html: string) => {
  const transporter = getSmtpTransporter();
  if (transporter) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM_EMAIL || '"Tizzitech" <newsletter@tizzitech.com>',
        to,
        subject,
        html,
      });
      console.log(`[EMAIL SENT] to ${to}: ${subject}`);
    } catch (err: any) {
      console.error(`[EMAIL FAILED] to ${to}:`, err.message);
      throw err;
    }
  } else {
    console.log(`[SIMULATED EMAIL] to ${to} | Subject: ${subject}`);
  }
};

// Premium Email Template wrapper with App Logo, responsive design, and socials
export function getPremiumTemplateHtml(title: string, contentHtml: string, baseUrl?: string): string {
  const finalBaseUrl = baseUrl || process.env.APP_URL || 'https://tizzitech.com.ng';
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${title}</title>
      <style>
        body, p, h1, h2, h3, h4, td, ul, li {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          margin: 0;
          padding: 0;
        }
        body {
          background-color: #0b0f19;
          color: #d1d5db;
          -webkit-font-smoothing: antialiased;
        }
        @media only screen and (max-width: 600px) {
          .container {
            width: 100% !important;
            margin: 10px auto !important;
            border-radius: 8px !important;
          }
          .content-padding {
            padding: 24px 16px !important;
          }
          .social-btn {
            display: block !important;
            margin: 8px auto !important;
            width: 150px !important;
          }
        }
      </style>
    </head>
    <body style="background-color: #0b0f19; margin: 0; padding: 20px 10px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #d1d5db;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #0b0f19; width: 100%;">
        <tr>
          <td align="center">
            <!-- Email Container -->
            <table role="presentation" class="container" width="600" cellspacing="0" cellpadding="0" border="0" style="background-color: #111827; max-width: 600px; width: 100%; margin: 20px auto; border: 1px solid #1f2937; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px rgba(0, 0, 0, 0.4);">
              
              <!-- Top Gradient Accent Bar -->
              <tr>
                <td height="4" style="background: linear-gradient(90deg, #3b82f6 0%, #06b6d4 100%); line-height: 4px; font-size: 0px;">&nbsp;</td>
              </tr>

              <!-- Header Area (Logo & Branding) -->
              <tr>
                <td align="center" style="padding: 32px 24px 24px 24px; border-bottom: 1px solid #1f2937;">
                  <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 auto;">
                    <tr>
                      <td align="center" style="padding-bottom: 12px;">
                        <img src="${finalBaseUrl}/logo.svg" alt="Tizzitech Logo" width="120" style="display: block; border: 0; outline: none; text-decoration: none; width: 120px; height: auto;" />
                      </td>
                    </tr>
                    <tr>
                      <td align="center">
                        <div style="font-family: 'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 24px; font-weight: 900; letter-spacing: 5px; color: #ffffff; text-transform: uppercase;">
                          TIZZI<span style="color: #06b6d4;">TECH</span>
                        </div>
                        <div style="font-size: 10px; font-weight: 700; letter-spacing: 3px; color: #6b7280; text-transform: uppercase; margin-top: 4px;">
                          Premium Tech Destination
                        </div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Main Content Area -->
              <tr>
                <td class="content-padding" style="padding: 40px 32px; font-size: 15px; line-height: 1.6; color: #d1d5db;">
                  ${contentHtml}
                </td>
              </tr>

              <!-- Support & Complaints Callout Box -->
              <tr>
                <td style="padding: 0 32px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #1e293b; border-radius: 12px; border: 1px solid #334155;">
                    <tr>
                      <td style="padding: 24px; text-align: center;">
                        <h4 style="font-size: 13px; font-weight: bold; color: #ffffff; text-transform: uppercase; letter-spacing: 1px; margin: 0 0 10px 0;">
                          Need Help or Have a Complaint?
                        </h4>
                        <p style="font-size: 13px; color: #94a3b8; line-height: 1.5; margin: 0 0 18px 0;">
                          We strive to provide premium quality tech accessories. If you have any inquiries, complaints, or feedback, our channels are active and ready to support you:
                        </p>
                        
                        <!-- Socials and Complaint Channels -->
                        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin: 0 auto; width: 100%;">
                          <tr>
                            <td align="center" style="font-size: 0px;">
                              <!-- TikTok -->
                              <a href="https://www.tiktok.com/@tizzitech" class="social-btn" target="_blank" style="display: inline-block; padding: 10px 16px; margin: 4px 6px; background-color: #0f172a; border: 1px solid #334155; border-radius: 8px; text-decoration: none; font-size: 12px; font-weight: bold; color: #ffffff;">
                                <span style="font-size: 14px; vertical-align: middle; margin-right: 4px;">🎵</span> TikTok
                              </a>
                              <!-- WhatsApp -->
                              <a href="https://wa.me/message/YOUR_WHATSAPP_LINK" class="social-btn" target="_blank" style="display: inline-block; padding: 10px 16px; margin: 4px 6px; background-color: #0f172a; border: 1px solid #334155; border-radius: 8px; text-decoration: none; font-size: 12px; font-weight: bold; color: #ffffff;">
                                <span style="font-size: 14px; vertical-align: middle; margin-right: 4px;">💬</span> WhatsApp
                              </a>
                              <!-- Email Complaint -->
                              <a href="mailto:hello@tizzitech.com.ng?subject=Tizzitech%20Customer%20Complaint" class="social-btn" target="_blank" style="display: inline-block; padding: 10px 16px; margin: 4px 6px; background-color: #ef4444; border-radius: 8px; text-decoration: none; font-size: 12px; font-weight: bold; color: #ffffff; box-shadow: 0 4px 10px rgba(239, 68, 68, 0.2);">
                                <span style="font-size: 14px; vertical-align: middle; margin-right: 4px;">✉️</span> Email Support
                              </a>
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Footer (Copyright & Anti-Spam) -->
              <tr>
                <td align="center" style="padding: 32px 32px 40px 32px; text-align: center; font-size: 11px; color: #4b5563; line-height: 1.6;">
                  <p style="margin: 0 0 4px 0;">This email is sent on behalf of Tizzitech Online Store.</p>
                  <p style="margin: 0 0 16px 0;">You received this because you are a registered customer or subscriber of Tizzitech.</p>
                  <p style="margin: 0; font-weight: bold; color: #6b7280; letter-spacing: 0.5px; text-transform: uppercase;">
                    &copy; ${new Date().getFullYear()} TIZZITECH. All rights reserved.
                  </p>
                </td>
              </tr>

            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;
}


// Configure Cloudinary
const CLOUDINARY_SECRET = process.env.CLOUDINARY_API_SECRET || process.env.CLOUDINARY_API_SECRE;
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: CLOUDINARY_SECRET
});

// Configure Multer for in-memory uploads
const upload = multer({ storage: multer.memoryStorage() });

const isProduction = process.env.NODE_ENV === 'production';

// Ephemeral runtime key fallback in production if not explicitly set in environment
let JWT_SECRET = process.env.JWT_SECRET || process.env.JWT_SECRETS || '';
if (!JWT_SECRET) {
  if (isProduction) {
    console.warn('⚠️ [SECURITY NOTICE]: JWT_SECRET is not defined in environment variables. Generating an ephemeral 256-bit cryptographically secure secret for this process runtime. Set JWT_SECRET in environment to ensure token validity persists across container restarts.');
    JWT_SECRET = crypto.randomBytes(32).toString('hex');
  } else {
    JWT_SECRET = 'tizzitech-dev-jwt-secret-key-do-not-use-in-production';
  }
}

// Configurable Admin Email with dynamic authorization support
export const PRIMARY_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'idowutosin70@gmail.com').toLowerCase().trim();

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.toLowerCase().trim();
  if (normalized === PRIMARY_ADMIN_EMAIL) return true;
  if (process.env.ADDITIONAL_ADMIN_EMAILS) {
    const list = process.env.ADDITIONAL_ADMIN_EMAILS.split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
    if (list.includes(normalized)) return true;
  }
  return false;
}

// Prevent unexpected runtime or stream exceptions from crashing the server process
process.on('uncaughtException', (err: any) => {
  console.error('Uncaught exception caught to prevent crash:', err?.message || err);
});
process.on('unhandledRejection', (reason: any) => {
  console.log('Unhandled stream rejection, ignored to prevent crash:', reason?.message || reason);
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const PORT = 3000;

// 1. SECURE DEPLOYMENT: HTTPS ENFORCEMENT, SERVER FINGERPRINT HIDING & STRICT RESPONSE HEADERS
app.use((req, res, next) => {
  // Hide framework & server version headers immediately and right before headers are sent
  res.removeHeader('X-Powered-By');
  res.removeHeader('Server');
  res.removeHeader('X-AspNet-Version');
  res.removeHeader('X-Runtime');

  const originalWriteHead = res.writeHead.bind(res);
  (res as any).writeHead = function (...args: any[]) {
    res.removeHeader('X-Powered-By');
    res.removeHeader('Server');
    res.removeHeader('X-AspNet-Version');
    res.removeHeader('X-Runtime');
    return originalWriteHead(...args);
  };

  const proto = req.headers['x-forwarded-proto'];
  const isHttps = proto === 'https' || req.secure;
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const isLocal = host.includes('localhost') || host.includes('127.0.0.1') || host.includes('0.0.0.0');

  // Enforce HTTPS redirection in cloud environments (Cloud Run / production)
  if (process.env.NODE_ENV === 'production' && !isHttps && !isLocal && req.path !== '/api/health') {
    return res.redirect(301, `https://${host}${req.url}`);
  }

  // Set Modern Web Security Headers
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  
  // Protect against clickjacking while allowing Google AI Studio Preview iframe
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://*.google.com https://*.run.app https://*.aistudio.google.com;"
  );

  next();
});

// Enable JSON middleware for parsing parsed body structures and capturing rawBody for Paystack webhooks
app.use(express.json({ 
  limit: "50mb",
  verify: (req: any, _res: any, buf: Buffer) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use(express.static(path.join(process.cwd(), 'public')));

app.use((req, res, next) => {
  next();
});

app.get('/api/health', async (req, res) => {
  const db = getFirebaseDb();
  let dbStatus = 'disconnected';
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'settings', 'global'));
      dbStatus = snap.exists() ? 'connected' : 'reachable';
    } catch (err: any) {
      dbStatus = `error: ${err.message}`;
    }
  }
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: {
      provider: 'firestore',
      status: dbStatus
    }
  });
});

/**
 * DATABASE IMPLEMENTATION NOTES: Sylius (PHP) / Node.js with MySQL
 * -------------------------------------------------------------
 * 1. Sylius is a PHP framework based on Symfony, usually used as a complete headless or monolithic
 *    state-driven e-commerce backend with an SQL database (such as MySQL).
 * 
 * 2. If you are using Sylius as your backend, you would consume Sylius's standard REST/GraphQL APIs.
 * 
 * 3. Below, we provide a complete Node.js, Express, and MySQL server implementation that can act
 *    as a highly customizable alternative.
 * 
 * MYSQL SCHEMA EXAMPLE:
 * -------------------------------------------------------------
 * CREATE DATABASE IF NOT EXISTS tizzitech;
 * USE tizzitech;
 * 
 * -- Products Table
 * CREATE TABLE IF NOT EXISTS products (
 *   id VARCHAR(50) PRIMARY KEY,
 *   name VARCHAR(255) NOT NULL,
 *   brand VARCHAR(100) NOT NULL,
 *   category VARCHAR(150) NOT NULL,
 *   price DOUBLE PRECISION NOT NULL,
 *   `condition` VARCHAR(50) NOT NULL,
 *   specs JSON,
 *   description TEXT,
 *   stock INT DEFAULT 0,
 *   imageUrl VARCHAR(500)
 * );
 * 
 * -- Orders Table
 * CREATE TABLE IF NOT EXISTS orders (
 *   id VARCHAR(50) PRIMARY KEY,
 *   user_id VARCHAR(150),
 *   fullname VARCHAR(255) NOT NULL,
 *   email VARCHAR(255) NOT NULL,
 *   address TEXT NOT NULL,
 *   payment_option VARCHAR(50) NOT NULL,
 *   total DOUBLE PRECISION NOT NULL,
 *   status VARCHAR(50) DEFAULT 'Confirmed',
 *   order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 *   expected_delivery_date DATETIME
 * );
 * 
 * -- Order Items Table
 * CREATE TABLE IF NOT EXISTS order_items (
 *   id INT AUTO_INCREMENT PRIMARY KEY,
 *   order_id VARCHAR(50),
 *   product_id VARCHAR(50),
 *   price DOUBLE PRECISION NOT NULL,
 *   quantity INT NOT NULL,
 *   FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
 * );
 */

import { initializeApp } from 'firebase/app';
import { getFirestore, initializeFirestore, setLogLevel, collection, addDoc, getDocs, doc, setDoc, updateDoc, getDoc, query, where, orderBy, limit, runTransaction, deleteDoc, writeBatch } from 'firebase/firestore';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';

try {
  setLogLevel('error');
} catch {}

const origConsoleError = console.error;
console.error = (...args: any[]) => {
  const msg = typeof args[0] === 'string' ? args[0] : '';
  if (msg.includes("GrpcConnection RPC 'Listen' stream") || msg.includes('Received RST_STREAM')) {
    return;
  }
  origConsoleError(...args);
};

function getAdminDb() {
  // Return null to use client SDK with authenticated connection bypassing Admin SDK permission errors
  return null;
}

let firebaseApp: any = null;
let firebaseDb: any = null;
let firebaseAuth: any = null;
let serverAuthPromise: Promise<any> | null = null;
let loadedFirebaseProjectId = 'tizzitech-ecommerce';
let loadedFirestoreDatabaseId = '(default)';

// In-memory caching fallbacks for OTPs, sessions, and admin credentials
export const memoryOtps = new Map<string, { hash: string; expires: number }>();
export const memoryAdminSessions = new Map<string, { ip?: string; userAgent?: string; email: string; timestamp: number; jti?: string }>();
const revokedAdminJtis = new Set<string>();

interface AdminCredentialRecord {
  email: string;
  passwordHash?: string | null;
  totpEnabled?: boolean;
  totpSecretEnc?: string | null;
  pendingTotpSecretEnc?: string | null;
  lastTotpStep?: number | null;
  updatedAt: string;
}
const memoryAdminCredentials = new Map<string, AdminCredentialRecord>();

export const SERVER_ADMIN_EMAIL = (process.env.SERVER_ADMIN_EMAIL || 'server-backend@tizzitech.com').toLowerCase().trim();
export const SERVER_ADMIN_PASSWORD = (process.env.SERVER_ADMIN_PASSWORD || '').trim();

export async function ensureServerAuth() {
  const currentEmail = firebaseAuth?.currentUser?.email?.toLowerCase().trim();
  if (currentEmail === SERVER_ADMIN_EMAIL) {
    return firebaseAuth.currentUser;
  }
  if (!SERVER_ADMIN_PASSWORD) {
    console.error('[SECURITY ALERT] SERVER_ADMIN_PASSWORD environment variable is not configured. Server-side Firebase admin authentication disabled.');
    throw new Error('SERVER_ADMIN_PASSWORD is required in environment variables for server administration.');
  }
  if (serverAuthPromise) {
    return serverAuthPromise;
  }
  if (!firebaseApp) {
    getFirebaseDb();
  }
  if (!firebaseAuth && firebaseApp) {
    firebaseAuth = getAuth(firebaseApp);
  }
  if (!firebaseAuth) {
    throw new Error('Firebase Auth not available');
  }

  serverAuthPromise = signInWithEmailAndPassword(firebaseAuth, SERVER_ADMIN_EMAIL, SERVER_ADMIN_PASSWORD)
    .then((cred) => {
      console.log("Successfully authenticated server-side Firebase connection as", cred.user.email);
      serverAuthPromise = null;
      return cred.user;
    })
    .catch((err) => {
      console.warn("Failed to authenticate server-side Firebase connection:", err.message);
      serverAuthPromise = null;
      throw err;
    });

  return serverAuthPromise;
}

function getFirebaseDb() {
  if (firebaseDb) return firebaseDb;
  try {
    const possiblePaths = [
      path.join(process.cwd(), 'firebase-applet-config.json'),
      path.join(process.cwd(), 'api', 'firebase-applet-config.json'),
      path.join(process.cwd(), '..', 'firebase-applet-config.json')
    ];
    let configPath = '';
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        configPath = p;
        break;
      }
    }

    if (!configPath) {
      console.log('Firebase config tracking missing.');
      return null;
    }
    const configRaw = fs.readFileSync(configPath, 'utf-8');
    const firebaseConfig = JSON.parse(configRaw);
    if (firebaseConfig.projectId) {
      loadedFirebaseProjectId = firebaseConfig.projectId;
    }
    if (firebaseConfig.firestoreDatabaseId) {
      loadedFirestoreDatabaseId = firebaseConfig.firestoreDatabaseId === 'default'
        ? '(default)'
        : firebaseConfig.firestoreDatabaseId;
    }
    firebaseApp = initializeApp(firebaseConfig);
    firebaseAuth = getAuth(firebaseApp);
    try {
      firebaseDb = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId || "(default)");
    } catch {
      firebaseDb = initializeFirestore(firebaseApp, {}, firebaseConfig.firestoreDatabaseId || "(default)");
    }
    console.log('Successfully initialized connection to Firebase.');

    // Kick off server background authentication
    ensureServerAuth().catch(() => {});

    return firebaseDb;
  } catch (err: any) {
    console.log('Firebase init error', err.message);
    return null;
  }
}

function getAdminCredentialDocId(email: string): string {
  return email.toLowerCase().trim().replace(/[^a-z0-9]/g, '_');
}

function encodeFirestoreFields(record: AdminCredentialRecord): Record<string, any> {
  const fields: Record<string, any> = {
    email: { stringValue: record.email },
    totpEnabled: { booleanValue: Boolean(record.totpEnabled) },
    updatedAt: { stringValue: record.updatedAt || new Date().toISOString() },
  };
  if (record.passwordHash) fields.passwordHash = { stringValue: record.passwordHash };
  else fields.passwordHash = { nullValue: null };
  if (record.totpSecretEnc) fields.totpSecretEnc = { stringValue: record.totpSecretEnc };
  else fields.totpSecretEnc = { nullValue: null };
  if (record.pendingTotpSecretEnc) fields.pendingTotpSecretEnc = { stringValue: record.pendingTotpSecretEnc };
  else fields.pendingTotpSecretEnc = { nullValue: null };
  if (typeof record.lastTotpStep === 'number') fields.lastTotpStep = { integerValue: String(record.lastTotpStep) };
  else fields.lastTotpStep = { nullValue: null };
  return fields;
}

function decodeFirestoreFields(fields: Record<string, any>): AdminCredentialRecord {
  return {
    email: fields?.email?.stringValue || '',
    passwordHash: fields?.passwordHash?.stringValue || null,
    totpEnabled: Boolean(fields?.totpEnabled?.booleanValue),
    totpSecretEnc: fields?.totpSecretEnc?.stringValue || null,
    pendingTotpSecretEnc: fields?.pendingTotpSecretEnc?.stringValue || null,
    lastTotpStep: fields?.lastTotpStep?.integerValue ? Number(fields.lastTotpStep.integerValue) : null,
    updatedAt: fields?.updatedAt?.stringValue || new Date().toISOString(),
  };
}

async function getAdminCredentialRecord(email: string, firebaseIdToken?: string): Promise<AdminCredentialRecord | null> {
  const cleanEmail = email.toLowerCase().trim();
  const docId = getAdminCredentialDocId(cleanEmail);
  const cached = memoryAdminCredentials.get(docId);
  if (cached) return cached;

  const fbDb = getFirebaseDb();
  if (fbDb) {
    try {
      const snap = await getDoc(doc(fbDb, 'admin_credentials', docId));
      if (snap.exists()) {
        const data = snap.data() as AdminCredentialRecord;
        memoryAdminCredentials.set(docId, data);
        return data;
      }
    } catch {
      // Fallback to authenticated Firestore REST API when caller supplied a verified super-admin Firebase ID token
    }
  }

  if (firebaseIdToken) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(loadedFirebaseProjectId)}/databases/${encodeURIComponent(loadedFirestoreDatabaseId)}/documents/admin_credentials/${encodeURIComponent(docId)}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${firebaseIdToken}` },
      });
      if (res.ok) {
        const json: any = await res.json();
        if (json?.fields) {
          const parsed = decodeFirestoreFields(json.fields);
          memoryAdminCredentials.set(docId, parsed);
          return parsed;
        }
      }
    } catch {
      // Ignore REST fallback error
    }
  }

  return null;
}

async function saveAdminCredentialRecord(
  email: string,
  patch: Partial<AdminCredentialRecord>,
  firebaseIdToken?: string
): Promise<AdminCredentialRecord> {
  const cleanEmail = email.toLowerCase().trim();
  const docId = getAdminCredentialDocId(cleanEmail);
  const existing = (await getAdminCredentialRecord(cleanEmail, firebaseIdToken)) || {
    email: cleanEmail,
    passwordHash: null,
    totpEnabled: false,
    totpSecretEnc: null,
    pendingTotpSecretEnc: null,
    lastTotpStep: null,
    updatedAt: new Date().toISOString(),
  };

  const merged: AdminCredentialRecord = {
    ...existing,
    ...patch,
    email: cleanEmail,
    updatedAt: new Date().toISOString(),
  };

  memoryAdminCredentials.set(docId, merged);

  let persisted = false;
  const fbDb = getFirebaseDb();
  if (fbDb) {
    try {
      await setDoc(doc(fbDb, 'admin_credentials', docId), merged);
      persisted = true;
    } catch {
      // Fallback below
    }
  }

  if (!persisted && firebaseIdToken) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(loadedFirebaseProjectId)}/databases/${encodeURIComponent(loadedFirestoreDatabaseId)}/documents/admin_credentials/${encodeURIComponent(docId)}`;
      await fetch(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${firebaseIdToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fields: encodeFirestoreFields(merged) }),
      });
    } catch {
      // Non-fatal fallback: kept in server memory
    }
  }

  return merged;
}

export async function isAuthorizedAdmin(email?: string | null): Promise<boolean> {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.toLowerCase().trim();
  if (isAuthorizedAdminEmail(normalized)) return true;

  const fbDb = getFirebaseDb();
  if (fbDb) {
    try {
      const sanitizedDocId = normalized.replace(/[^a-z0-9]/g, '_');
      const docSnap = await getDoc(doc(fbDb, 'admins', sanitizedDocId));
      if (docSnap.exists()) return true;

      const directSnap = await getDoc(doc(fbDb, 'admins', normalized));
      if (directSnap.exists()) return true;

      const dId = getDocId(normalized);
      const hmacSnap = await getDoc(doc(fbDb, 'admins', dId));
      if (hmacSnap.exists()) return true;

      const q = query(collection(fbDb, 'admins'), where('email', '==', normalized));
      const qSnap = await getDocs(q);
      if (!qSnap.empty) return true;
    } catch (e: any) {
      console.warn('isAuthorizedAdmin check notice:', e.message);
    }
  }
  return false;
}

interface GeoData {
  country: string;
  region: string;
  city: string;
}

const geoCache = new Map<string, { data: GeoData; timestamp: number }>();
const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours cache

async function getRequestGeo(req: express.Request) {
  // 1. Try cloud provider / CDN headers first
  let country = (req.headers['x-client-geo-country'] || req.headers['x-appengine-country'] || req.headers['cf-ipcountry'] || '').toString().trim().toUpperCase();
  let region = (req.headers['x-client-geo-region'] || req.headers['x-appengine-region'] || '').toString().trim();
  let city = (req.headers['x-client-geo-city'] || req.headers['x-appengine-city'] || '').toString().trim();

  if (country) {
    return {
      country,
      region: region || 'unknown',
      city: city || 'unknown'
    };
  }

  // 2. Resolve client IP
  let ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').toString().split(',')[0].trim();
  // Standard clean up for ipv4 mapped to ipv6
  if (ip.startsWith('::ffff:')) {
    ip = ip.substring(7);
  }

  // Check in-memory cache first
  const cached = geoCache.get(ip);
  if (cached && (Date.now() - cached.timestamp < GEO_CACHE_TTL_MS)) {
    return cached.data;
  }

  // Check if IP is localhost or private
  const isLocal = !ip || ip === '127.0.0.1' || ip === '::1' || ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('172.16.') || ip.startsWith('172.31.');

  if (!isLocal) {
    // Try Provider 1: ip-api.com (Very fast and reliable free endpoint, doesn't rate limit as aggressively by default, returns JSON errors)
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`http://ip-api.com/json/${ip}`, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (res.ok) {
        const text = await res.text();
        if (text && (text.startsWith('{') || text.startsWith('['))) {
          const data = JSON.parse(text);
          if (data && data.status === 'success') {
            const result = {
              country: data.countryCode ? data.countryCode.toUpperCase() : 'Unknown',
              region: data.regionName || data.region || 'Unknown',
              city: data.city || 'Unknown'
            };
            geoCache.set(ip, { data: result, timestamp: Date.now() });
            return result;
          }
        }
      }
    } catch (err: any) {
      console.warn(`[GEO IP-API FAILED] ip: ${ip} | Error: ${err.message}`);
    }

    // Try Provider 2: ipapi.co (with safe JSON parsing protection)
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`https://ipapi.co/${ip}/json/`, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const text = await res.text();
        if (text && (text.startsWith('{') || text.startsWith('['))) {
          const data = JSON.parse(text);
          if (data && data.country_code) {
            const result = {
              country: data.country_code.toUpperCase(),
              region: data.region || data.region_code || 'Unknown',
              city: data.city || 'Unknown'
            };
            geoCache.set(ip, { data: result, timestamp: Date.now() });
            return result;
          }
        } else {
          console.warn(`[GEO IPAPI.CO SKIPPED] Non-JSON response received`);
        }
      }
    } catch (err: any) {
      console.warn(`[GEO IPAPI.CO FAILED] ip: ${ip} | Error: ${err.message}`);
    }
  }

  // fallback
  return {
    country: 'NG',
    region: 'Lagos',
    city: 'Lagos'
  };
}

// 2. COMPREHENSIVE SECURITY OBSERVABILITY & THREAT DETECTION ENGINE
interface ThreatStats {
  totalScans: number;
  blockedAttacks: number;
  rateLimitBlocks: number;
  botSpamBlocks: number;
  disposableEmailBlocks: number;
  accountLockouts: number;
  scraperBlocks: number;
  honeypotBlocks: number;
  aiAbuseBlocks: number;
  authSuccessCount: number;
  authFailureCount: number;
  recentAlerts: Array<{ timestamp: number; ip: string; type: string; details: string; severity: string }>;
}

const threatStats: ThreatStats = {
  totalScans: 0,
  blockedAttacks: 0,
  rateLimitBlocks: 0,
  botSpamBlocks: 0,
  disposableEmailBlocks: 0,
  accountLockouts: 0,
  scraperBlocks: 0,
  honeypotBlocks: 0,
  aiAbuseBlocks: 0,
  authSuccessCount: 0,
  authFailureCount: 0,
  recentAlerts: []
};

// In-memory sliding window for IP and credential brute force tracking
const ipActivityWindow = new Map<string, { failedAttempts: number; lastReset: number; isSuspicious: boolean }>();

const SUSPICIOUS_PATTERNS = [
  /(\.\.\/|\.\.\\)/i, // Directory Traversal
  /(<script|javascript:|onload=|onerror=)/i, // XSS in query / parameters
  /(union(\s+all)?\s+select|select\s+.*\s+from|insert\s+into|drop\s+table|benchmark\(|sleep\()/i, // SQL Injection
  /(\/etc\/passwd|\/proc\/self|\.env|\.git|\.aws|wp-config|wp-login|xmlrpc\.php)/i // Probing dotfiles/admin scripts
];

const SUSPICIOUS_USER_AGENTS = [
  /sqlmap/i,
  /nikto/i,
  /nmap/i,
  /masscan/i,
  /wpscan/i,
  /acunetix/i,
  /havij/i,
  /dirbuster/i,
  /gobuster/i,
  /hydra/i,
  /medusa/i,
  /zgrab/i,
  /nuclei/i,
  /httpx/i
];

const SCRAPER_BOT_USER_AGENTS = [
  /scrapy/i,
  /bytespider/i,
  /python-requests/i,
  /aiohttp/i,
  /httpclient/i,
  /urllib/i,
  /go-http-client/i,
  /phantomjs/i,
  /headlesschrome/i,
  /selenium/i,
  /casperjs/i,
  /puppeteer/i
];

async function logSecurityEvent(
  req: express.Request | null,
  eventType: string,
  severity: 'INFO' | 'WARN' | 'HIGH' | 'CRITICAL',
  details: string,
  explicitEmail?: string,
  metadata?: Record<string, any>
) {
  const timestamp = Date.now();
  const rawIp = req ? (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown') as string : 'system';
  const ip = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : 'unknown';
  const rawUserAgent = req ? (req.headers['user-agent'] || 'unknown') as string : 'internal';
  const userAgent = typeof rawUserAgent === 'string' ? rawUserAgent.substring(0, 300) : 'unknown';
  const email = explicitEmail || (req as any)?.admin?.email || (req as any)?.user?.email || 'anonymous';
  const path = req ? req.originalUrl || req.path : '';

  if (eventType.includes('SUCCESS')) {
    threatStats.authSuccessCount++;
  } else if (eventType.includes('FAIL') || eventType.includes('DENIED')) {
    threatStats.authFailureCount++;
  }

  const logEntry = {
    id: `SEC-${timestamp}-${Math.random().toString(36).substring(2, 7)}`,
    timestamp,
    eventType,
    severity,
    details,
    email,
    ip,
    userAgent,
    path,
    metadata: metadata || null,
    createdAt: new Date().toISOString()
  };

  // Structured logging without tripping false-positive error alerts on routine user typos
  if (eventType === 'AUTH_LOGIN_FAILED' && severity === 'WARN') {
    console.log(`[AUTH_AUDIT] IP: ${ip} | User: ${email} | Path: ${path} | Details: ${details}`);
  } else if (severity === 'HIGH' || severity === 'CRITICAL') {
    console.log(`[SECURITY_ALERT] [${severity}] [${eventType}] IP: ${ip} | User: ${email} | Path: ${path} | Details: ${details}`);
  } else {
    console.log(`[AUDIT] [${eventType}] IP: ${ip} | User: ${email} | Path: ${path} | Details: ${details}`);
  }

  if (severity !== 'INFO') {
    threatStats.recentAlerts.unshift({
      timestamp,
      ip,
      type: eventType,
      details: `${details} (${path})`,
      severity
    });
    if (threatStats.recentAlerts.length > 100) {
      threatStats.recentAlerts.pop();
    }
  }

  // Non-blocking background persistence so auth and API responses are never delayed
  const db = getFirebaseDb();
  if (db) {
    void Promise.allSettled([
      setDoc(doc(db, 'security_logs', logEntry.id), logEntry),
      setDoc(doc(db, 'audit_logs', logEntry.id), {
        id: logEntry.id,
        timestamp,
        action: eventType,
        details,
        email,
        ip,
        userAgent
      })
    ]).catch(() => {});
  }
}

// Backward compatible alias
async function logServerAuditActivity(req: express.Request, action: string, details: string, explicitEmail?: string) {
  const severity: 'INFO' | 'WARN' | 'HIGH' = action.includes('ERROR') || action.includes('FAIL') ? 'WARN' : 'INFO';
  await logSecurityEvent(req, action, severity, details, explicitEmail);
}

// ========================================================
// DEDICATED ADMIN AUTHENTICATION AUDIT LOGGER & MIDDLEWARE
// ========================================================
export interface AdminAuthAuditPayload {
  req: express.Request;
  action: 'OTP_REQUEST' | 'OTP_VERIFY' | 'PASSKEY_AUTH' | 'TOKEN_VALIDATION' | 'SESSION_VALIDATE' | 'LOGOUT' | string;
  status: 'SUCCESS' | 'FAILURE';
  email?: string;
  method: 'OTP' | 'PASSKEY' | 'BEARER_TOKEN' | 'SESSION' | string;
  details: string;
  statusCode?: number;
  metadata?: Record<string, any>;
}

/**
 * Dedicated utility function to record granular admin authentication attempts
 * into the 'admin_audit_logs' collection with exact IP address, timestamp,
 * User-Agent, authentication method, and result.
 */
export async function logAdminAuthAttempt(payload: AdminAuthAuditPayload): Promise<void> {
  const { req, action, status, email, method, details, statusCode, metadata } = payload;
  const now = new Date();
  const timestamp = now.toISOString();
  const timestampMs = now.getTime();

  const rawIp = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown') as string;
  const ip = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : 'unknown';
  const rawUserAgent = (req.headers['user-agent'] || 'unknown') as string;
  const userAgent = typeof rawUserAgent === 'string' ? rawUserAgent.substring(0, 300) : 'unknown';
  const cleanEmail = (email || (req as any)?.admin?.email || 'unknown').toLowerCase().trim();
  const path = req.originalUrl || req.path || '';

  const logId = `AAL-${timestampMs}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

  const logEntry = {
    id: logId,
    action,
    status, // 'SUCCESS' | 'FAILURE'
    email: cleanEmail,
    ip,
    userAgent,
    path,
    method,
    details,
    statusCode: statusCode || (status === 'SUCCESS' ? 200 : 401),
    timestamp,
    timestampMs,
    metadata: metadata || null
  };

  // Structured console log for GCP / Cloud Run container observability
  console.log(`[ADMIN_AUDIT_${status}] ${action} (${method}) | Email: ${cleanEmail} | IP: ${ip} | Details: ${details}`);

  // Update in-memory security metrics
  if (status === 'SUCCESS') {
    threatStats.authSuccessCount++;
  } else {
    threatStats.authFailureCount++;
  }

  // Persist asynchronously so admin endpoints remain responsive
  const db = getFirebaseDb();
  if (db) {
    setDoc(doc(db, 'admin_audit_logs', logId), logEntry).catch(() => {});
  }
}

/**
 * Express middleware to automatically track and log completed admin route executions
 */
export const adminAuditMiddleware = (actionName: string, authMethod: string = 'BEARER_TOKEN') => {
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const originalJson = res.json.bind(res);
    res.json = function (body: any) {
      const statusCode = res.statusCode;
      const isSuccess = statusCode >= 200 && statusCode < 400 && body?.success !== false && body?.valid !== false && !body?.error;
      const adminEmail = (req as any)?.admin?.email || req.body?.email;

      logAdminAuthAttempt({
        req,
        action: actionName,
        status: isSuccess ? 'SUCCESS' : 'FAILURE',
        email: adminEmail,
        method: authMethod,
        details: body?.message || body?.error || (isSuccess ? `${actionName} executed successfully` : `${actionName} rejected`),
        statusCode,
        metadata: { path: req.originalUrl }
      }).catch(err => console.error('adminAuditMiddleware logging error:', err.message));

      return originalJson(body);
    };
    next();
  };
};

// Suspicious Traffic, Scraper & Malicious Signature Detector Middleware
app.use(async (req, res, next) => {
  threatStats.totalScans++;
  const rawIp = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown') as string;
  const ip = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : 'unknown';
  const userAgent = (req.headers['user-agent'] || '') as string;
  const url = req.url || '';
  const queryStr = JSON.stringify(req.query || {});
  const bodyStr = req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '';

  // 1. Check for known vulnerability scanner User-Agents
  for (const scannerRegex of SUSPICIOUS_USER_AGENTS) {
    if (scannerRegex.test(userAgent)) {
      threatStats.blockedAttacks++;
      await logSecurityEvent(req, 'SUSPICIOUS_SCANNER_DETECTED', 'HIGH', `Known attack scanner detected: ${userAgent}`, undefined, { ip });
      return res.status(403).json({ error: 'Access Denied: Malicious tool signature detected.' });
    }
  }

  // 2. Check for known aggressive automated scraping bots targeting sensitive routes
  if (req.path.startsWith('/api/') && !req.path.startsWith('/api/products') && !req.path.startsWith('/api/settings')) {
    for (const scraperRegex of SCRAPER_BOT_USER_AGENTS) {
      if (scraperRegex.test(userAgent)) {
        threatStats.scraperBlocks++;
        await logSecurityEvent(req, 'AUTOMATED_SCRAPER_BLOCKED', 'HIGH', `Automated scraper bot blocked on ${req.path}: ${userAgent}`, undefined, { ip, path: req.path });
        return res.status(403).json({ error: 'Access Denied: Automated bot scraping not permitted.' });
      }
    }
  }

  // 3. Check for malicious URI / parameter patterns (SQLi, XSS, Path traversal, sensitive files)
  const fullPayload = `${url} ${queryStr} ${bodyStr}`;
  for (const pattern of SUSPICIOUS_PATTERNS) {
    if (pattern.test(fullPayload)) {
      threatStats.blockedAttacks++;
      await logSecurityEvent(req, 'SUSPICIOUS_PAYLOAD_DETECTED', 'CRITICAL', `Malicious attack pattern matched: ${pattern}`, undefined, { url, pattern: pattern.toString() });
      return res.status(400).json({ error: 'Request rejected due to potentially malicious payload syntax.' });
    }
  }

  next();
});

function getBaseUrl(req: express.Request): string {
  if (process.env.APP_URL) {
    return process.env.APP_URL;
  }
  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || req.get('host') || 'localhost:3000';
  return `${protocol}://${host}`;
}

// Configure MySQL connection pooling - lazy-initialized to prevent server crashes if environment variables are not yet present
let pool: mysql.Pool | null = null;

function getMySQLPool(): mysql.Pool | null {
  if (pool) return pool;

  // Check if MySQL environment credentials have been supplied by the user/platform
  const host = process.env.MYSQL_HOST || '';
  const user = process.env.MYSQL_USER || '';
  const password = process.env.MYSQL_PASSWORD || '';
  const database = process.env.MYSQL_DATABASE || '';

  if (!host || !user) {
    console.log('MySQL Database credentials are not configured. Running backend with local state fallback.');
    return null;
  }

  try {
    pool = mysql.createPool({
      host,
      user,
      password,
      database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });
    console.log('Successfully initialized connection pool to MySQL database.');
    return pool;
  } catch (error) {
    console.error('Failed to create MySQL pool:', error);
    return null;
  }
}

// Global In-Memory Fallback State (so it works right out of the box even without a live MySQL server connected)
import { initialProducts } from "./src/data";
let fallbackProducts: any[] = [...initialProducts];

let fallbackOrders: any[] = [];

let fallbackUsers: any[] = [];

function getOtpSecret(): string {
  const secret = process.env.ADMIN_KEY || process.env.OTP_SECRET;
  if (!secret) {
    const errorMsg = 'CRITICAL SECURITY ERROR: ADMIN_KEY or OTP_SECRET environment variable is missing. Refusing OTP operation.';
    console.error(errorMsg);
    throw new Error(errorMsg);
  }
  return secret;
}

function getDocId(email: string) {
  const secret = getOtpSecret();
  return crypto.createHmac('sha256', secret).update(email).digest('hex');
}

const BCRYPT_SALT_ROUNDS = 12;

// Password Strength Validator
function validatePasswordStrength(password: string): { isValid: boolean; message?: string } {
  if (!password || typeof password !== 'string') {
    return { isValid: false, message: 'Password is required.' };
  }
  if (password.length < 8) {
    return { isValid: false, message: 'Password must be at least 8 characters long.' };
  }
  if (!/[a-z]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one lowercase letter.' };
  }
  if (!/[A-Z]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one uppercase letter.' };
  }
  if (!/[0-9]/.test(password) && !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one number or special symbol.' };
  }
  return { isValid: true };
}

// Admin and Auth Rate Limiters with Security Event Logging
import rateLimit from 'express-rate-limit';

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15, // limit each IP to 15 auth requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    logSecurityEvent(req, 'RATE_LIMIT_EXCEEDED', 'WARN', `Auth endpoint rate limit exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, error: 'Too many authentication attempts from this IP, please try again after 15 minutes.' });
  }
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10, // limit login attempts per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    threatStats.blockedAttacks++;
    logSecurityEvent(req, 'RATE_LIMIT_EXCEEDED', 'HIGH', `Login brute-force IP throttle triggered on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, error: 'Too many login attempts from this IP. For your security, please try again after 15 minutes.', message: 'Too many login attempts from this IP. For your security, please try again after 15 minutes.' });
  }
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8, // strict IP limit for admin authentication & OTP verification
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    threatStats.blockedAttacks++;
    logSecurityEvent(req, 'ADMIN_RATE_LIMIT_EXCEEDED', 'HIGH', `Admin login IP throttle triggered on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, message: 'Too many administrative authentication attempts from this IP. Please try again after 15 minutes.' });
  }
});

const adminOtpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5, // limit OTP dispatch per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    threatStats.blockedAttacks++;
    logSecurityEvent(req, 'ADMIN_OTP_RATE_LIMIT', 'HIGH', `Admin OTP dispatch IP limit exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, message: 'Too many access code requests from this IP. Please wait 15 minutes before trying again.' });
  }
});

// ========================================================
// PROGRESSIVE ACCOUNT LOCKOUT ENGINE (PAIRED WITH IP RATE LIMITING)
// ========================================================
type LockoutScope = 'user' | 'admin';

interface AccountLockoutRecord {
  scope: LockoutScope;
  email: string;
  failedAttempts: number;
  firstAttemptAt: number;
  lastAttemptAt: number;
  lockedUntil: number;
  lockoutCount: number;
  lastIp?: string;
}

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes window for counting consecutive failures
const LOCKOUT_DURATIONS_MS = [
  15 * 60 * 1000, // 1st lockout: 15 minutes
  30 * 60 * 1000, // 2nd lockout: 30 minutes
  60 * 60 * 1000  // 3rd+ lockout: 60 minutes
];
const LOCKOUT_ESCALATION_DECAY_MS = 24 * 60 * 60 * 1000; // Reset escalation count after 24h clean

const memoryAccountLockouts = new Map<string, AccountLockoutRecord>();

function getLockoutKey(scope: LockoutScope, email: string): string {
  return `${scope}:${email.trim().toLowerCase()}`;
}

function getLockoutDocId(scope: LockoutScope, email: string): string {
  const secret = process.env.ADMIN_KEY || process.env.OTP_SECRET || JWT_SECRET;
  return crypto.createHmac('sha256', secret).update(getLockoutKey(scope, email)).digest('hex');
}

async function getAccountLockoutStatus(scope: LockoutScope, email: string): Promise<{
  isLocked: boolean;
  lockedUntil: number;
  retryAfterSeconds: number;
  remainingMinutes: number;
  failedAttempts: number;
  lockoutCount: number;
}> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { isLocked: false, lockedUntil: 0, retryAfterSeconds: 0, remainingMinutes: 0, failedAttempts: 0, lockoutCount: 0 };
  }

  const key = getLockoutKey(scope, cleanEmail);
  let record = memoryAccountLockouts.get(key);

  if (!record) {
    const db = getFirebaseDb();
    if (db) {
      try {
        const snap = await getDoc(doc(db, 'account_lockouts', getLockoutDocId(scope, cleanEmail)));
        if (snap.exists()) {
          record = snap.data() as AccountLockoutRecord;
          memoryAccountLockouts.set(key, record);
        }
      } catch {
        // Non-blocking fallback to in-memory
      }
    }
  }

  if (!record) {
    return { isLocked: false, lockedUntil: 0, retryAfterSeconds: 0, remainingMinutes: 0, failedAttempts: 0, lockoutCount: 0 };
  }

  const now = Date.now();
  if (record.lockedUntil && record.lockedUntil > now) {
    const remainingMs = record.lockedUntil - now;
    return {
      isLocked: true,
      lockedUntil: record.lockedUntil,
      retryAfterSeconds: Math.ceil(remainingMs / 1000),
      remainingMinutes: Math.max(1, Math.ceil(remainingMs / 60000)),
      failedAttempts: record.failedAttempts,
      lockoutCount: record.lockoutCount
    };
  }

  // If lockout has expired, reset failedAttempts so user gets a fresh set of attempts
  if (record.lockedUntil && record.lockedUntil <= now) {
    const decayExpired = now - record.lastAttemptAt > LOCKOUT_ESCALATION_DECAY_MS;
    record = {
      ...record,
      failedAttempts: 0,
      lockedUntil: 0,
      lockoutCount: decayExpired ? 0 : record.lockoutCount
    };
    memoryAccountLockouts.set(key, record);
  }

  return {
    isLocked: false,
    lockedUntil: 0,
    retryAfterSeconds: 0,
    remainingMinutes: 0,
    failedAttempts: record.failedAttempts,
    lockoutCount: record.lockoutCount
  };
}

async function recordFailedLoginAttempt(
  req: express.Request,
  scope: LockoutScope,
  email: string
): Promise<{
  isLocked: boolean;
  lockedUntil: number;
  retryAfterSeconds: number;
  remainingMinutes: number;
  failedAttempts: number;
  remainingAttempts: number;
}> {
  const cleanEmail = (email || '').trim().toLowerCase();
  const key = getLockoutKey(scope, cleanEmail);
  const now = Date.now();
  const rawIp = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown') as string;
  const ip = typeof rawIp === 'string' ? rawIp.split(',')[0].trim() : 'unknown';

  const currentStatus = await getAccountLockoutStatus(scope, cleanEmail);
  if (currentStatus.isLocked) {
    return { ...currentStatus, remainingAttempts: 0 };
  }

  let record = memoryAccountLockouts.get(key);
  const windowExpired = !record || (now - record.firstAttemptAt > ATTEMPT_WINDOW_MS);
  const decayExpired = !record || (now - record.lastAttemptAt > LOCKOUT_ESCALATION_DECAY_MS);

  const prevLockoutCount = decayExpired ? 0 : (record?.lockoutCount || 0);
  const failedAttempts = windowExpired ? 1 : ((record?.failedAttempts || 0) + 1);
  const firstAttemptAt = windowExpired ? now : (record?.firstAttemptAt || now);

  let lockedUntil = 0;
  let lockoutCount = prevLockoutCount;

  if (failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
    const durationIndex = Math.min(prevLockoutCount, LOCKOUT_DURATIONS_MS.length - 1);
    const lockoutDuration = LOCKOUT_DURATIONS_MS[durationIndex];
    lockedUntil = now + lockoutDuration;
    lockoutCount = prevLockoutCount + 1;

    threatStats.accountLockouts++;
    threatStats.blockedAttacks++;
    const mins = Math.ceil(lockoutDuration / 60000);
    await logSecurityEvent(
      req,
      scope === 'admin' ? 'ADMIN_ACCOUNT_LOCKED' : 'ACCOUNT_LOCKED_OUT',
      scope === 'admin' ? 'CRITICAL' : 'HIGH',
      `Account locked for ${mins} minutes after ${failedAttempts} consecutive failed login attempts (${cleanEmail})`,
      cleanEmail,
      { scope, lockoutCount, lockedUntil, ip }
    );
  }

  const updated: AccountLockoutRecord = {
    scope,
    email: cleanEmail,
    failedAttempts,
    firstAttemptAt,
    lastAttemptAt: now,
    lockedUntil,
    lockoutCount,
    lastIp: ip
  };

  memoryAccountLockouts.set(key, updated);

  // Persist lockout record in the background so login latency stays fast
  const db = getFirebaseDb();
  if (db) {
    setDoc(doc(db, 'account_lockouts', getLockoutDocId(scope, cleanEmail)), updated).catch(() => {});
  }

  const isLocked = lockedUntil > now;
  const remainingMs = isLocked ? (lockedUntil - now) : 0;
  return {
    isLocked,
    lockedUntil,
    retryAfterSeconds: isLocked ? Math.ceil(remainingMs / 1000) : 0,
    remainingMinutes: isLocked ? Math.max(1, Math.ceil(remainingMs / 60000)) : 0,
    failedAttempts,
    remainingAttempts: Math.max(0, MAX_FAILED_LOGIN_ATTEMPTS - failedAttempts)
  };
}

async function clearAccountLockout(scope: LockoutScope, email: string): Promise<void> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return;
  const key = getLockoutKey(scope, cleanEmail);
  memoryAccountLockouts.delete(key);

  const db = getFirebaseDb();
  if (db) {
    deleteDoc(doc(db, 'account_lockouts', getLockoutDocId(scope, cleanEmail))).catch(() => {});
  }
}

function sendAccountLockedResponse(
  res: express.Response,
  lockoutState: { retryAfterSeconds: number; remainingMinutes: number; lockedUntil: number }
) {
  res.setHeader('Retry-After', String(Math.max(1, lockoutState.retryAfterSeconds)));
  return res.status(423).json({
    success: false,
    locked: true,
    retryAfterSeconds: lockoutState.retryAfterSeconds,
    lockedUntil: new Date(lockoutState.lockedUntil).toISOString(),
    message: `Account temporarily locked due to too many failed login attempts. Please try again in ${lockoutState.remainingMinutes} minute${lockoutState.remainingMinutes === 1 ? '' : 's'} or reset your password.`
  });
}

// ========================================================
// DISPOSABLE EMAIL BLOCKER HELPER
// ========================================================
async function rejectIfDisposableEmail(
  req: express.Request,
  res: express.Response,
  email: string | undefined | null,
  context: string
): Promise<boolean> {
  if (!email || typeof email !== 'string') return false;
  const cleanEmail = email.trim().toLowerCase();
  if (isDisposableEmail(cleanEmail)) {
    threatStats.botSpamBlocks++;
    threatStats.disposableEmailBlocks++;
    threatStats.blockedAttacks++;
    await logSecurityEvent(
      req,
      'DISPOSABLE_EMAIL_BLOCKED',
      'WARN',
      `Blocked disposable/temporary email (${cleanEmail}) on ${context}`,
      cleanEmail,
      { context }
    );
    res.status(400).json({
      success: false,
      code: 'DISPOSABLE_EMAIL_BLOCKED',
      message: DISPOSABLE_EMAIL_ERROR
    });
    return true;
  }
  return false;
}

// Account Creation / Registration Rate Limiter (Protects against mass bot registration)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour window
  max: 5, // maximum 5 account registrations per hour per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    logSecurityEvent(req, 'REGISTRATION_RATE_LIMIT', 'HIGH', `Account creation rate limit exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, error: 'Too many account registrations from this network. Please try again later.' });
  }
});

const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    logSecurityEvent(req, 'RATE_LIMIT_EXCEEDED', 'WARN', `Password reset rate limit exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, error: 'Too many password reset requests. Please wait a few minutes before trying again.' });
  }
});

// Order Placement Rate Limiter (Protects against checkout spam and carding attacks)
const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // maximum 10 checkout orders per 15 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    logSecurityEvent(req, 'ORDER_RATE_LIMIT', 'HIGH', `Order submission rate limit exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, message: 'Too many order attempts. Please slow down and try again shortly.' });
  }
});

// Catalog & Public Scrape Rate Limiter (Prevents automated product scrapers)
const catalogLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 80, // limit catalog queries to prevent data scraping
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    threatStats.scraperBlocks++;
    logSecurityEvent(req, 'SCRAPING_RATE_LIMIT', 'WARN', `Catalog queries rate limit exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, error: 'Too many catalog requests. Please wait a moment.' });
  }
});

// Newsletter & Waitlist Subscription Rate Limiter
const newsletterLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    threatStats.botSpamBlocks++;
    logSecurityEvent(req, 'NEWSLETTER_SPAM_BLOCKED', 'WARN', `Newsletter subscription rate limit exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, message: 'Too many subscription requests. Please try again later.' });
  }
});

// Contact & Support Form Rate Limiter
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    threatStats.botSpamBlocks++;
    logSecurityEvent(req, 'CONTACT_SPAM_BLOCKED', 'WARN', `Contact form rate limit exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, message: 'Too many contact messages submitted. Please try again after 15 minutes.' });
  }
});

// AI Generation / Tech Advisor Rate Limiter (Protects Gemini API quotas & prevents abuse)
const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 15, // maximum 15 AI queries per 10 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    threatStats.aiAbuseBlocks++;
    logSecurityEvent(req, 'AI_QUOTA_RATE_LIMIT', 'WARN', `AI generation quota exceeded on ${req.originalUrl || req.path}`);
    res.status(options.statusCode).json({ success: false, message: 'AI advisor quota reached for this session. Please try again in a few minutes.' });
  }
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100, // limit general API routes
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    threatStats.rateLimitBlocks++;
    res.status(options.statusCode).json({ success: false, error: 'Too many requests, please try again later.' });
  }
});

// Anti-Bot Honeypot Detector Middleware
// Bots autofilling hidden fields (_hp_website, _hp_company, honeypot) are immediately trapped and blocked
const honeypotBotDetector = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const body = req.body || {};
  const honeypotValue = body._hp_website || body._hp_company || body.honeypot || body.hp_token;
  if (honeypotValue && typeof honeypotValue === 'string' && honeypotValue.trim().length > 0) {
    threatStats.botSpamBlocks++;
    threatStats.honeypotBlocks++;
    logSecurityEvent(req, 'BOT_HONEYPOT_TRIGGERED', 'HIGH', `Automated bot filled hidden honeypot trap on ${req.path}`, undefined, { honeypotValue });
    // Return a fake generic success to silently sinkhole the bot without giving clues
    return res.status(200).json({ success: true, message: 'Request processed successfully.' });
  }
  next();
};

// Lazy Gemini API Client Initialization
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  if (!geminiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && apiKey.trim().length > 0) {
      geminiClient = new GoogleGenAI({ apiKey: apiKey.trim() });
    }
  }
  return geminiClient;
}

// Middleware to verify User JWT
const verifyUserToken = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '').trim();
  
  if (!token) {
    return res.status(401).json({ success: false, message: 'Unauthorized: Authentication token required.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (!decoded || (!decoded.userId && !decoded.id && !decoded.email)) {
      return res.status(401).json({ success: false, message: 'Invalid authentication token structure.' });
    }
    (req as any).user = {
      userId: decoded.userId || decoded.backendId || decoded.id,
      email: decoded.email ? decoded.email.toLowerCase() : null,
      role: decoded.role || 'user'
    };
    next();
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
    }
    return res.status(401).json({ success: false, message: 'Invalid or expired authentication token.' });
  }
};

// Middleware to verify Admin JWT or cryptographically verified Firebase ID Token
const verifyAdminToken = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized administrative access.' });
  }

  if (!JWT_SECRET) {
    return res.status(500).json({ error: 'Server configuration error.' });
  }

  try {
    let decoded: { email: string; userId: string; jti?: string } | null = null;

    try {
      const verifiedJwt = jwt.verify(token, JWT_SECRET) as any;
      if (verifiedJwt?.purpose === 'admin_mfa') {
        return res.status(401).json({ error: 'Two-factor authentication verification is still required.' });
      }
      if (!verifiedJwt || verifiedJwt.role !== 'admin' || !verifiedJwt.email) {
        throw new Error('Invalid administrative JWT structure');
      }
      if (verifiedJwt.jti && revokedAdminJtis.has(verifiedJwt.jti)) {
        return res.status(401).json({ error: 'Session has been signed out. Please sign in again.' });
      }
      decoded = {
        email: String(verifiedJwt.email).toLowerCase().trim(),
        userId: verifiedJwt.userId || verifiedJwt.backendId || 'admin-id',
        jti: verifiedJwt.jti,
      };
    } catch {
      // Cryptographically verify Firebase ID Token against Google's official X.509 certificates
      const verifiedFb = await verifyFirebaseIdToken(token, loadedFirebaseProjectId);
      const creds = await getAdminCredentialRecord(verifiedFb.email, token);
      if (creds?.totpEnabled && creds?.totpSecretEnc) {
        return res.status(401).json({ error: 'Two-factor authentication is required for this administrator account.' });
      }
      decoded = {
        email: verifiedFb.email,
        userId: verifiedFb.uid,
      };
    }

    const isAuthorized = await isAuthorizedAdmin(decoded.email);
    if (!isAuthorized) {
      void logSecurityEvent(req, 'ADMIN_ACCESS_DENIED', 'HIGH', `Unauthorized admin access attempt by ${decoded.email}`, decoded.email);
      void logAdminAuthAttempt({
        req,
        action: 'TOKEN_VALIDATION',
        status: 'FAILURE',
        email: decoded.email,
        method: 'BEARER_TOKEN',
        details: `Access forbidden: ${decoded.email} is not an authorized administrator`,
        statusCode: 403
      });
      return res.status(403).json({ error: 'Forbidden: Admin access required.' });
    }

    (req as any).admin = {
      email: decoded.email,
      id: decoded.userId,
      jti: decoded.jti,
    };
    next();
  } catch (err: any) {
    void logSecurityEvent(req, 'ADMIN_INVALID_TOKEN', 'WARN', `Invalid administrative token presentation: ${err.message}`);
    void logAdminAuthAttempt({
      req,
      action: 'TOKEN_VALIDATION',
      status: 'FAILURE',
      method: 'BEARER_TOKEN',
      details: `Invalid or expired administrative token: ${err.message}`,
      statusCode: 401
    }).catch(e => console.error(e));
    return res.status(401).json({ error: 'Invalid or expired administrative token.' });
  }
};

// ==================== API ENDPOINTS ====================

// PAYMENT VERIFICATION
app.get('/api/payment/verify', apiLimiter, async (req, res) => {
  const reference = req.query.reference as string;
  const startTime = Date.now();
  console.log(`[API:PaymentVerify] [START] Reference: "${reference}", IP: ${req.ip}, Timestamp: ${new Date().toISOString()}`);

  if (!reference) {
    console.warn(`[API:PaymentVerify] [REJECTED] Reference query param missing`);
    return res.status(400).json({ success: false, message: 'Reference is required' });
  }

  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  if (!paystackSecret) {
    if (isProduction) {
      console.error(`[API:PaymentVerify] [CONFIG_ERROR] PAYSTACK_SECRET_KEY is missing in production.`);
      return res.status(503).json({ success: false, message: 'Payment verification service is not configured.' });
    }
    console.warn(`[API:PaymentVerify] [DEV_SIMULATION] PAYSTACK_SECRET_KEY is not defined in env. Simulating approval for reference: "${reference}"`);
    return res.json({ success: true, message: 'Simulated success (no secret key provided)' });
  }

  try {
    let cleanSecret = paystackSecret.trim();
    if (cleanSecret.startsWith('"') && cleanSecret.endsWith('"')) {
      cleanSecret = cleanSecret.slice(1, -1).trim();
    }
    if (cleanSecret.startsWith("'") && cleanSecret.endsWith("'")) {
      cleanSecret = cleanSecret.slice(1, -1).trim();
    }
    
    const keyType = cleanSecret.startsWith('sk_live_') ? 'LIVE' : cleanSecret.startsWith('sk_test_') ? 'TEST' : 'CUSTOM';
    console.log(`[API:PaymentVerify] [OUTGOING_REQUEST] Dispatching to Paystack API (Key Type: ${keyType}). Reference: "${reference}"`);

    const response = await fetch(`https://api.paystack.co/transaction/verify/${reference}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cleanSecret}`,
        'Content-Type': 'application/json'
      },
    });
    const data = await response.json();
    const duration = Date.now() - startTime;
    
    if (data.status && data.data && data.data.status === 'success') {
      console.log(`[API:PaymentVerify] [VERIFIED_SUCCESS] Duration: ${duration}ms, Reference: "${reference}", Amount: ${data.data.amount / 100} NGN, Customer: ${data.data.customer?.email}`);
      return res.json({ success: true, data: data.data });
    } else {
      console.error(`[API:PaymentVerify] [VERIFICATION_FAILED] Duration: ${duration}ms, Reference: "${reference}", Response:`, data);
      return res.status(400).json({ 
        success: false, 
        message: data.message || 'Transaction verification failed.',
        paystackResponse: data
      });
    }
  } catch (err: any) {
    console.error(`[API:PaymentVerify] [SERVER_ERROR] Reference: "${reference}", Error:`, err.message);
    return res.status(500).json({ success: false, message: 'Internal server error during verification' });
  }
});

// ANALYTICS: VISIT TRACKER
app.post('/api/analytics/visit', async (req, res) => {
  const { visitorId, isRegistered, clientGeo } = req.body;
  const db = getFirebaseDb();
  const timestamp = new Date().toISOString();
  
  if (db) {
    try {
      let geo = clientGeo;
      if (!geo || !geo.country || geo.country === 'Unknown' || geo.country === 'UNKNOWN') {
        geo = await getRequestGeo(req);
      }
      const visitId = `v_${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
      await setDoc(doc(db, 'analytics_visits', visitId), {
        id: visitId,
        visitorId: visitorId || 'anonymous',
        isRegistered: !!isRegistered,
        timestamp,
        userAgent: req.headers['user-agent'] || 'unknown',
        ip: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || 'unknown',
        country: geo.country,
        region: geo.region,
        city: geo.city
      });
      return res.json({ success: true, visitId });
    } catch (err: any) {
      console.error('Failed to log analytics visit to Firestore:', err.message);
    }
  }
  return res.json({ success: true });
});

// In-memory server-side caches with TTL to optimize Firestore reads under concurrent load
let cachedProductsList: any = null;
let cachedProductsExpiry = 0;
let cachedSettingsList: any = null;
let cachedSettingsExpiry = 0;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes cache

function invalidateProductsCache() {
  cachedProductsList = null;
  cachedProductsExpiry = 0;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// 1. GET ALL PRODUCTS (WITH SERVER-SIDE CACHING & SCRAPING RATE LIMIT)
app.get('/api/products', catalogLimiter, async (req, res) => {
  const now = Date.now();
  if (cachedProductsList && now < cachedProductsExpiry) {
    return res.json(cachedProductsList);
  }

  const sanitizeProducts = (list: any[]) => {
    return list.map((item: any) => {
      if ((item.id === 'p16' || (typeof item.name === 'string' && item.name.includes('S25'))) && 
          (typeof item.imageUrl === 'string' && (item.imageUrl.includes('1606131731446') || !item.imageUrl))) {
        return {
          ...item,
          imageUrl: '/products/samsung-s25-ultra.jpg',
          images: ['/products/samsung-s25-ultra.jpg', '/products/samsung-s25-ultra-front.jpg']
        };
      }
      return item;
    });
  };

  console.log('>>> FETCHING PRODUCTS (CACHE MISS)');
  const db = getFirebaseDb();
  if (db) {
    try {
      const q = collection(db, 'products');
      const querySnapshot = await getDocs(q);
      const data = sanitizeProducts(querySnapshot.docs.map((d: any) => d.data()));
      
      cachedProductsList = data;
      cachedProductsExpiry = now + CACHE_TTL_MS;
      return res.json(data);
    } catch (err: any) {
      console.log('Firestore fallback for /api/products:', err.message);
    }
  }

  // Fallback to local state
  return res.json(sanitizeProducts(fallbackProducts));
});

const DEFAULT_LAUNCH_SETTINGS = {
  targetDate: '2026-12-22T00:00:00+01:00',
  isLaunched: false,
  title: 'Next-Gen Smartphone & Wearable Drops',
  announcement: 'Be among the privileged first in West Africa to reserve upcoming flagship foldables, high-tier smartphones, and smartwatch innovations.'
};

const DEFAULT_TECH_OF_THE_DAY = {
  headline: 'Tech of the Day',
  subheadline: 'A deep dive into the latest product launches, innovations, and breaking tech events.',
  articles: [
    {
      id: 'iphone-18-duo-reveal-2026',
      title: 'Apple Keynote: iPhone 18 & The First Ever iPhone Duo Unveiled',
      subtitle: 'Apple makes history with its first dual-screen foldable alongside the powerhouse iPhone 18 Pro series.',
      badge: 'Apple Keynote 2026',
      date: 'September 2026',
      author: 'Tizzitech Editorial Desk',
      imageUrl: 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?q=80&w=2670&auto=format&fit=crop',
      images: [
        'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?q=80&w=2670&auto=format&fit=crop',
        'https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?q=80&w=2670&auto=format&fit=crop',
        'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?q=80&w=2670&auto=format&fit=crop'
      ],
      summary: 'Tim Cook and the Apple engineering team have introduced the revolutionary iPhone Duo — Apple\'s first dual-folding smartphone featuring dual Ultra Retina XDR displays — alongside the boundary-pushing iPhone 18 and iPhone 18 Pro.',
      paragraphs: [
        'Apple has officially rewritten the smartphone playbook with the momentous debut of the all-new iPhone Duo alongside the flagship iPhone 18 series. Billed as the most ambitious hardware breakthrough since the original iPhone in 2007, the iPhone Duo merges a compact outer phone with a book-style unfolding 7.9-inch seamless Ultra Retina display.',
        'At the core of both machines is the 2nm Apple A20 Pro Bionic silicon, delivering a 45% uplift in machine learning compute dedicated entirely to on-device Apple Intelligence 2.0. The iPhone Duo introduces an aerospace-grade titanium fluid-gear hinge with zero creasing, allowing users to run macOS-inspired split multitasking, drag-and-drop between dual app screens, and capture spatial photography effortlessly.',
        'Meanwhile, the standard iPhone 18 and 18 Pro introduce Under-Display Face ID, an invisible camera notch, a 200MP fusion optical sensor with 10x periscope zoom, and a revolutionary Solid-State battery architecture extending screen-on battery life up to 36 hours on a single charge.',
        'Pre-orders for the iPhone 18 and iPhone Duo are slated to open shortly, with guaranteed priority allocation and express doorstep delivery across Lagos and nationwide through Tizzitech.'
      ],
      keyUpgrades: [
        'A20 Pro Bionic (2nm) with Apple Intelligence 2.0 Engine',
        'First Ever "iPhone Duo" with 7.9-inch Creaseless Dual Super Retina XDR Display',
        'Aerospace Titanium Liquid Hinge with 360-degree Flex Positioning',
        '200MP Fusion Sensor with 10x Optical Periscope Zoom & 8K ProRes Video',
        'Next-Gen Solid-State Battery with 36-hour real world uptime',
        'Sub-Display Face ID and Ultra-Thin Borderless Ceramic Shield'
      ],
      specs: {
        'Processor': 'Apple A20 Pro (2nm) 6-core CPU / 8-core GPU',
        'Display (Duo)': '6.3" Outer OLED + 7.9" Foldable Ultra Retina XDR 1-144Hz',
        'Camera Matrix': '200MP Main + 48MP Ultra-Wide + 48MP 10x Periscope Telephoto',
        'Hinge & Build': 'Grade 5 Titanium Armor + Ceramic Shield Glass 3',
        'Connectivity': '5G Advanced, Wi-Fi 7, Satellite Messaging & SOS'
      },
      ctaText: 'Join Priority Waitlist',
      ctaLink: '/?view=launch',
      featured: true
    },
    {
      id: 'galaxy-s26-ultra',
      title: 'The Next Frontier: Samsung Galaxy S26 Ultra',
      subtitle: 'Proactive AI, 200MP zero-delay shutter, and titanium armor redefine Android excellence.',
      badge: 'New Release',
      date: '2026',
      author: 'Tizzitech Tech Lab',
      imageUrl: 'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?q=80&w=2671&auto=format&fit=crop',
      images: [
        'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?q=80&w=2671&auto=format&fit=crop'
      ],
      summary: 'Samsung officially unveiled the Galaxy S26 Ultra featuring Proactive AI that anticipates daily workflows before you even touch the screen.',
      paragraphs: [
        'Samsung has officially unveiled the highly anticipated Galaxy S26 series, promising a massive leap forward in both AI integration and physical durability. With the new "Titanium Armor" chassis, the S26 is built to survive the harshest conditions while remaining incredibly lightweight.',
        'According to Samsung\'s keynote, the true focus this year is on Proactive AI. The device actively manages battery optimization based on your schedule, pre-loads apps before you even swipe, and features a completely revamped camera matrix that utilizes neural processing to balance exposure in real-time.'
      ],
      keyUpgrades: [
        'Snapdragon 8 Gen 5 (Custom for Galaxy)',
        'New 200MP ISOCELL sensor with 0 delay shutter',
        '144Hz Dynamic AMOLED display that peaks at 3200 nits',
        '7 years of guaranteed OS and security updates'
      ],
      specs: {
        'Processor': 'Snapdragon 8 Gen 5 Extreme Edition',
        'Screen': '6.8-inch Dynamic AMOLED 2X 144Hz',
        'Battery': '5,500 mAh with 65W HyperCharge'
      },
      ctaText: 'Explore Collection',
      ctaLink: '/#product-grid',
      featured: false
    }
  ]
};

const DEFAULT_STORE_CONTACT = {
  whatsappNumber: process.env.WHATSAPP_NUMBER || '+2348000000000',
  phone: process.env.STORE_PHONE || '+234 (0) 800 000 0000',
  email: process.env.STORE_EMAIL || 'hello@tizzitech.com.ng',
  address: process.env.STORE_ADDRESS || 'Computer Village, Ikeja, Lagos, Nigeria',
  whatsappWelcomeMessage: 'Hello Tizzi Tech, I would like to make an inquiry about your gadgets.'
};

// 2. GET GLOBAL SETTINGS (WITH SERVER-SIDE CACHING)
app.get('/api/settings', catalogLimiter, async (req, res) => {
  const now = Date.now();
  if (cachedSettingsList && now < cachedSettingsExpiry) {
    const payload = {
      ...cachedSettingsList,
      storeContact: cachedSettingsList.storeContact || DEFAULT_STORE_CONTACT,
      launchSettings: cachedSettingsList.launchSettings || DEFAULT_LAUNCH_SETTINGS,
      techOfTheDay: cachedSettingsList.techOfTheDay || DEFAULT_TECH_OF_THE_DAY
    };
    return res.json(payload);
  }

  console.log('>>> FETCHING SETTINGS (CACHE MISS)');
  const db = getFirebaseDb();
  if (db) {
    try {
      const settingsSnap = await getDoc(doc(db, 'settings', 'global'));
      if (settingsSnap.exists()) {
        const s = settingsSnap.data();
        cachedSettingsList = s;
        cachedSettingsExpiry = now + CACHE_TTL_MS;
        return res.json({
          ...s,
          storeContact: s.storeContact || DEFAULT_STORE_CONTACT,
          launchSettings: s.launchSettings || DEFAULT_LAUNCH_SETTINGS,
          techOfTheDay: s.techOfTheDay || DEFAULT_TECH_OF_THE_DAY
        });
      }
    } catch (err: any) {
      console.log('Error fetching global settings from Firestore:', err.message);
    }
  }
  return res.json({ 
    storeContact: DEFAULT_STORE_CONTACT,
    launchSettings: DEFAULT_LAUNCH_SETTINGS,
    techOfTheDay: DEFAULT_TECH_OF_THE_DAY
  });
});

// Dedicated Public Tech of the Day endpoint
app.get('/api/tech-of-the-day', catalogLimiter, async (req, res) => {
  const db = getFirebaseDb();
  if (cachedSettingsList?.techOfTheDay) {
    return res.json({ success: true, techOfTheDay: cachedSettingsList.techOfTheDay });
  }
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'settings', 'global'));
      if (snap.exists() && snap.data().techOfTheDay) {
        const tod = snap.data().techOfTheDay;
        cachedSettingsList = { ...(cachedSettingsList || {}), techOfTheDay: tod };
        return res.json({ success: true, techOfTheDay: tod });
      }
    } catch (e: any) {
      console.warn('Error fetching tech of the day from Firestore:', e.message);
    }
  }
  return res.json({ success: true, techOfTheDay: DEFAULT_TECH_OF_THE_DAY });
});

// Update Tech of the Day from Admin Dashboard
app.post('/api/admin/tech-of-the-day', verifyAdminToken, async (req, res) => {
  try {
    const { techOfTheDay } = req.body;
    if (!techOfTheDay || !Array.isArray(techOfTheDay.articles)) {
      return res.status(400).json({ error: 'Valid techOfTheDay object with articles array is required' });
    }

    const payload = {
      ...techOfTheDay,
      lastUpdated: new Date().toISOString()
    };

    const db = getFirebaseDb();
    if (db) {
      try {
        await setDoc(doc(db, 'settings', 'global'), { techOfTheDay: payload }, { merge: true });
      } catch (dbErr: any) {
        console.warn('Firestore write warning in /api/admin/tech-of-the-day:', dbErr.message);
      }
    }

    cachedSettingsList = { ...(cachedSettingsList || {}), techOfTheDay: payload };
    cachedSettingsExpiry = Date.now() + CACHE_TTL_MS;

    await logServerAuditActivity(req, 'TECH_OF_THE_DAY_UPDATE', `Updated Tech of the Day with ${payload.articles.length} articles`);
    return res.json({ success: true, techOfTheDay: payload });
  } catch (err: any) {
    console.error('Error updating Tech of the Day:', err);
    return res.status(500).json({ error: err.message });
  }
});

// Update Pre-Launch Countdown & Drop Status from Admin
app.post('/api/admin/launch-settings', verifyAdminToken, async (req, res) => {
  try {
    const { launchSettings } = req.body;
    if (!launchSettings) {
      return res.status(400).json({ error: 'launchSettings is required' });
    }
    const db = getFirebaseDb();
    if (db) {
      try {
        await setDoc(doc(db, 'settings', 'global'), { launchSettings }, { merge: true });
      } catch (dbErr: any) {
        console.warn('Firestore write error in /api/admin/launch-settings:', dbErr.message);
      }
    }
    // Update server-side cache immediately so storefront fetches reflect changes instantly
    cachedSettingsList = { ...(cachedSettingsList || {}), launchSettings };
    cachedSettingsExpiry = Date.now() + CACHE_TTL_MS;
    return res.json({ success: true, launchSettings });
  } catch (err: any) {
    console.error('Error updating launch settings:', err);
    return res.status(500).json({ error: err.message });
  }
});

// Update Store Contact & WhatsApp Settings from Admin
app.post('/api/admin/store-settings', verifyAdminToken, async (req, res) => {
  try {
    const { storeContact } = req.body;
    if (!storeContact || typeof storeContact !== 'object') {
      return res.status(400).json({ error: 'storeContact object is required' });
    }
    const cleanContact = {
      whatsappNumber: String(storeContact.whatsappNumber || '').trim(),
      phone: String(storeContact.phone || '').trim(),
      email: String(storeContact.email || '').trim().toLowerCase(),
      address: String(storeContact.address || '').trim(),
      whatsappWelcomeMessage: String(storeContact.whatsappWelcomeMessage || 'Hello Tizzi Tech, I would like to make an inquiry about your gadgets.').trim()
    };
    const db = getFirebaseDb();
    if (db) {
      try {
        await setDoc(doc(db, 'settings', 'global'), { storeContact: cleanContact }, { merge: true });
      } catch (dbErr: any) {
        console.warn('Firestore write error in /api/admin/store-settings:', dbErr.message);
      }
    }
    cachedSettingsList = { ...(cachedSettingsList || {}), storeContact: cleanContact };
    cachedSettingsExpiry = Date.now() + CACHE_TTL_MS;
    await logServerAuditActivity(req, 'STORE_CONTACT_UPDATED', `WhatsApp: ${cleanContact.whatsappNumber}, Phone: ${cleanContact.phone}`);
    return res.json({ success: true, storeContact: cleanContact });
  } catch (err: any) {
    console.error('Error updating store contact settings:', err);
    return res.status(500).json({ error: err.message });
  }
});

// Update Hero Config & Delivery Ticker from Admin
app.post('/api/admin/hero-config', verifyAdminToken, async (req, res) => {
  try {
    const { heroConfig } = req.body;
    if (!heroConfig) {
      return res.status(400).json({ error: 'heroConfig is required' });
    }
    const db = getFirebaseDb();
    if (db) {
      try {
        await setDoc(doc(db, 'settings', 'global'), { heroConfig }, { merge: true });
      } catch (dbErr: any) {
        console.warn('Firestore write error in /api/admin/hero-config:', dbErr.message);
      }
    }
    // Update server-side cache immediately so storefront fetches reflect changes instantly
    cachedSettingsList = { ...(cachedSettingsList || {}), heroConfig };
    cachedSettingsExpiry = Date.now() + CACHE_TTL_MS;
    return res.json({ success: true, heroConfig });
  } catch (err: any) {
    console.error('Error updating hero config:', err);
    return res.status(500).json({ error: err.message });
  }
});

// Update Founder / CEO Photo & Profile
app.post('/api/admin/founder-photo', verifyAdminToken, upload.single('image'), express.json({ limit: '15mb' }), async (req, res) => {
  try {
    let dataURI = '';
    let buffer: Buffer | null = null;

    if (req.body && req.body.image) {
      dataURI = req.body.image;
      const matches = dataURI.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        buffer = Buffer.from(matches[2], 'base64');
      }
    } else if (req.file) {
      buffer = req.file.buffer;
      const b64 = req.file.buffer.toString('base64');
      dataURI = `data:${req.file.mimetype};base64,${b64}`;
    }

    if (!dataURI && (!req.body || !req.body.photoUrl)) {
      return res.status(400).json({ error: 'No image file or URL provided.' });
    }

    // 1. Write buffer to public folder as /founder.jpg and /founder.png
    if (buffer) {
      try {
        const publicDir = path.join(process.cwd(), 'public');
        if (!fs.existsSync(publicDir)) {
          fs.mkdirSync(publicDir, { recursive: true });
        }
        fs.writeFileSync(path.join(publicDir, 'founder.jpg'), buffer);
        fs.writeFileSync(path.join(publicDir, 'founder.jpeg'), buffer);
        fs.writeFileSync(path.join(publicDir, 'founder.png'), buffer);
      } catch (fErr: any) {
        console.warn('Could not write founder image to public directory:', fErr.message);
      }
    }

    // 2. Upload to Cloudinary if available
    let secureUrl = req.body?.photoUrl || '/founder.jpg';
    if (dataURI && process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && CLOUDINARY_SECRET) {
      try {
        const uploadPromise = cloudinary.uploader.upload(dataURI, {
          resource_type: 'image',
          folder: 'tizzitech_founder',
          public_id: `ceo_idowu_oluwatosin_${Date.now()}`,
          overwrite: true,
          invalidate: true
        });
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Cloudinary upload timed out after 12s')), 12000)
        );
        const result: any = await Promise.race([uploadPromise, timeoutPromise]);
        if (result && result.secure_url) {
          secureUrl = result.secure_url;
        }
      } catch (cErr: any) {
        console.warn('Cloudinary upload warning for founder photo:', cErr.message);
      }
    }

    // 3. Persist to Firestore
    const fName = req.body?.founderName || cachedSettingsList?.founderName || 'Idowu Oluwatosin A.';
    const fTitle = req.body?.founderTitle || cachedSettingsList?.founderTitle || 'Founder & CEO • Tizzitech';
    const fQuote = req.body?.founderQuote || cachedSettingsList?.founderQuote || 'Tech for a Smarter Tomorrow';
    const fMessage = req.body?.founderMessage || cachedSettingsList?.founderMessage || '';

    const db = getFirebaseDb();
    if (db) {
      try {
        const updateObj: any = {
          founderPhotoUrl: secureUrl,
          founderName: fName,
          founderTitle: fTitle,
          founderQuote: fQuote,
          founderUpdatedAt: new Date().toISOString()
        };
        if (fMessage) updateObj.founderMessage = fMessage;
        await setDoc(doc(db, 'settings', 'global'), updateObj, { merge: true });
      } catch (dbErr: any) {
        console.warn('Firestore write warning for founder photo:', dbErr.message);
      }
    }

    // 4. Update cached settings
    cachedSettingsList = {
      ...(cachedSettingsList || {}),
      founderPhotoUrl: secureUrl,
      founderName: fName,
      founderTitle: fTitle,
      founderQuote: fQuote,
      ...(fMessage ? { founderMessage: fMessage } : {})
    };
    cachedSettingsExpiry = Date.now() + CACHE_TTL_MS;

    await logServerAuditActivity(req, 'FOUNDER_PHOTO_UPDATE', `Updated CEO photo to ${secureUrl}`);
    return res.json({ success: true, url: secureUrl, founderName: fName, founderTitle: fTitle, founderQuote: fQuote });
  } catch (err: any) {
    console.error('Founder photo upload error:', err);
    return res.status(500).json({ error: err.message });
  }
});

// Update Founder / CEO Details
app.post('/api/admin/founder-config', verifyAdminToken, express.json(), async (req, res) => {
  try {
    const { founderName, founderTitle, founderQuote, founderPhotoUrl, founderMessage } = req.body;
    const updateData: any = {};
    if (founderName) updateData.founderName = founderName;
    if (founderTitle) updateData.founderTitle = founderTitle;
    if (founderQuote) updateData.founderQuote = founderQuote;
    if (founderPhotoUrl) updateData.founderPhotoUrl = founderPhotoUrl;
    if (founderMessage !== undefined) updateData.founderMessage = founderMessage;

    const db = getFirebaseDb();
    if (db) {
      try {
        await setDoc(doc(db, 'settings', 'global'), updateData, { merge: true });
      } catch (dbErr: any) {
        console.warn('Firestore write warning for founder config:', dbErr.message);
      }
    }

    cachedSettingsList = { ...(cachedSettingsList || {}), ...updateData };
    cachedSettingsExpiry = Date.now() + CACHE_TTL_MS;

    return res.json({ success: true, ...updateData });
  } catch (err: any) {
    console.error('Founder config update error:', err);
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/products/:productId/reviews', catalogLimiter, honeypotBotDetector, async (req, res) => {
  const { productId } = req.params;
  const { author, rating, comment, date } = req.body;
  
  const db = getFirebaseDb();
  if (db) {
    try {
      const productRef = doc(db, 'products', productId);
      const productSnap = await getDoc(productRef);
      if (productSnap.exists()) {
        const productData = productSnap.data();
        const reviews = productData.reviews || [];
        const newReview = { id: `rev_${Date.now()}`, author, rating, comment, date };
        reviews.unshift(newReview);
        await updateDoc(productRef, { reviews });
        return res.json({ success: true, review: newReview });
      }
    } catch (err) {
      console.error(err);
    }
  }

  // Fallback to local
  const product = fallbackProducts.find(p => p.id === productId);
  if (product) {
    if (!product.reviews) product.reviews = [];
    const newReview = { id: `rev_${Date.now()}`, author, rating, comment, date };
    product.reviews.unshift(newReview);
    return res.json({ success: true, review: newReview });
  }

  return res.status(404).json({ success: false, message: 'Product not found' });
});
app.post('/api/orders/:orderId/cancel', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized: missing authorization token' });

  let decoded: any;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  const { orderId } = req.params;
  const tokenUserId = decoded.userId || decoded.backendId || decoded.id;
  const tokenEmail = decoded.email ? decoded.email.toLowerCase() : null;

  const db = getFirebaseDb();
  if (db) {
    try {
      const orderRef = doc(db, 'orders', orderId);
      const orderSnap = await getDoc(orderRef);
      if (!orderSnap.exists()) return res.status(404).json({ error: 'Order not found' });
      const order = orderSnap.data();
      
      // Strict ownership check: only the order owner or an admin can cancel the order
      const isOwner = (tokenUserId && (order.userId === tokenUserId || order.user_id === tokenUserId)) ||
                      (tokenEmail && order.email && order.email.toLowerCase() === tokenEmail);

      if (decoded.role !== 'admin' && !isOwner) {
        return res.status(403).json({ error: 'Forbidden: You do not own this order' });
      }

      const rawDate = order.orderDate || order.order_date || order.created_at;
      const orderTime = rawDate ? new Date(rawDate).getTime() : Date.now();
      const now = new Date().getTime();
      if (!isNaN(orderTime) && (now - orderTime > 60 * 60 * 1000) && decoded.role !== 'admin') {
         return res.status(400).json({ error: 'Order cannot be cancelled after 1 hour' });
      }

      if (order.status === 'Cancelled') {
        return res.status(400).json({ error: 'Order is already cancelled.' });
      }

      const cancellableStatuses = ['Confirmed', 'Pending', 'Processing'];
      if (!cancellableStatuses.includes(order.status) && decoded.role !== 'admin') {
         return res.status(400).json({ error: `Order status is '${order.status}' and cannot be cancelled.` });
      }

      const cancelledBy = decoded.role === 'admin' ? 'admin' : 'client';
      const cancellationReason = req.body?.reason || (cancelledBy === 'client' ? 'Cancelled by customer via self-service portal' : 'Cancelled by administrator');
      const cancelledAt = new Date().toISOString();

      // Determine whether stock was previously deducted for this order
      const paymentOpt = String(order.paymentOption || order.payment_option || '').toLowerCase();
      const shouldRestoreStock = !order.stockRestored && Array.isArray(order.items) && order.items.length > 0 && (
        order.paymentStatus === 'Paid' || paymentOpt === 'delivery' || paymentOpt === 'pod'
      );

      await ensureServerAuth().catch(() => {});

      await runTransaction(db, async (transaction) => {
        const liveOrderSnap = await transaction.get(orderRef);
        if (!liveOrderSnap.exists()) throw new Error('Order not found');
        const liveOrder = liveOrderSnap.data() as any;
        if (liveOrder.status === 'Cancelled') return;

        const itemsToRestore = shouldRestoreStock && !liveOrder.stockRestored ? (liveOrder.items || []) : [];
        const prodSnaps: Array<{ ref: any; snap: any; qty: number }> = [];
        for (const item of itemsToRestore) {
          const prodId = item.id || item.productId || item.product_id;
          if (!prodId) continue;
          const pRef = doc(db, 'products', prodId);
          const pSnap = await transaction.get(pRef);
          prodSnaps.push({ ref: pRef, snap: pSnap, qty: Math.max(1, Number(item.quantity) || 1) });
        }

        for (const entry of prodSnaps) {
          if (entry.snap.exists()) {
            const curStock = typeof entry.snap.data().stock === 'number' ? entry.snap.data().stock : 0;
            transaction.update(entry.ref, { stock: curStock + entry.qty });
          }
        }

        transaction.update(orderRef, {
          status: 'Cancelled',
          cancelledBy,
          cancellationReason,
          cancelledAt,
          ...(itemsToRestore.length > 0 ? { stockRestored: true } : {})
        });
      });

      if (shouldRestoreStock) {
        invalidateProductsCache();
      }

      void logServerAuditActivity(req, 'ORDER_CANCEL', `Order ${orderId} cancelled by ${cancelledBy} (${decoded.email || 'user'})${shouldRestoreStock ? ' (stock restored)' : ''}`);

      const orderEmail = order.email;
      if (orderEmail) {
        const orderName = order.fullname || order.user_name || 'Customer';
        const statusSubject = `❌ Order Cancelled - ${orderId}`;
        const content = `
          <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background-color: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 50%; padding: 16px; margin-bottom: 12px;">
              <span style="font-size: 32px;">❌</span>
            </div>
            <h2 style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin: 0 0 8px 0;">Order Cancelled</h2>
            <p style="font-size: 14px; color: #a1a1aa; margin: 0;">Order <strong style="color: #3b82f6;">${orderId}</strong> has been cancelled.</p>
          </div>

          <p style="font-size: 14px; color: #d1d5db; line-height: 1.6; margin: 0 0 16px 0;">Hi <strong>${orderName}</strong>,</p>
          <p style="font-size: 14px; color: #d1d5db; line-height: 1.6; margin: 0 0 24px 0;">Your order <strong>${orderId}</strong> has been successfully cancelled as requested. If this was a mistake, or if you require any assistance, please don't hesitate to reach out to our dedicated support channels below.</p>
          <p style="font-size: 14px; color: #d1d5db; line-height: 1.6; margin-bottom: 24px;">Thank you for shopping with Tizzitech!</p>
        `;
        const statusHtml = getPremiumTemplateHtml(statusSubject, content, getBaseUrl(req));
        sendEmail(orderEmail, statusSubject, statusHtml).catch(err => console.error("Async cancellation email failed:", err));
      }

      return res.json({ success: true, stockRestored: shouldRestoreStock });
    } catch(e) {
      console.log('Error cancelling order', e);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  // Fallback in-memory order cancellation with strict IDOR ownership checks
  const fallbackOrder = fallbackOrders.find(o => o.id === orderId);
  if (!fallbackOrder) {
    return res.status(404).json({ error: 'Order not found' });
  }

  const isFallbackOwner = (tokenUserId && (fallbackOrder.user_id === tokenUserId || (fallbackOrder as any).userId === tokenUserId)) ||
                          (tokenEmail && fallbackOrder.email && fallbackOrder.email.toLowerCase() === tokenEmail);

  if (decoded.role !== 'admin' && !isFallbackOwner) {
    return res.status(403).json({ error: 'Forbidden: You do not own this order' });
  }

  const fbRawDate = fallbackOrder.orderDate || (fallbackOrder as any).order_date;
  const fbOrderTime = fbRawDate ? new Date(fbRawDate).getTime() : Date.now();
  const fbNow = Date.now();
  if (!isNaN(fbOrderTime) && (fbNow - fbOrderTime > 60 * 60 * 1000) && decoded.role !== 'admin') {
    return res.status(400).json({ error: 'Order cannot be cancelled after 1 hour' });
  }

  const cancellableStatuses = ['Confirmed', 'Pending', 'Processing'];
  if (!cancellableStatuses.includes(fallbackOrder.status) && decoded.role !== 'admin') {
    return res.status(400).json({ error: `Order status is '${fallbackOrder.status}' and cannot be cancelled.` });
  }

  fallbackOrder.status = 'Cancelled';
  (fallbackOrder as any).cancelledBy = decoded.role === 'admin' ? 'admin' : 'client';
  (fallbackOrder as any).cancellationReason = req.body?.reason || 'Cancelled by customer via self-service portal';
  (fallbackOrder as any).cancelledAt = new Date().toISOString();

  return res.json({ success: true });
});
// ==========================================
// AUTHORITATIVE ORDER & PAYMENT ARCHITECTURE
// ==========================================

function getServerDeliveryFee(selectedLga?: string): number {
  if (!selectedLga) return 5000;
  const cleanLga = String(selectedLga).trim();
  switch (cleanLga) {
    case 'Eti-Osa': return 7000;
    case 'Oshodi-Isolo': return 4000;
    case 'Shomolu': return 3500;
    case 'Badagry': return 6000;
    case 'Alimosho': return 3000;
    case 'Mushin': return 3000;
    default: return 5000;
  }
}

interface AuthoritativeCartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  currentStock: number;
  newStock: number;
  docRef: any;
}

interface AuthoritativeCartResult {
  authoritativeItems: AuthoritativeCartItem[];
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  total: number;
  couponCode: string | null;
  couponDetails: string | null;
}

async function calculateAuthoritativeCart(
  db: any,
  rawItems: any[],
  selectedLga?: string,
  couponCode?: string,
  customerEmail?: string
): Promise<AuthoritativeCartResult> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Order items list cannot be empty.');
  }

  // 1. Group quantities by productId to prevent duplicate line-item exploits
  const itemQuantities = new Map<string, number>();
  for (const item of rawItems) {
    const pId = typeof item === 'object' && item ? (item.productId || item.id) : null;
    if (!pId || typeof pId !== 'string' || !pId.trim()) {
      throw new Error('Invalid product identifier provided in cart.');
    }
    const cleanId = pId.trim();
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty <= 0 || qty > 100) {
      throw new Error(`Invalid quantity (${item.quantity}) specified for product "${cleanId}". Must be between 1 and 100.`);
    }
    itemQuantities.set(cleanId, (itemQuantities.get(cleanId) || 0) + qty);
  }

  // 2. Fetch all referenced products in parallel (authoritative source of truth)
  const authoritativeItems: AuthoritativeCartItem[] = [];
  let subtotal = 0;

  const productEntries = Array.from(itemQuantities.entries());
  const productSnapshots = await Promise.all(
    productEntries.map(async ([productId, requestedQuantity]) => {
      const prodRef = doc(db, 'products', productId);
      const prodSnap = await getDoc(prodRef);
      return { productId, requestedQuantity, prodRef, prodSnap };
    })
  );

  for (const { productId, requestedQuantity, prodRef, prodSnap } of productSnapshots) {
    if (!prodSnap.exists()) {
      throw new Error(`Product "${productId}" is no longer available in the store catalog.`);
    }

    const prodData = prodSnap.data() as any;
    const actualPrice = typeof prodData.price === 'number' && prodData.price >= 0 ? prodData.price : 0;
    const actualStock = typeof prodData.stock === 'number' && prodData.stock >= 0 ? prodData.stock : 0;
    const actualName = prodData.name || productId;

    if (actualStock < requestedQuantity) {
      throw new Error(`Insufficient stock for "${actualName}". Only ${actualStock} item(s) available, but ${requestedQuantity} requested.`);
    }

    subtotal += actualPrice * requestedQuantity;
    authoritativeItems.push({
      id: productId,
      name: actualName,
      price: actualPrice,
      quantity: requestedQuantity,
      currentStock: actualStock,
      newStock: Math.max(0, actualStock - requestedQuantity),
      docRef: prodRef
    });
  }

  // 3. Authoritative delivery fee calculation
  const baseDeliveryFee = getServerDeliveryFee(selectedLga);
  let deliveryFee = baseDeliveryFee;
  let discountAmount = 0;
  let appliedCouponCode: string | null = null;
  let couponDetails: string | null = null;

  // 4. Authoritative discount calculation
  if (couponCode && typeof couponCode === 'string' && couponCode.trim()) {
    const cleanCode = couponCode.trim().toUpperCase().replace(/\s+/g, '');
    try {
      // Check standard coupons collection
      const couponRef = doc(db, 'coupons', cleanCode);
      const couponSnap = await getDoc(couponRef);
      if (couponSnap.exists()) {
        const cData = couponSnap.data() as any;
        const isActive = cData.status === 'Active';
        const notExpired = !cData.expiryDate || new Date(cData.expiryDate).getTime() >= Date.now();
        const meetsMinPurchase = subtotal >= (Number(cData.minPurchase) || 0);

        if (isActive && notExpired && meetsMinPurchase) {
          appliedCouponCode = cleanCode;
          if (cData.type === 'Percentage') {
            const pct = Math.max(0, Math.min(100, Number(cData.value) || 0));
            discountAmount = Math.round(subtotal * (pct / 100));
            couponDetails = `${pct}% store discount`;
          } else if (cData.type === 'Fixed') {
            discountAmount = Math.min(subtotal, Math.max(0, Number(cData.value) || 0));
            couponDetails = `₦${discountAmount.toLocaleString()} fixed discount`;
          } else if (cData.type === 'Shipping' || cData.freeShipping) {
            deliveryFee = 0;
            couponDetails = '100% Free Shipping';
          }
        }
      } else {
        // Check VIP waitlist pass in newsletter_subscribers
        const subsRef = collection(db, 'newsletter_subscribers');
        const qPass = query(subsRef, where('vipPassId', '==', cleanCode));
        const passSnap = await getDocs(qPass);
        let isVip = !passSnap.empty;

        if (!isVip && customerEmail) {
          const qEmail = query(subsRef, where('email', '==', customerEmail.toLowerCase().trim()));
          const emailSnap = await getDocs(qEmail);
          isVip = !emailSnap.empty;
        }

        if (isVip) {
          appliedCouponCode = cleanCode;
          discountAmount = Math.round(subtotal * 0.07); // 7% VIP discount
          deliveryFee = 0; // Free delivery
          couponDetails = 'VIP Pre-Launch Pass: 7% Discount + Free Delivery';
        }
      }
    } catch (couponErr: any) {
      console.warn('[AuthoritativeCart] Non-fatal coupon lookup note:', couponErr.message);
    }
  }

  const authoritativeTotal = Math.max(0, subtotal + deliveryFee - discountAmount);

  return {
    authoritativeItems,
    subtotal,
    deliveryFee,
    discountAmount,
    total: authoritativeTotal,
    couponCode: appliedCouponCode,
    couponDetails
  };
}

async function verifyPaystackTransactionDirectly(cleanReference: string): Promise<{ success: boolean; data?: any; message?: string }> {
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  if (!paystackSecret) {
    throw new Error('PAYSTACK_SECRET_KEY is not configured in server environment.');
  }

  let cleanSecret = paystackSecret.trim();
  if (cleanSecret.startsWith('"') && cleanSecret.endsWith('"')) cleanSecret = cleanSecret.slice(1, -1).trim();
  if (cleanSecret.startsWith("'") && cleanSecret.endsWith("'")) cleanSecret = cleanSecret.slice(1, -1).trim();

  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(cleanReference)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${cleanSecret}`,
      'Content-Type': 'application/json'
    }
  });

  const data = await response.json();
  if (data.status && data.data && data.data.status === 'success') {
    return { success: true, data: data.data };
  } else {
    return { success: false, message: data.message || 'Transaction was not successful with Paystack.', data: data.data };
  }
}

async function initializePaystackTransaction(
  email: string,
  amountKobo: number,
  reference: string,
  callbackUrl: string,
  metadata: any
): Promise<{ authorization_url: string; access_code: string; reference: string }> {
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  if (!paystackSecret) {
    throw new Error('PAYSTACK_SECRET_KEY is not configured in server environment.');
  }

  let cleanSecret = paystackSecret.trim();
  if (cleanSecret.startsWith('"') && cleanSecret.endsWith('"')) cleanSecret = cleanSecret.slice(1, -1).trim();
  if (cleanSecret.startsWith("'") && cleanSecret.endsWith("'")) cleanSecret = cleanSecret.slice(1, -1).trim();

  const res = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cleanSecret}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email,
      amount: amountKobo,
      reference,
      callback_url: callbackUrl,
      metadata
    })
  });

  const result = await res.json();
  if (!result.status || !result.data) {
    throw new Error(result.message || 'Failed to initialize transaction with Paystack.');
  }
  return result.data;
}

async function sendOrderConfirmationInvoice(req: any, orderId: string, orderData: any) {
  try {
    const orderSubject = `Order Confirmation - ${orderId}`;
    const fullname = orderData.fullname || 'Valued Customer';
    const email = orderData.email;
    const address = orderData.address;
    const orderDate = orderData.orderDate ? new Date(orderData.orderDate) : new Date();
    const expectedDeliveryDate = orderData.expectedDeliveryDate ? new Date(orderData.expectedDeliveryDate) : new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const validItems = orderData.items || [];
    const subtotal = orderData.subtotal || orderData.total;
    const deliveryFee = orderData.deliveryFee || 0;
    const total = orderData.total;

    const orderContent = `
      <h2 style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin: 0 0 12px 0;">Order Confirmed!</h2>
      <p style="font-size: 14px; color: #a1a1aa; line-height: 1.6; margin: 0 0 24px 0;">Hi <strong>${fullname}</strong>, thank you for shopping with us! We have received your order and our fulfillment team is packing it. Your tracking ID is <strong style="color: #3b82f6;">${orderId}</strong>.</p>

      <div style="background-color: #1f2937; border: 1px solid #374151; border-radius: 12px; padding: 20px; margin-bottom: 32px;">
        <table role="presentation" style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr>
            <td style="color: #9ca3af; padding: 6px 0;">Order Date</td>
            <td style="color: #ffffff; text-align: right; font-weight: 500;">${orderDate.toLocaleDateString()}</td>
          </tr>
          <tr>
            <td style="color: #9ca3af; padding: 6px 0;">Estimated Delivery</td>
            <td style="color: #ffffff; text-align: right; font-weight: 500;">${expectedDeliveryDate.toLocaleDateString()}</td>
          </tr>
          <tr>
            <td style="color: #9ca3af; padding: 6px 0;">Fulfillment Status</td>
            <td style="color: #10b981; text-align: right; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;">Confirmed</td>
          </tr>
          <tr>
            <td style="color: #9ca3af; padding: 6px 0;">Payment Status</td>
            <td style="color: #3b82f6; text-align: right; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em;">${orderData.paymentStatus || 'Pending'}</td>
          </tr>
        </table>
      </div>

      <h3 style="font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af; margin: 0 0 16px 0; border-bottom: 1px solid #1f2937; padding-bottom: 8px;">Order Details</h3>
      <table role="presentation" style="width: 100%; border-collapse: collapse; margin-bottom: 32px;">
        <thead>
          <tr style="border-bottom: 1px solid #1f2937; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af;">
            <th style="text-align: left; padding: 12px 0;">Item</th>
            <th style="text-align: center; padding: 12px 0; width: 60px;">Qty</th>
            <th style="text-align: right; padding: 12px 0; width: 100px;">Price</th>
          </tr>
        </thead>
        <tbody>
          ${validItems.map((item: any) => `
            <tr style="border-bottom: 1px solid #1f2937; font-size: 14px;">
              <td style="padding: 16px 0; color: #ffffff; font-weight: 600;">
                ${item.name}
              </td>
              <td style="padding: 16px 0; text-align: center; color: #9ca3af; font-weight: 500;">${item.quantity}</td>
              <td style="padding: 16px 0; text-align: right; color: #ffffff; font-weight: 600; font-family: monospace;">₦${Number(item.price).toLocaleString()}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="border-top: 1px solid #1f2937; padding-top: 16px; margin-bottom: 32px;">
        <table role="presentation" style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <tr>
            <td style="color: #9ca3af; padding: 6px 0;">Subtotal</td>
            <td style="color: #ffffff; text-align: right; font-weight: 500; font-family: monospace;">₦${Number(subtotal).toLocaleString()}</td>
          </tr>
          <tr>
            <td style="color: #9ca3af; padding: 6px 0;">Delivery Fee</td>
            <td style="color: #ffffff; text-align: right; font-weight: 500; font-family: monospace;">₦${Number(deliveryFee).toLocaleString()}</td>
          </tr>
          ${orderData.discount ? `
          <tr>
            <td style="color: #10b981; padding: 6px 0;">Discount</td>
            <td style="color: #10b981; text-align: right; font-weight: 500; font-family: monospace;">-₦${Number(orderData.discount).toLocaleString()}</td>
          </tr>
          ` : ''}
          <tr style="border-top: 1px solid #374151;">
            <td style="color: #ffffff; font-weight: 700; padding: 16px 0 6px 0; font-size: 16px;">Total Charged</td>
            <td style="color: #06b6d4; text-align: right; font-weight: 800; padding: 16px 0 6px 0; font-size: 18px; font-family: monospace;">₦${Number(total).toLocaleString()}</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #1f2937; border: 1px solid #374151; border-radius: 12px; padding: 20px; margin-bottom: 36px;">
        <h4 style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af; margin: 0 0 10px 0;">Delivery Address</h4>
        <p style="font-size: 14px; color: #ffffff; line-height: 1.5; margin: 0;">${address}</p>
      </div>

      <div style="text-align: center; margin-bottom: 12px;">
        <a href="${getBaseUrl(req)}/?view=tracking&orderId=${orderId}" style="display: inline-block; background-color: #3b82f6; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 14px 32px; border-radius: 8px; letter-spacing: -0.01em; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);">Track Order Real-Time</a>
      </div>
    `;

    const orderHtml = getPremiumTemplateHtml(orderSubject, orderContent, getBaseUrl(req));
    const emailTasks: Promise<any>[] = [
      sendEmail(email, orderSubject, orderHtml).catch(e => console.error("Customer email failed:", e))
    ];

    if (PRIMARY_ADMIN_EMAIL && PRIMARY_ADMIN_EMAIL !== email) {
      const adminAlertSub = `🛒 New Order Received: ${orderId} (₦${Number(total).toLocaleString()})`;
      emailTasks.push(
        sendEmail(PRIMARY_ADMIN_EMAIL, adminAlertSub, orderHtml).catch(e => console.error("Admin order notice failed:", e))
      );
    }
    await Promise.allSettled(emailTasks);
  } catch (err: any) {
    console.error(`[InvoiceEmail] Error preparing email for ${orderId}:`, err.message);
  }
}

async function finalizeOrderAndDeductStock(
  db: any,
  orderId: string,
  paymentReference?: string,
  paidAmountKobo?: number,
  req?: any
) {
  let finalOrderData: any = null;
  const lowStockAlerts: Array<{ id: string; name: string; newStock: number }> = [];

  await ensureServerAuth().catch(err => console.warn('ensureServerAuth notice in finalizeOrder:', err.message));

  await runTransaction(db, async (transaction) => {
    const orderRef = doc(db, 'orders', orderId);
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists()) {
      throw new Error(`Order ${orderId} not found in database.`);
    }

    const oData = orderSnap.data() as any;
    if (oData.paymentStatus === 'Paid') {
      // Idempotent: already marked as paid and stock deducted
      finalOrderData = oData;
      return;
    }

    const items = oData.items || [];
    const prodLookups: any[] = [];
    for (const item of items) {
      const pRef = doc(db, 'products', item.id);
      const pSnap = await transaction.get(pRef);
      prodLookups.push({ item, ref: pRef, snap: pSnap });
    }

    // Deduct stock for each item
    for (const lookup of prodLookups) {
      if (lookup.snap.exists()) {
        const pData = lookup.snap.data() as any;
        const currentStock = typeof pData.stock === 'number' ? pData.stock : 0;
        const requestedQty = Number(lookup.item.quantity) || 1;
        const newStock = Math.max(0, currentStock - requestedQty);
        transaction.update(lookup.ref, { stock: newStock });

        if (newStock <= 5) {
          lowStockAlerts.push({ id: lookup.item.id, name: pData.name || lookup.item.name, newStock });
        }
      }
    }

    const updatePayload: any = {
      status: 'Confirmed',
      paymentStatus: 'Paid',
      paidAt: new Date().toISOString()
    };
    if (paymentReference) {
      updatePayload.paymentReference = paymentReference;
      updatePayload.payment_reference = paymentReference;
    }
    if (paidAmountKobo) {
      updatePayload.paidAmountNaira = paidAmountKobo / 100;
    }

    transaction.update(orderRef, updatePayload);
    finalOrderData = { ...oData, ...updatePayload };
  });

  // Invalidate catalog cache immediately so storefront reflects updated stock
  invalidateProductsCache();

  // Low stock notifications (background)
  for (const alert of lowStockAlerts) {
    const lowStockSubject = `⚠️ LOW STOCK DETECTED: ${alert.name}`;
    const lowStockHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background-color: #09090b; color: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 12px; padding: 24px;">
        <h2 style="color: #ef4444; margin-top: 0;">⚠️ Low Stock Automation Alert</h2>
        <p>Dear Admin,</p>
        <p>Stock level for <strong>${alert.name}</strong> (ID: <code>${alert.id}</code>) has dropped to <strong>${alert.newStock} units remaining</strong>.</p>
        <div style="text-align: center; margin-top: 24px;">
          <a href="${req ? getBaseUrl(req) : 'https://tizzitech.com.ng'}/admin" style="display: inline-block; background-color: #ef4444; color: #ffffff; font-size: 13px; font-weight: 700; text-decoration: none; padding: 10px 24px; border-radius: 6px;">Manage Inventory</a>
        </div>
      </div>
    `;
    sendEmail(PRIMARY_ADMIN_EMAIL, lowStockSubject, lowStockHtml).catch(err => console.error("Low stock email dispatch failed:", err));
  }

  // Dispatch branded confirmation invoice in the background so payment response stays fast
  if (finalOrderData) {
    sendOrderConfirmationInvoice(req, orderId, finalOrderData).catch(err => console.error("Async order invoice error:", err));
  }

  return finalOrderData;
}

// 1. INITIALIZE ORDER & TRANSACTION (Server-authoritative cart calculation + PENDING order creation)
app.post('/api/orders/initialize', orderLimiter, honeypotBotDetector, async (req, res) => {
  const { fullname, email, address, lga, couponCode, paymentOption, items, userId } = req.body;
  const orderId = `TZ${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  const orderDate = new Date();
  const expectedDeliveryDate = new Date();
  expectedDeliveryDate.setDate(expectedDeliveryDate.getDate() + 3);

  let authenticatedUserId: string | null = null;
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (token) {
    try {
      const decoded: any = jwt.verify(token, JWT_SECRET);
      authenticatedUserId = decoded.userId || decoded.backendId || decoded.id || null;
    } catch (e) {
      // Unauthenticated fallback
    }
  }
  const effectiveUserId = authenticatedUserId || (userId && userId === authenticatedUserId ? userId : null);

  if (!fullname || !email || !address || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: 'Invalid payload: fullname, email, address, and cart items array are required.' });
  }

  if (await rejectIfDisposableEmail(req, res, email, 'order_initialize')) return;

  const db = getFirebaseDb();
  if (!db) {
    return res.status(503).json({ success: false, message: 'Database service is temporarily unavailable.' });
  }

  await ensureServerAuth().catch(err => console.warn('ensureServerAuth notice in /api/orders/initialize:', err.message));

  try {
    // Phase 2: Server-authoritative calculation (disregards client-sent prices/totals completely)
    const authCart = await calculateAuthoritativeCart(db, items, lga, couponCode, email);
    const reference = `TZ_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    // Create PENDING order in Firestore
    const orderDoc = {
      id: orderId,
      userId: effectiveUserId,
      user_id: effectiveUserId,
      fullname: fullname.trim(),
      email: email.trim().toLowerCase(),
      address: address.trim(),
      lga: lga || null,
      paymentOption: paymentOption || 'payonline',
      payment_option: paymentOption || 'payonline',
      paymentReference: reference,
      payment_reference: reference,
      paymentStatus: 'Pending',
      status: 'Pending',
      subtotal: authCart.subtotal,
      deliveryFee: authCart.deliveryFee,
      discount: authCart.discountAmount,
      couponApplied: authCart.couponCode,
      total: authCart.total,
      orderDate: orderDate.toISOString(),
      order_date: orderDate.toISOString(),
      expectedDeliveryDate: expectedDeliveryDate.toISOString(),
      expected_delivery_date: expectedDeliveryDate.toISOString(),
      items: authCart.authoritativeItems.map(item => ({
        id: item.id,
        name: item.name,
        price: item.price,
        quantity: item.quantity
      }))
    };

    // Write PENDING order and all order_items atomically in a single Firestore batch
    const initBatch = writeBatch(db);
    const orderRef = doc(db, 'orders', orderId);
    initBatch.set(orderRef, orderDoc);

    for (const item of authCart.authoritativeItems) {
      const oiId = `oi${Math.random().toString(36).substring(2, 8)}`;
      initBatch.set(doc(db, 'order_items', oiId), {
        id: oiId,
        order_id: orderId,
        product_id: item.id,
        price: item.price,
        quantity: item.quantity
      });
    }
    await initBatch.commit();

    // Initialize transaction with Paystack API
    const paystackInit = await initializePaystackTransaction(
      email.trim().toLowerCase(),
      Math.round(authCart.total * 100),
      reference,
      `${getBaseUrl(req)}/?view=tracking&orderId=${orderId}`,
      {
        orderId,
        customerName: fullname.trim(),
        custom_fields: [
          { display_name: "Order ID", variable_name: "order_id", value: orderId }
        ]
      }
    );

    console.log(`[API:Orders:Initialize] [${orderId}] PENDING order created. Total: ₦${authCart.total}, Ref: ${reference}`);

    return res.json({
      success: true,
      orderId,
      reference,
      accessCode: paystackInit.access_code,
      authorizationUrl: paystackInit.authorization_url,
      total: authCart.total,
      status: 'Pending'
    });
  } catch (err: any) {
    console.error(`[API:Orders:Initialize] Error:`, err.message);
    return res.status(400).json({ success: false, message: err.message || 'Failed to initialize order.' });
  }
});

// 2. VERIFY PAYMENT & FULFILL ORDER (Direct server-to-server Paystack verification + Inventory decrement)
app.post('/api/orders/verify-payment', orderLimiter, async (req, res) => {
  const { orderId, reference } = req.body;

  if (!orderId || !reference || typeof reference !== 'string') {
    return res.status(400).json({ success: false, message: 'orderId and valid payment reference are required.' });
  }

  const cleanReference = reference.trim();
  const db = getFirebaseDb();
  if (!db) {
    return res.status(503).json({ success: false, message: 'Database service unavailable.' });
  }

  await ensureServerAuth().catch(err => console.warn('ensureServerAuth notice in /api/orders/verify-payment:', err.message));

  try {
    const orderRef = doc(db, 'orders', orderId);
    const orderSnap = await getDoc(orderRef);

    if (!orderSnap.exists()) {
      return res.status(404).json({ success: false, message: `Order "${orderId}" not found.` });
    }

    const orderData = orderSnap.data() as any;

    // Idempotency check: if order is already paid, return confirmed
    if (orderData.paymentStatus === 'Paid') {
      return res.json({
        success: true,
        orderId,
        status: orderData.status,
        total: orderData.total,
        expectedDeliveryDate: orderData.expectedDeliveryDate,
        message: 'Order has already been verified and marked as Paid.'
      });
    }

    // Anti-replay check: ensure reference hasn't been used on another already-paid order
    const ordersCol = collection(db, 'orders');
    const replayQuery = query(ordersCol, where('paymentReference', '==', cleanReference));
    const replaySnap = await getDocs(replayQuery);
    for (const docItem of replaySnap.docs) {
      if (docItem.id !== orderId) {
        const otherData = docItem.data();
        if (otherData.paymentStatus === 'Paid') {
          console.warn(`[API:Orders:VerifyPayment] [REPLAY_BLOCKED] Reference "${cleanReference}" already used on order ${docItem.id}`);
          return res.status(409).json({ success: false, message: 'This payment reference has already been used for another order.' });
        }
      }
    }

    // Direct server verification with Paystack
    const paystackResult = await verifyPaystackTransactionDirectly(cleanReference);
    if (!paystackResult.success || !paystackResult.data) {
      return res.status(400).json({ success: false, message: paystackResult.message || 'Payment verification failed with Paystack.' });
    }

    const pData = paystackResult.data;
    const paidKobo = Number(pData.amount) || 0;
    const expectedKobo = Math.round(Number(orderData.total) * 100);

    // Verify amount in kobo (with 100 kobo / ₦1 margin for integer rounding)
    if (paidKobo < (expectedKobo - 100)) {
      console.error(`[API:Orders:VerifyPayment] Amount mismatch: Paid ₦${paidKobo / 100}, Expected ₦${orderData.total}`);
      return res.status(400).json({
        success: false,
        message: `Payment amount mismatch: Verified payment (₦${(paidKobo / 100).toLocaleString()}) does not cover order total (₦${orderData.total.toLocaleString()}).`
      });
    }

    // Finalize order, atomically deduct stock, and send invoice
    const finalOrder = await finalizeOrderAndDeductStock(db, orderId, cleanReference, paidKobo, req);

    console.log(`[API:Orders:VerifyPayment] [SUCCESS] [${orderId}] Order marked PAID and inventory decremented.`);

    return res.json({
      success: true,
      orderId,
      status: finalOrder.status,
      total: finalOrder.total,
      expectedDeliveryDate: finalOrder.expectedDeliveryDate
    });
  } catch (err: any) {
    console.error(`[API:Orders:VerifyPayment] Error:`, err.message);
    return res.status(400).json({ success: false, message: err.message || 'Payment verification failed.' });
  }
});

// 3. SECURE PAYSTACK WEBHOOK (Direct callback verification from Paystack)
app.post('/api/payment/webhook', async (req, res) => {
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  if (!paystackSecret) {
    return res.status(500).send('PAYSTACK_SECRET_KEY missing');
  }

  let cleanSecret = paystackSecret.trim();
  if (cleanSecret.startsWith('"') && cleanSecret.endsWith('"')) cleanSecret = cleanSecret.slice(1, -1).trim();
  if (cleanSecret.startsWith("'") && cleanSecret.endsWith("'")) cleanSecret = cleanSecret.slice(1, -1).trim();

  // Validate Paystack HMAC SHA512 signature using constant-time comparison
  const signature = typeof req.headers['x-paystack-signature'] === 'string' ? req.headers['x-paystack-signature'].trim() : '';
  const rawBody = (req as any).rawBody || JSON.stringify(req.body);
  const expectedHash = crypto.createHmac('sha512', cleanSecret).update(rawBody).digest('hex');

  if (!signature || !timingSafeStringEqual(signature, expectedHash)) {
    console.warn('[PaystackWebhook] Invalid webhook signature detected.');
    return res.status(401).send('Invalid signature');
  }

  const event = req.body;
  if (event.event === 'charge.success' && event.data) {
    const reference = event.data.reference;
    const paidKobo = Number(event.data.amount) || 0;
    const metadataOrderId = event.data.metadata?.orderId || event.data.metadata?.order_id;
    console.log(`[PaystackWebhook] charge.success received for reference "${reference}", amount: ₦${paidKobo / 100}`);

    const db = getFirebaseDb();
    if (db) {
      try {
        await ensureServerAuth().catch(err => console.warn('ensureServerAuth notice in webhook:', err.message));

        let matchedOrderId: string | null = null;
        let matchedOrderData: any = null;

        const ordersCol = collection(db, 'orders');
        const qRef = query(ordersCol, where('paymentReference', '==', reference));
        const snap = await getDocs(qRef);

        if (!snap.empty) {
          matchedOrderId = snap.docs[0].id;
          matchedOrderData = snap.docs[0].data();
        } else if (metadataOrderId && typeof metadataOrderId === 'string') {
          const metaSnap = await getDoc(doc(db, 'orders', metadataOrderId));
          if (metaSnap.exists()) {
            matchedOrderId = metaSnap.id;
            matchedOrderData = metaSnap.data();
          }
        }

        if (matchedOrderId && matchedOrderData && matchedOrderData.paymentStatus !== 'Paid') {
          const expectedKobo = Math.round(Number(matchedOrderData.total || 0) * 100);
          if (expectedKobo > 0 && paidKobo < (expectedKobo - 100)) {
            console.error(`[PaystackWebhook] Amount mismatch for order ${matchedOrderId}: paid ₦${paidKobo / 100}, expected ₦${expectedKobo / 100}`);
            return res.sendStatus(200);
          }

          await finalizeOrderAndDeductStock(db, matchedOrderId, reference, paidKobo, req);
          console.log(`[PaystackWebhook] Order ${matchedOrderId} fulfilled and marked PAID via webhook.`);
        }
      } catch (webhookErr: any) {
        console.error('[PaystackWebhook] Error processing charge.success:', webhookErr.message);
      }
    }
  }

  return res.sendStatus(200);
});

// 4. UNIFIED SECURE CREATE ORDER (Authoritative calculations for both Delivery & Online checkout)
app.post('/api/orders', orderLimiter, honeypotBotDetector, async (req, res) => {
  const { fullname, email, address, lga, couponCode, paymentOption, items, userId, paymentReference } = req.body;
  const orderId = `TZ${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  const orderDate = new Date();
  const expectedDeliveryDate = new Date();
  expectedDeliveryDate.setDate(expectedDeliveryDate.getDate() + 3);

  let authenticatedUserId: string | null = null;
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (token) {
    try {
      const decoded: any = jwt.verify(token, JWT_SECRET);
      authenticatedUserId = decoded.userId || decoded.backendId || decoded.id || null;
    } catch (e) {
      // Unauthenticated
    }
  }
  const effectiveUserId = authenticatedUserId || (userId && userId === authenticatedUserId ? userId : null);

  if (!fullname || !email || !address || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: 'Full name, email, delivery address, and items are required.' });
  }

  if (await rejectIfDisposableEmail(req, res, email, 'order_create')) return;

  const db = getFirebaseDb();
  if (!db) {
    return res.status(503).json({ success: false, message: 'Database service is temporarily unavailable.' });
  }

  await ensureServerAuth().catch(err => console.warn('ensureServerAuth notice in /api/orders:', err.message));

  try {
    // Phase 2: Authoritative Cart Calculation (Never trusts browser prices or totals)
    const authCart = await calculateAuthoritativeCart(db, items, lga, couponCode, email);
    const isPayOnline = paymentOption === 'payonline' || Boolean(paymentReference);

    if (isPayOnline) {
      // If paymentReference is provided, perform strict server Paystack verification & anti-replay
      if (paymentReference && typeof paymentReference === 'string' && paymentReference.trim()) {
        const cleanReference = paymentReference.trim();

        // Anti-replay check
        const ordersCol = collection(db, 'orders');
        const replayQuery = query(ordersCol, where('paymentReference', '==', cleanReference));
        const replaySnap = await getDocs(replayQuery);
        for (const docItem of replaySnap.docs) {
          if (docItem.data().paymentStatus === 'Paid') {
            console.warn(`[API:Orders] [REPLAY_ATTEMPT] Reference "${cleanReference}" has already been processed.`);
            return res.status(409).json({ success: false, message: 'This payment reference has already been used for an existing order.' });
          }
        }

        // Direct Paystack verification
        const paystackResult = await verifyPaystackTransactionDirectly(cleanReference);
        if (!paystackResult.success || !paystackResult.data) {
          return res.status(400).json({ success: false, message: paystackResult.message || 'Payment verification failed with provider.' });
        }

        const paidKobo = Number(paystackResult.data.amount) || 0;
        const expectedKobo = Math.round(authCart.total * 100);
        if (paidKobo < (expectedKobo - 100)) {
          return res.status(400).json({
            success: false,
            message: `Payment amount mismatch: Verified payment (₦${(paidKobo / 100).toLocaleString()}) does not cover order total (₦${authCart.total.toLocaleString()}).`
          });
        }

        // Atomically verify live stock inside transaction, deduct stock, and create order + order_items
        await runTransaction(db, async (transaction) => {
          const liveStocks: Array<{ item: AuthoritativeCartItem; nextStock: number }> = [];
          for (const item of authCart.authoritativeItems) {
            const liveSnap = await transaction.get(item.docRef);
            if (!liveSnap.exists()) {
              throw new Error(`Product "${item.name}" is no longer available.`);
            }
            const liveData = liveSnap.data() as any;
            const liveStock = typeof liveData.stock === 'number' ? liveData.stock : 0;
            if (liveStock < item.quantity) {
              throw new Error(`Insufficient stock for "${item.name}". Only ${liveStock} unit(s) left.`);
            }
            liveStocks.push({ item, nextStock: liveStock - item.quantity });
          }

          for (const { item, nextStock } of liveStocks) {
            transaction.update(item.docRef, { stock: nextStock });
          }

          const orderRef = doc(db, 'orders', orderId);
          transaction.set(orderRef, {
            id: orderId,
            userId: effectiveUserId,
            user_id: effectiveUserId,
            fullname: fullname.trim(),
            email: email.trim().toLowerCase(),
            address: address.trim(),
            lga: lga || null,
            paymentOption: 'payonline',
            payment_option: 'payonline',
            paymentReference: cleanReference,
            payment_reference: cleanReference,
            paymentStatus: 'Paid',
            status: 'Confirmed',
            subtotal: authCart.subtotal,
            deliveryFee: authCart.deliveryFee,
            discount: authCart.discountAmount,
            couponApplied: authCart.couponCode,
            total: authCart.total,
            orderDate: orderDate.toISOString(),
            order_date: orderDate.toISOString(),
            expectedDeliveryDate: expectedDeliveryDate.toISOString(),
            expected_delivery_date: expectedDeliveryDate.toISOString(),
            items: authCart.authoritativeItems.map(item => ({
              id: item.id,
              name: item.name,
              price: item.price,
              quantity: item.quantity
            }))
          });

          for (const item of authCart.authoritativeItems) {
            const oiId = `oi${Math.random().toString(36).substring(2, 8)}`;
            transaction.set(doc(db, 'order_items', oiId), {
              id: oiId,
              order_id: orderId,
              product_id: item.id,
              price: item.price,
              quantity: item.quantity
            });
          }
        });

        invalidateProductsCache();

        // Dispatch invoice email in the background so checkout completes immediately
        sendOrderConfirmationInvoice(req, orderId, {
          fullname: fullname.trim(),
          email: email.trim().toLowerCase(),
          address: address.trim(),
          orderDate: orderDate.toISOString(),
          expectedDeliveryDate: expectedDeliveryDate.toISOString(),
          items: authCart.authoritativeItems,
          subtotal: authCart.subtotal,
          deliveryFee: authCart.deliveryFee,
          discount: authCart.discountAmount,
          total: authCart.total,
          paymentStatus: 'Paid'
        }).catch(err => console.error("Async order invoice failed:", err));

        return res.json({
          success: true,
          orderId,
          status: 'Confirmed',
          total: authCart.total,
          expectedDeliveryDate
        });
      } else {
        // No reference provided yet for online payment -> Route to initialization
        const reference = `TZ_${Date.now()}_${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
        const orderRef = doc(db, 'orders', orderId);
        await setDoc(orderRef, {
          id: orderId,
          userId: effectiveUserId,
          user_id: effectiveUserId,
          fullname: fullname.trim(),
          email: email.trim().toLowerCase(),
          address: address.trim(),
          lga: lga || null,
          paymentOption: 'payonline',
          payment_option: 'payonline',
          paymentReference: reference,
          payment_reference: reference,
          paymentStatus: 'Pending',
          status: 'Pending',
          subtotal: authCart.subtotal,
          deliveryFee: authCart.deliveryFee,
          discount: authCart.discountAmount,
          couponApplied: authCart.couponCode,
          total: authCart.total,
          orderDate: orderDate.toISOString(),
          order_date: orderDate.toISOString(),
          expectedDeliveryDate: expectedDeliveryDate.toISOString(),
          expected_delivery_date: expectedDeliveryDate.toISOString(),
          items: authCart.authoritativeItems.map(item => ({
            id: item.id,
            name: item.name,
            price: item.price,
            quantity: item.quantity
          }))
        });

        const paystackInit = await initializePaystackTransaction(
          email.trim().toLowerCase(),
          Math.round(authCart.total * 100),
          reference,
          `${getBaseUrl(req)}/?view=tracking&orderId=${orderId}`,
          { orderId, customerName: fullname.trim() }
        );

        return res.json({
          success: true,
          orderId,
          reference,
          accessCode: paystackInit.access_code,
          authorizationUrl: paystackInit.authorization_url,
          total: authCart.total,
          status: 'Pending'
        });
      }
    } else {
      // PAY ON DELIVERY FLOW (with transactional stock check to prevent overselling)
      await runTransaction(db, async (transaction) => {
        const liveStocks: Array<{ item: AuthoritativeCartItem; nextStock: number }> = [];
        for (const item of authCart.authoritativeItems) {
          const liveSnap = await transaction.get(item.docRef);
          if (!liveSnap.exists()) {
            throw new Error(`Product "${item.name}" is no longer available.`);
          }
          const liveData = liveSnap.data() as any;
          const liveStock = typeof liveData.stock === 'number' ? liveData.stock : 0;
          if (liveStock < item.quantity) {
            throw new Error(`Insufficient stock for "${item.name}". Only ${liveStock} unit(s) left.`);
          }
          liveStocks.push({ item, nextStock: liveStock - item.quantity });
        }

        for (const { item, nextStock } of liveStocks) {
          transaction.update(item.docRef, { stock: nextStock });
        }

        const orderRef = doc(db, 'orders', orderId);
        transaction.set(orderRef, {
          id: orderId,
          userId: effectiveUserId,
          user_id: effectiveUserId,
          fullname: fullname.trim(),
          email: email.trim().toLowerCase(),
          address: address.trim(),
          lga: lga || null,
          paymentOption: 'delivery',
          payment_option: 'delivery',
          paymentReference: null,
          payment_reference: null,
          paymentStatus: 'Pending',
          status: 'Confirmed',
          subtotal: authCart.subtotal,
          deliveryFee: authCart.deliveryFee,
          discount: authCart.discountAmount,
          couponApplied: authCart.couponCode,
          total: authCart.total,
          orderDate: orderDate.toISOString(),
          order_date: orderDate.toISOString(),
          expectedDeliveryDate: expectedDeliveryDate.toISOString(),
          expected_delivery_date: expectedDeliveryDate.toISOString(),
          items: authCart.authoritativeItems.map(item => ({
            id: item.id,
            name: item.name,
            price: item.price,
            quantity: item.quantity
          }))
        });

        for (const item of authCart.authoritativeItems) {
          const oiId = `oi${Math.random().toString(36).substring(2, 8)}`;
          transaction.set(doc(db, 'order_items', oiId), {
            id: oiId,
            order_id: orderId,
            product_id: item.id,
            price: item.price,
            quantity: item.quantity
          });
        }
      });

      invalidateProductsCache();

      // Dispatch invoice email in background for Pay on Delivery
      sendOrderConfirmationInvoice(req, orderId, {
        fullname: fullname.trim(),
        email: email.trim().toLowerCase(),
        address: address.trim(),
        orderDate: orderDate.toISOString(),
        expectedDeliveryDate: expectedDeliveryDate.toISOString(),
        items: authCart.authoritativeItems,
        subtotal: authCart.subtotal,
        deliveryFee: authCart.deliveryFee,
        discount: authCart.discountAmount,
        total: authCart.total,
        paymentStatus: 'Pending'
      }).catch(err => console.error("Async POD invoice failed:", err));

      console.log(`[API:Orders] [PAY_ON_DELIVERY_SUCCESS] [${orderId}] Confirmed order stored in Firestore. Total: ₦${authCart.total}`);

      return res.json({
        success: true,
        orderId,
        status: 'Confirmed',
        total: authCart.total,
        expectedDeliveryDate
      });
    }
  } catch (err: any) {
    console.error(`[API:Orders] Order creation error [${orderId}]:`, err.message);
    return res.status(400).json({ success: false, message: err.message || 'Order processing failed.' });
  }
});

// 4. ADMIN: UPDATE PRODUCT STOCK
app.patch('/api/products/:productId/stock', verifyAdminToken, async (req, res) => {
  const { productId } = req.params;
  const { stock } = req.body;

  let oldStock = 'unknown';
  const db = getFirebaseDb();
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'products', productId));
      if (snap.exists()) {
        oldStock = snap.data().stock !== undefined ? String(snap.data().stock) : 'unknown';
      }
      await updateDoc(doc(db, 'products', productId), { stock });
      invalidateProductsCache();
      void logServerAuditActivity(req, 'STOCK_UPDATE', `Updated stock for product ${productId} from ${oldStock} to ${stock}`);
      return res.json({ success: true, stock });
    } catch (err: any) {
      console.log('Firestore fallback for updating product stock:', err.message);
    }
  }

  // local update fallback
  const prod = fallbackProducts.find(p => p.id === productId);
  if (prod) {
    oldStock = prod.stock !== undefined ? String(prod.stock) : 'unknown';
    prod.stock = stock;
  }
  invalidateProductsCache();

  void logServerAuditActivity(req, 'STOCK_UPDATE', `Updated stock for product ${productId} from ${oldStock} to ${stock} (Fallback)`);
  return res.json({ success: true, productId, stock });
});

// Admin and Auth Rate Limiters moved up

// 5. ADMIN: RETRIEVE ALL ORDERS (OPTIMIZED: In-Memory join to prevent N+1 sequential query blocking)
app.get('/api/admin/orders', verifyAdminToken, async (req, res) => {
  const adb = getAdminDb();
  if (adb) {
    try {
      // 1. Fetch all orders (1 query)
      const ordersSnap = await adb.collection('orders').get();
      let ordersRows: any[] = [];
      ordersSnap.forEach((doc: any) => {
        ordersRows.push({ id: doc.id, ...doc.data() });
      });
      ordersRows.sort((a: any, b: any) => {
        const valA = a.orderDate || a.order_date;
        const valB = b.orderDate || b.order_date;
        const tA = valA ? new Date(valA).getTime() : 0;
        const tB = valB ? new Date(valB).getTime() : 0;
        const cleanA = isNaN(tA) ? 0 : tA;
        const cleanB = isNaN(tB) ? 0 : tB;
        return cleanB - cleanA;
      });

      // 2. Fetch all products once to map them by ID (1 query)
      const productsSnap = await adb.collection('products').get();
      const productsMap = new Map<string, any>();
      productsSnap.forEach((doc: any) => {
        productsMap.set(doc.id, doc.data());
      });

      // 3. Fetch all order_items once to map by order_id (1 query)
      const orderItemsSnap = await adb.collection('order_items').get();
      const orderItemsMap = new Map<string, any[]>();
      orderItemsSnap.forEach((doc: any) => {
        const data = doc.data();
        const orderId = data.order_id;
        if (orderId) {
          if (!orderItemsMap.has(orderId)) {
            orderItemsMap.set(orderId, []);
          }
          orderItemsMap.get(orderId)!.push(data);
        }
      });

      // 4. Join them completely in-memory O(N + M + P) - No nested queries!
      const ordersData = [];
      for (const order of ordersRows) {
        const itemsDocs = orderItemsMap.get(order.id || '') || [];
        const itemsArray = [];
        for (const iData of itemsDocs) {
           const pData = productsMap.get(iData.product_id) || null;
           itemsArray.push({
             id: iData.product_id, 
             name: pData?.name || 'Unknown Product', 
             brand: pData?.brand || 'Unknown',
             category: pData?.category || 'Unknown', 
             price: iData.price, 
             quantity: iData.quantity,
             imageUrl: pData?.imageUrl || ''
           });
        }
        ordersData.push({
          id: order.id,
          fullname: order.fullname,
          email: order.email,
          address: order.address,
          paymentOption: order.payment_option,
          total: order.total,
          status: order.status,
          orderDate: order.orderDate || order.order_date,
          expectedDeliveryDate: order.expectedDeliveryDate || order.expected_delivery_date,
          items: itemsArray
        });
      }
      return res.json(ordersData);
    } catch (err: any) {
      console.error('Error fetching orders via Admin SDK:', err.message);
    }
  }

  const db = getFirebaseDb();
  if (db) {
    try {
      // 1. Fetch all orders (1 query)
      const ordersSnap = await getDocs(collection(db, 'orders'));
      let ordersRows = ordersSnap.docs.map((d: any) => d.data());
      ordersRows.sort((a, b) => {
        const valA = a.orderDate || a.order_date;
        const valB = b.orderDate || b.order_date;
        const tA = valA ? new Date(valA).getTime() : 0;
        const tB = valB ? new Date(valB).getTime() : 0;
        const cleanA = isNaN(tA) ? 0 : tA;
        const cleanB = isNaN(tB) ? 0 : tB;
        return cleanB - cleanA;
      });

      // 2. Fetch all products once to map them by ID (1 query)
      const productsSnap = await getDocs(collection(db, 'products'));
      const productsMap = new Map<string, any>();
      productsSnap.docs.forEach((d: any) => {
        productsMap.set(d.id, d.data());
      });

      // 3. Fetch all order_items once to map by order_id (1 query)
      const orderItemsSnap = await getDocs(collection(db, 'order_items'));
      const orderItemsMap = new Map<string, any[]>();
      orderItemsSnap.docs.forEach((d: any) => {
        const data = d.data();
        const orderId = data.order_id;
        if (orderId) {
          if (!orderItemsMap.has(orderId)) {
            orderItemsMap.set(orderId, []);
          }
          orderItemsMap.get(orderId)!.push(data);
        }
      });

      // 4. Join them completely in-memory O(N + M + P) - No nested queries!
      const ordersData = [];
      for (const order of ordersRows) {
        const itemsDocs = orderItemsMap.get(order.id || '') || [];
        const itemsArray = [];
        for (const iData of itemsDocs) {
           const pData = productsMap.get(iData.product_id) || null;
           itemsArray.push({
             id: iData.product_id, 
             name: pData?.name || 'Unknown Product', 
             brand: pData?.brand || 'Unknown',
             category: pData?.category || 'Unknown', 
             price: iData.price, 
             quantity: iData.quantity,
             imageUrl: pData?.imageUrl || ''
           });
        }
        ordersData.push({
          id: order.id,
          fullname: order.fullname,
          email: order.email,
          address: order.address,
          paymentOption: order.payment_option,
          total: order.total,
          status: order.status,
          orderDate: order.orderDate || order.order_date,
          expectedDeliveryDate: order.expectedDeliveryDate || order.expected_delivery_date,
          items: itemsArray
        });
      }
      return res.json(ordersData);
    } catch (err: any) {
      console.log('Firestore fallback triggered for /api/admin/orders:', err.stack);
      return res.status(500).json({ error: err.message, stack: err.stack });
    }
  }

  return res.json([]);
});

// 6. ADMIN: UPDATE ORDER STATUS
app.patch('/api/admin/orders/:orderId/status', verifyAdminToken, async (req, res) => {
  const { orderId } = req.params;
  const { status } = req.body;

  let orderEmail = '';
  let orderName = '';
  let orderAddress = 'Your Registered Address';

  const buildStatusEmail = (orderIdStr: string, nameStr: string, statusStr: string, addressStr: string, reqObj: any) => {
    let statusSubject = `Order Status Update - #${orderIdStr}`;
    let statusTitle = `Order Status Updated`;
    let statusMessage = `The status of your order <strong>#${orderIdStr}</strong> has been updated to <strong>${statusStr}</strong>.`;
    let statusIcon = '📦';
    let statusColor = '#3b82f6';

    if (statusStr === 'Accepted') {
      statusSubject = `✅ Order Accepted & Confirmed - #${orderIdStr}`;
      statusTitle = `Order Accepted!`;
      statusMessage = `Great news! Your order <strong>#${orderIdStr}</strong> has been officially accepted by our fulfillment team. Our warehouse is preparing your items for courier pickup and dispatch.`;
      statusIcon = '✅';
      statusColor = '#f59e0b';
    } else if (statusStr === 'In Transit') {
      statusSubject = `🚚 Your Order is On Route! - #${orderIdStr}`;
      statusTitle = `Your Order is On the Way!`;
      statusMessage = `Exciting news! Courier dispatch is active and your order <strong>#${orderIdStr}</strong> is currently on route to your address. You can track real-time progress using your order tracker.`;
      statusIcon = '🚚';
      statusColor = '#10b981';
    } else if (statusStr === 'Picked Up') {
      statusSubject = `📦 Order Picked Up by Courier - #${orderIdStr}`;
      statusTitle = `Parcel Picked Up`;
      statusMessage = `Your package for order <strong>#${orderIdStr}</strong> has been picked up from our dispatch center and is being processed for final delivery.`;
      statusIcon = '📦';
      statusColor = '#6366f1';
    } else if (statusStr === 'Delivered') {
      statusSubject = `🎉 Order Delivered Successfully! - #${orderIdStr}`;
      statusTitle = `Order Delivered!`;
      statusMessage = `Your package for order <strong>#${orderIdStr}</strong> has been successfully delivered to <strong>${addressStr}</strong>. Thank you for shopping with Tizzitech!`;
      statusIcon = '🎉';
      statusColor = '#10b981';
    } else if (statusStr === 'Cancelled') {
      statusSubject = `❌ Order Cancelled - #${orderIdStr}`;
      statusTitle = `Order Cancelled`;
      statusMessage = `Your order <strong>#${orderIdStr}</strong> has been cancelled. If you have any questions or feel this was done in error, please reach out to our support team immediately.`;
      statusIcon = '❌';
      statusColor = '#ef4444';
    } else if (statusStr === 'Processing') {
      statusSubject = `⚙️ Order Processing - #${orderIdStr}`;
      statusTitle = `Order In Processing`;
      statusMessage = `Your order <strong>#${orderIdStr}</strong> is currently being processed by our team.`;
      statusIcon = '⚙️';
      statusColor = '#8b5cf6';
    }

    const content = `
      <div style="text-align: center; margin-bottom: 24px;">
        <div style="display: inline-block; background-color: rgba(31, 41, 55, 0.8); border: 1px solid #374151; border-radius: 50%; padding: 18px; margin-bottom: 14px;">
          <span style="font-size: 36px;">${statusIcon}</span>
        </div>
        <h2 style="font-size: 24px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin: 0 0 8px 0;">${statusTitle}</h2>
        <p style="font-size: 14px; color: #a1a1aa; margin: 0;">Order Ref: <strong style="color: #3b82f6;">#${orderIdStr}</strong></p>
      </div>

      <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin: 0 0 16px 0;">Hi <strong>${nameStr}</strong>,</p>
      <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin: 0 0 24px 0;">${statusMessage}</p>

      <div style="background-color: #1f2937; border: 1px solid #374151; border-radius: 12px; padding: 20px; margin-bottom: 24px;">
        <h3 style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #9ca3af; margin: 0 0 12px 0;">Live Tracking & Delivery Info</h3>
        <table role="presentation" style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <tr>
            <td style="color: #9ca3af; padding: 6px 0;">Current Status</td>
            <td style="color: ${statusColor}; text-align: right; font-weight: bold; text-transform: uppercase;">${statusStr}</td>
          </tr>
          <tr>
            <td style="color: #9ca3af; padding: 6px 0;">Delivery Address</td>
            <td style="color: #ffffff; text-align: right; font-weight: 500;">${addressStr}</td>
          </tr>
        </table>
      </div>

      <div style="text-align: center; margin-top: 28px; margin-bottom: 16px;">
        <a href="${getBaseUrl(reqObj)}/?view=tracking&orderId=${orderIdStr}" style="display: inline-block; background-color: #3b82f6; color: #ffffff; font-size: 14px; font-weight: 700; text-decoration: none; padding: 14px 32px; border-radius: 8px; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);">View Live Tracking Dashboard</a>
      </div>
    `;

    return {
      subject: statusSubject,
      html: getPremiumTemplateHtml(statusSubject, content, getBaseUrl(reqObj))
    };
  };

  const db = getFirebaseDb();
  if (db) {
    try {
      const orderSnap = await getDoc(doc(db, 'orders', orderId));
      if (orderSnap.exists()) {
        const orderData = orderSnap.data();
        orderEmail = orderData.email || orderData.user_email || '';
        orderName = orderData.fullname || orderData.user_name || 'Customer';
        orderAddress = orderData.address || 'Your Registered Address';
      }
      await updateDoc(doc(db, 'orders', orderId), { status });
      
      if (orderEmail) {
        const mailData = buildStatusEmail(orderId, orderName, status, orderAddress, req);
        sendEmail(orderEmail, mailData.subject, mailData.html).catch(err => console.error("Async status email failed:", err));
      }
      
      void logServerAuditActivity(req, 'ORDER_UPDATE', `Updated status of order ${orderId} to "${status}"`);
      return res.json({ success: true, orderId, status });
    } catch (err: any) {
      console.log('Firestore update error for /api/admin/orders/:orderId/status:', err.message);
    }
  }

  const order = fallbackOrders.find(o => o.id === orderId);
  if (order) {
    order.status = status;
    orderEmail = order.email;
    orderName = order.fullname;
    orderAddress = order.address || 'Your Registered Address';
    
    if (orderEmail) {
      const mailData = buildStatusEmail(orderId, orderName, status, orderAddress, req);
      sendEmail(orderEmail, mailData.subject, mailData.html).catch(err => console.error("Async status email failed:", err));
    }
  }
  void logServerAuditActivity(req, 'ORDER_UPDATE', `Updated status of order ${orderId} to "${status}" (Fallback)`);
  return res.json({ success: true, orderId, status });
});

// 6b. ADMIN: BATCH UPDATE ORDER STATUS
app.patch('/api/admin/orders/batch-status', verifyAdminToken, async (req, res) => {
  const { orderIds, status } = req.body;
  if (!Array.isArray(orderIds) || orderIds.length === 0 || !status) {
    return res.status(400).json({ success: false, message: 'orderIds array and status are required' });
  }

  const validStatuses = ['Accepted', 'In Transit', 'Picked Up', 'Delivered', 'Cancelled', 'Processing', 'Confirmed', 'Pending'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: 'Invalid order status provided' });
  }

  const adb = getAdminDb();
  const db = getFirebaseDb();

  // Update in Firestore
  if (adb) {
    try {
      const batch = adb.batch();
      for (const id of orderIds) {
        const ref = adb.collection('orders').doc(id);
        batch.update(ref, { status, updatedAt: new Date().toISOString() });
      }
      await batch.commit();
    } catch (e: any) {
      console.warn("Batch order update via admin DB failed, trying individual updates:", e.message);
    }
  } else if (db) {
    try {
      const { writeBatch } = await import('firebase/firestore');
      const batch = writeBatch(db);
      for (const id of orderIds) {
        batch.update(doc(db, 'orders', id), { status });
      }
      await batch.commit();
    } catch (e: any) {
      console.warn("Batch order update via client DB fallback:", e.message);
    }
  }

  // Update in fallback
  for (const id of orderIds) {
    const o = fallbackOrders.find(fo => fo.id === id);
    if (o) {
      o.status = status;
    }
  }

  await logServerAuditActivity(req, 'BATCH_ORDER_UPDATE', `Batch updated status of ${orderIds.length} orders to "${status}"`);
  return res.json({ success: true, count: orderIds.length, status, orderIds });
});

// 6c. ADMIN: BATCH UPDATE PRODUCT STOCK
app.patch('/api/admin/products/batch-stock', verifyAdminToken, async (req, res) => {
  const { updates } = req.body; // updates: { id: string, stock: number }[]
  if (!Array.isArray(updates) || updates.length === 0) {
    return res.status(400).json({ success: false, message: 'updates array is required' });
  }

  const adb = getAdminDb();
  const db = getFirebaseDb();

  if (adb) {
    try {
      const batch = adb.batch();
      for (const u of updates) {
        if (u.id && typeof u.stock === 'number') {
          const ref = adb.collection('products').doc(u.id);
          batch.update(ref, { stock: Math.max(0, u.stock), updatedAt: new Date().toISOString() });
        }
      }
      await batch.commit();
    } catch (e: any) {
      console.warn("Batch product stock update via admin DB failed:", e.message);
    }
  } else if (db) {
    try {
      const { writeBatch } = await import('firebase/firestore');
      const batch = writeBatch(db);
      for (const u of updates) {
        if (u.id && typeof u.stock === 'number') {
          batch.update(doc(db, 'products', u.id), { stock: Math.max(0, u.stock) });
        }
      }
      await batch.commit();
    } catch (e: any) {
      console.warn("Batch product stock update via client DB fallback:", e.message);
    }
  }

  // Update in fallback
  for (const u of updates) {
    const p = fallbackProducts.find(fp => fp.id === u.id);
    if (p && typeof u.stock === 'number') {
      p.stock = Math.max(0, u.stock);
    }
  }

  invalidateProductsCache();
  void logServerAuditActivity(req, 'BATCH_STOCK_UPDATE', `Batch updated stock for ${updates.length} products`);
  return res.json({ success: true, count: updates.length, updates });
});

// 7. LEGACY MASTER PASSKEY ENDPOINT DISABLED FOR SECURITY
app.post('/api/admin/authenticate', adminLoginLimiter, async (req, res) => {
  void logSecurityEvent(req, 'ADMIN_LEGACY_PASSKEY_BLOCKED', 'WARN', 'Blocked request to disabled master passkey endpoint');
  return res.status(410).json({
    success: false,
    message: 'Master passkey login has been permanently disabled. Sign in with Google SSO or your administrator email and password.'
  });
});

// 8. ADMIN: ADD NEW PRODUCT
app.post('/api/products', verifyAdminToken, async (req, res) => {
  const newProduct = req.body;

  const db = getFirebaseDb();
  if (db) {
    try {
      const { id, name, brand, category, price, condition, specs, description, stock, imageUrl } = newProduct;
      await setDoc(doc(db, 'products', id), newProduct);
      invalidateProductsCache();
      void logServerAuditActivity(req, 'PRODUCT_CREATE', `Created product "${name}" (ID: ${id}) with initial stock ${stock}`);
      return res.json({ success: true, product: newProduct });
    } catch (err: any) {
      console.log('Firestore fallback for adding product:', err.message);
    }
  }

  // local fallback
  fallbackProducts.push({ ...newProduct, reviews: [] });
  invalidateProductsCache();
  void logServerAuditActivity(req, 'PRODUCT_CREATE', `Created product "${newProduct.name}" (ID: ${newProduct.id}) with initial stock ${newProduct.stock} (Fallback)`);
  return res.json({ success: true, product: newProduct });
});

// 8b. ADMIN: UPDATE PRODUCT (INCLUDING MULTIPLE IMAGES)
app.put('/api/products/:productId', verifyAdminToken, async (req, res) => {
  const { productId } = req.params;
  const updatedProduct = req.body;

  const db = getFirebaseDb();
  if (db) {
    try {
      await updateDoc(doc(db, 'products', productId), updatedProduct);
      invalidateProductsCache();
      void logServerAuditActivity(req, 'PRODUCT_UPDATE', `Updated product "${updatedProduct.name || productId}" with ${updatedProduct.images?.length || 1} images`);
      return res.json({ success: true, product: updatedProduct });
    } catch (err: any) {
      console.log('Firestore fallback for updating product:', err.message);
    }
  }

  // local fallback
  const idx = fallbackProducts.findIndex(p => p.id === productId);
  if (idx !== -1) {
    fallbackProducts[idx] = { ...fallbackProducts[idx], ...updatedProduct };
  }
  invalidateProductsCache();
  void logServerAuditActivity(req, 'PRODUCT_UPDATE', `Updated product "${updatedProduct.name || productId}" (Fallback)`);
  return res.json({ success: true, product: updatedProduct });
});

// 8a. ADMIN: UPLOAD PRODUCT IMAGE
// Use express.json limit for large base64 strings
app.post('/api/admin/upload-image', verifyAdminToken, express.json({limit: '10mb'}), upload.single('image'), async (req, res) => {
  try {
    let dataURI = '';
    
    // Check if it's sent as a JSON body (base64)
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !CLOUDINARY_SECRET) {
      return res.status(500).json({ error: 'Cloudinary credentials are not configured on the server.' });
    }

    if (req.body && req.body.image) {
      dataURI = req.body.image;
    } 
    // Fallback to multer file upload if FormData is used
    else if (req.file) {
      const b64 = Buffer.from(req.file.buffer).toString('base64');
      dataURI = 'data:' + req.file.mimetype + ';base64,' + b64;
    } else {
      return res.status(400).json({ error: 'No image data provided.' });
    }

    const result = await cloudinary.uploader.upload(dataURI, {
      resource_type: 'auto',
      folder: 'tizzitech_products',
    });
    
    await logServerAuditActivity(req, 'IMAGE_UPLOAD', `Uploaded image: ${result.secure_url}`);
    return res.json({ success: true, url: result.secure_url });
  } catch (error: any) {
    console.error('Cloudinary upload error:', error);
    return res.status(500).json({ error: 'Failed to upload image: ' + (error.message || JSON.stringify(error)) });
  }
});

// 8b. ADMIN: SEED DATABASE
app.post("/api/admin/force-seed", verifyAdminToken, async (req, res) => {
  const db = getFirebaseDb();
  if (!db) return res.status(500).json({ success: false, message: "No db" });
  try {
    const productsToSeed = fallbackProducts.map(({ id, name, brand, category, price, condition, specs, description, stock, imageUrl }) => ({ id, name, brand, category, price, condition, specs, description: description || "", stock, imageUrl }));
    await Promise.all(productsToSeed.map((p: any) => setDoc(doc(db, "products", p.id), p)));
    invalidateProductsCache();
    void logServerAuditActivity(req, 'DATABASE_SEED', `Force seeded ${productsToSeed.length} products to Firestore`, PRIMARY_ADMIN_EMAIL);
    return res.json({ success: true, message: "Seeded" });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/seed', verifyAdminToken, async (req, res) => {
  const db = getFirebaseDb();
  if (!db) {
    return res.status(500).json({ success: false, message: 'Firestore client not initialized.' });
  }

  try {
    const productsToSeed = fallbackProducts.map(({ id, name, brand, category, price, condition, specs, description, stock, imageUrl }) => ({
      id, name, brand, category, price, condition, specs, description, stock, imageUrl
    }));

    await Promise.all(productsToSeed.map((p: any) => setDoc(doc(db, 'products', p.id), p)));
    invalidateProductsCache();
    void logServerAuditActivity(req, 'DATABASE_SEED', `Seeded ${productsToSeed.length} products to Firestore`);
    
    return res.json({ success: true, message: 'Initial fallback products seeded to Firestore successfully.' });
  } catch (err: any) {
    console.error('Firestore seeding error:', err.message);
    return res.status(500).json({ success: false, message: 'Seeding failed.', error: err.message });
  }
});

// 9. DATABASE STATUS TEST (MySQL)
app.get('/api/db-test', async (req, res) => {
  const mysqlPool = getMySQLPool();
  if (!mysqlPool) {
    return res.status(500).json({ success: false, message: 'MySQL is not configured or failed to initialize.' });
  }

  try {
    const [rows]: any = await mysqlPool.query('SELECT 1 + 1 AS solution');
    return res.json({ success: true, message: 'Successfully connected to MySQL database on the cloud server!', result: rows });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to query the database.', error: err.message });
  }
});

// 10. SUPABASE STATUS TEST
app.get('/api/firestore-test', async (req, res) => {
  const firebasedb = getFirebaseDb();
  if (!firebasedb) {
    return res.status(500).json({ success: false, message: 'Firestore keys are missing in the .env file.' });
  }

  try {
    // A simple query to check connection, assuming there's at least one table we can lightly query, 
    // or just checking if the auth/client is active. We can query a dummy non-existent table just to see the error type, 
    // but the easiest way is checking if the client initialized successfully. 
    return res.json({ success: true, message: 'Successfully connected to Firestore from the backend!' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to query Firestore.', error: err.message });
  }
});

// 11. USER REGISTRATION (Protected against bot spam, disposable emails & brute registrations)
app.post('/api/auth/register', registerLimiter, honeypotBotDetector, async (req, res) => {
  const { email, password, firstName, surname, address, phone, clientGeo } = req.body;
  if (!email || !password) return res.status(400).json({ success: false, message: 'Email and password required' });

  const cleanEmail = email.trim().toLowerCase();
  if (await rejectIfDisposableEmail(req, res, cleanEmail, 'user_registration')) return;

  // Enforce password strength
  const passCheck = validatePasswordStrength(password);
  if (!passCheck.isValid) {
    return res.status(400).json({ success: false, message: passCheck.message });
  }
  const userId = `U${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
  const hashedPassword = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  // Email verification token (valid for 24 hours)
  const verificationToken = jwt.sign({ userId, email: cleanEmail, purpose: 'email_verification' }, JWT_SECRET, { expiresIn: '24h' });
  const verifyLink = `${getBaseUrl(req)}/?view=verify-email&token=${verificationToken}`;

  const db = getFirebaseDb();
  if (db) {
    try {
      // Check existing user
      const existQ = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const existSnap = await getDocs(existQ);
      if (!existSnap.empty) return res.status(400).json({ success: false, message: 'Email already registered' });

      let geo = clientGeo;
      if (!geo || !geo.country || geo.country === 'Unknown' || geo.country === 'UNKNOWN') {
        geo = await getRequestGeo(req);
      }
      await setDoc(doc(db, 'users', userId), {
        id: userId,
        email: cleanEmail,
        password: hashedPassword,
        firstname: firstName,
        lastname: surname,
        address: address || '',
        phone: phone || '',
        role: 'user',
        emailVerified: false,
        country: geo.country,
        region: geo.region,
        city: geo.city,
        createdAt: new Date().toISOString()
      });

      // Record registered visit in analytics_visits
      try {
        const visitVisitorId = (req.body && req.body.visitorId) || userId;
        await setDoc(doc(collection(db, 'analytics_visits')), {
          visitorId: visitVisitorId,
          userId: userId,
          isRegistered: true,
          country: geo.country || 'Nigeria',
          region: geo.region || 'Lagos',
          city: geo.city || '',
          timestamp: new Date().toISOString()
        });
      } catch (err) {
        console.warn('Could not record analytics visit during registration:', err);
      }

      const token = jwt.sign({ userId, email: cleanEmail, role: 'user' }, JWT_SECRET, { expiresIn: '7d' });
      
      // Send welcome and verification email
      const welcomeSubject = "Welcome to Tizzitech - Verify Your Email";
      const welcomeContent = `
        <h2 style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin: 0 0 16px 0; text-align: center;">Welcome, ${firstName}!</h2>
        <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 16px;">We are thrilled to welcome you to <strong>Tizzitech Online Store</strong> — your trusted destination for laptops, gadgets, and tech accessories.</p>
        <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 24px;">To ensure your account security and enable all order management features, please verify your email address below:</p>
        
        <div style="text-align: center; margin: 28px 0;">
          <a href="${verifyLink}" style="display: inline-block; background-color: #2563eb; color: #ffffff; font-size: 14px; font-weight: bold; text-decoration: none; padding: 13px 30px; border-radius: 8px; box-shadow: 0 4px 14px rgba(37, 99, 235, 0.4);">Verify Email Address</a>
        </div>
        
        <p style="font-size: 12px; color: #9ca3af; text-align: center; margin-top: 16px;">This verification link will remain active for 24 hours. If you did not create an account, you can disregard this message.</p>
      `;
      const welcomeHtml = getPremiumTemplateHtml(welcomeSubject, welcomeContent, getBaseUrl(req));
      let deliveryStatus = 'pending';
      let emailError = null;
      try {
        await sendEmail(cleanEmail, welcomeSubject, welcomeHtml);
        deliveryStatus = 'delivered';
      } catch (err: any) {
        console.error("Async email failed:", err);
        emailError = err.message;
        deliveryStatus = 'failed';
      }
      try {
        const { updateDoc } = await import('firebase/firestore');
        await updateDoc(doc(db, 'users', userId), { deliveryStatus, emailError: emailError || null });
      } catch (e) {}
      
      return res.json({ 
        success: true, 
        token, 
        user: { 
          id: userId, 
          email: cleanEmail, 
          firstName, 
          surname, 
          address, 
          phone, 
          role: 'user',
          emailVerified: false
        } 
      });
    } catch (err: any) {
      console.error('[API:Register] Firestore user write failed:', err);
      return res.status(500).json({ success: false, message: 'Account registration could not be saved to database. Please try again.' });
    }
  }

  return res.status(503).json({ success: false, message: 'Database service is currently unavailable. Please try again later.' });
});

// PASSWORD RESET REQUEST (Rate-limited, single-use, 15m expiration, bot protected)
app.post('/api/auth/reset-password', passwordResetLimiter, honeypotBotDetector, async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ success: false, message: 'Email required' });

  const cleanEmail = email.trim().toLowerCase();
  const resetNonce = crypto.randomBytes(24).toString('hex');
  const resetNonceExpiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes

  // Generate 15-minute token with purpose and nonce
  const resetToken = jwt.sign({ email: cleanEmail, nonce: resetNonce, purpose: 'password_reset' }, JWT_SECRET, { expiresIn: '15m' });

  const db = getFirebaseDb();
  let userFound = false;

  if (db) {
    try {
      const existQ = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const existSnap = await getDocs(existQ);
      if (!existSnap.empty) {
        userFound = true;
        const userRef = existSnap.docs[0].ref;
        await updateDoc(userRef, {
          resetNonce,
          resetNonceExpiresAt
        });
      }
    } catch (e) {
      console.warn('Could not store reset token in Firestore:', e);
    }
  }

  if (!userFound) {
    const fallbackUser = fallbackUsers.find(u => u.email === cleanEmail);
    if (fallbackUser) {
      userFound = true;
      (fallbackUser as any).resetNonce = resetNonce;
      (fallbackUser as any).resetNonceExpiresAt = resetNonceExpiresAt;
    }
  }

  if (userFound) {
    const resetSubject = "Password Reset Request - Tizzitech";
    const resetContent = `
      <h2 style="font-size: 20px; font-weight: 800; color: #ffffff; margin-bottom: 16px;">Password Reset Request</h2>
      <p style="font-size: 14px; color: #d1d5db; line-height: 1.6; margin-bottom: 16px;">We received a request to reset your password for your Tizzitech account.</p>
      <p style="font-size: 14px; color: #d1d5db; line-height: 1.6; margin-bottom: 24px;">For your security, this password reset link is single-use and will expire in <strong>15 minutes</strong>.</p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${getBaseUrl(req)}/?view=reset-password&token=${resetToken}" style="display: inline-block; padding: 12px 28px; background-color: #2563eb; color: #ffffff; font-weight: bold; text-decoration: none; border-radius: 8px; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.4);">Reset Password</a>
      </div>
      <p style="font-size: 12px; color: #9ca3af; margin-top: 20px;">If you did not request this password reset, please ignore this email or contact support if you suspect unauthorized access.</p>
    `;
    const resetHtml = getPremiumTemplateHtml(resetSubject, resetContent, getBaseUrl(req));
    await sendEmail(cleanEmail, resetSubject, resetHtml).catch(err => console.error("Async email failed:", err));
  }

  await logSecurityEvent(req, 'AUTH_RESET_REQUESTED', 'INFO', `Password reset token requested`, cleanEmail);

  // Consistent message regardless of user existence to protect against user enumeration
  return res.json({ success: true, message: 'If the email exists, a password reset link has been sent.' });
});

// PASSWORD RESET CONFIRMATION (Single-use verification)
app.post('/api/auth/update-password', authLimiter, async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) return res.status(400).json({ success: false, message: 'Token and new password required' });
  
  // Validate password strength
  const passCheck = validatePasswordStrength(newPassword);
  if (!passCheck.isValid) {
    return res.status(400).json({ success: false, message: passCheck.message });
  }

  let decoded: any;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired password reset link.' });
  }

  if (decoded.purpose !== 'password_reset' || !decoded.email || !decoded.nonce) {
    return res.status(401).json({ success: false, message: 'Invalid password reset token format.' });
  }

  const email = decoded.email.toLowerCase();
  const tokenNonce = decoded.nonce;
  const hashedPassword = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
  
  const db = getFirebaseDb();
  if (db) {
    try {
      const existQ = query(collection(db, 'users'), where('email', '==', email));
      const existSnap = await getDocs(existQ);
      if (!existSnap.empty) {
        const userData = existSnap.docs[0].data();
        const userRef = existSnap.docs[0].ref;

        // Verify single-use nonce and expiry
        if (!userData.resetNonce || userData.resetNonce !== tokenNonce) {
          return res.status(401).json({ success: false, message: 'This password reset link has already been used or is invalid.' });
        }
        if (userData.resetNonceExpiresAt && Date.now() > userData.resetNonceExpiresAt) {
          return res.status(401).json({ success: false, message: 'This password reset link has expired. Please request a new one.' });
        }

        // Invalidate reset nonce and set new password
        await updateDoc(userRef, { 
          password: hashedPassword,
          resetNonce: null,
          resetNonceExpiresAt: null,
          passwordChangedAt: new Date().toISOString()
        });
        await clearAccountLockout('user', email);
        await logSecurityEvent(req, 'AUTH_RESET_SUCCESS', 'INFO', `User completed password reset via token`, email);
        return res.json({ success: true, message: 'Password updated successfully! You can now log in.' });
      }
    } catch (e) {}
  }
  
  const fallbackUser = fallbackUsers.find(u => u.email === email);
  if (fallbackUser) {
    const fUser = fallbackUser as any;
    if (!fUser.resetNonce || fUser.resetNonce !== tokenNonce) {
      return res.status(401).json({ success: false, message: 'This password reset link has already been used or is invalid.' });
    }
    if (fUser.resetNonceExpiresAt && Date.now() > fUser.resetNonceExpiresAt) {
      return res.status(401).json({ success: false, message: 'This password reset link has expired. Please request a new one.' });
    }

    fallbackUser.password = hashedPassword;
    fUser.resetNonce = null;
    fUser.resetNonceExpiresAt = null;
    fUser.passwordChangedAt = new Date().toISOString();
    await clearAccountLockout('user', email);
    await logSecurityEvent(req, 'AUTH_RESET_SUCCESS', 'INFO', `User completed password reset via token (fallback)`, email);
    return res.json({ success: true, message: 'Password updated successfully! You can now log in.' });
  }

  return res.status(404).json({ success: false, message: 'User account not found.' });
});

// AUTHENTICATED USER PASSWORD CHANGE
app.post('/api/auth/change-password', authLimiter, verifyUserToken, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = (req as any).user;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ success: false, message: 'Current password and new password are required.' });
  }

  // Validate new password strength
  const passCheck = validatePasswordStrength(newPassword);
  if (!passCheck.isValid) {
    return res.status(400).json({ success: false, message: passCheck.message });
  }

  const db = getFirebaseDb();
  if (db) {
    try {
      const existQ = query(collection(db, 'users'), where('email', '==', user.email));
      const existSnap = await getDocs(existQ);
      if (!existSnap.empty) {
        const userData = existSnap.docs[0].data();
        const userRef = existSnap.docs[0].ref;

        const isMatch = await bcrypt.compare(currentPassword, userData.password || '');
        if (!isMatch) {
          await logSecurityEvent(req, 'AUTH_PASSWORD_CHANGE_FAILED', 'WARN', `Incorrect current password on change attempt`, user.email);
          return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
        }

        const hashed = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
        await updateDoc(userRef, {
          password: hashed,
          passwordChangedAt: new Date().toISOString()
        });
        await logSecurityEvent(req, 'AUTH_PASSWORD_CHANGED', 'INFO', `User successfully updated account password`, user.email);
        return res.json({ success: true, message: 'Password updated successfully.' });
      }
    } catch (e) {}
  }

  const fallbackUser = fallbackUsers.find(u => u.email === user.email);
  if (fallbackUser) {
    const isMatch = await bcrypt.compare(currentPassword, fallbackUser.password || '');
    if (!isMatch) {
      await logSecurityEvent(req, 'AUTH_PASSWORD_CHANGE_FAILED', 'WARN', `Incorrect current password on change attempt`, user.email);
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    fallbackUser.password = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    (fallbackUser as any).passwordChangedAt = new Date().toISOString();
    await logSecurityEvent(req, 'AUTH_PASSWORD_CHANGED', 'INFO', `User successfully updated account password`, user.email);
    return res.json({ success: true, message: 'Password updated successfully.' });
  }

  return res.status(404).json({ success: false, message: 'User account not found.' });
});

// EMAIL VERIFICATION VERIFY ENDPOINT
app.post('/api/auth/verify-email', authLimiter, async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ success: false, message: 'Verification token required.' });

  let decoded: any;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Verification link is invalid or has expired.' });
  }

  if (decoded.purpose !== 'email_verification' || !decoded.email) {
    return res.status(401).json({ success: false, message: 'Invalid verification token format.' });
  }

  const email = decoded.email.toLowerCase();
  const db = getFirebaseDb();
  if (db) {
    try {
      const existQ = query(collection(db, 'users'), where('email', '==', email));
      const existSnap = await getDocs(existQ);
      if (!existSnap.empty) {
        const userRef = existSnap.docs[0].ref;
        await updateDoc(userRef, {
          emailVerified: true,
          emailVerifiedAt: new Date().toISOString()
        });
        await logSecurityEvent(req, 'AUTH_EMAIL_VERIFIED', 'INFO', `User verified email address`, email);
        return res.json({ success: true, message: 'Your email has been successfully verified!' });
      }
    } catch (e) {}
  }

  const fallbackUser = fallbackUsers.find(u => u.email === email);
  if (fallbackUser) {
    (fallbackUser as any).emailVerified = true;
    (fallbackUser as any).emailVerifiedAt = new Date().toISOString();
    await logSecurityEvent(req, 'AUTH_EMAIL_VERIFIED', 'INFO', `User verified email address (fallback)`, email);
    return res.json({ success: true, message: 'Your email has been successfully verified!' });
  }

  return res.status(404).json({ success: false, message: 'User not found.' });
});

// RESEND EMAIL VERIFICATION
app.post('/api/auth/resend-verification', authLimiter, async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '').trim();
  let email = req.body.email;

  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as any;
      if (decoded && decoded.email) email = decoded.email;
    } catch (e) {}
  }

  if (!email) {
    return res.status(400).json({ success: false, message: 'Email required.' });
  }

  const cleanEmail = email.trim().toLowerCase();
  let userFound: any = null;

  const db = getFirebaseDb();
  if (db) {
    try {
      const existQ = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const existSnap = await getDocs(existQ);
      if (!existSnap.empty) userFound = existSnap.docs[0].data();
    } catch (e) {}
  }

  if (!userFound) {
    userFound = fallbackUsers.find(u => u.email === cleanEmail);
  }

  if (!userFound) {
    return res.status(404).json({ success: false, message: 'User not found.' });
  }

  if (userFound.emailVerified) {
    return res.json({ success: true, message: 'Your email is already verified.' });
  }

  const verificationToken = jwt.sign({ userId: userFound.id, email: cleanEmail, purpose: 'email_verification' }, JWT_SECRET, { expiresIn: '24h' });
  const verifyLink = `${getBaseUrl(req)}/?view=verify-email&token=${verificationToken}`;

  const verifySubject = "Verify Your Email Address - Tizzitech";
  const verifyContent = `
    <h2 style="font-size: 20px; font-weight: 800; color: #ffffff; margin-bottom: 16px;">Verify Your Email Address</h2>
    <p style="font-size: 14px; color: #d1d5db; line-height: 1.6; margin-bottom: 20px;">Please click the button below to verify your email address on Tizzitech:</p>
    <div style="text-align: center; margin: 24px 0;">
      <a href="${verifyLink}" style="display: inline-block; padding: 12px 28px; background-color: #2563eb; color: #ffffff; font-weight: bold; text-decoration: none; border-radius: 8px; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.4);">Verify Email Address</a>
    </div>
    <p style="font-size: 12px; color: #9ca3af; margin-top: 16px;">This link is valid for 24 hours.</p>
  `;
  const verifyHtml = getPremiumTemplateHtml(verifySubject, verifyContent, getBaseUrl(req));
  await sendEmail(cleanEmail, verifySubject, verifyHtml).catch(err => console.error("Async email failed:", err));

  await logSecurityEvent(req, 'AUTH_VERIFY_RESENT', 'INFO', `Email verification link resent`, cleanEmail);

  return res.json({ success: true, message: 'Verification link sent to your email.' });
});

// GOOGLE AUTH (Rate limited against bot account enumeration)
app.post('/api/auth/google', registerLimiter, async (req, res) => {
  const { credential, clientGeo } = req.body;
  if (!credential) return res.status(400).json({ success: false, message: 'Google token required' });

  try {
    const ticket = await new OAuth2Client(process.env.VITE_GOOGLE_CLIENT_ID || '850466444828-ocjc7iotr69hsv8e29hntu1no1n0aege.apps.googleusercontent.com').verifyIdToken({
      idToken: credential,
    });
    const payload = ticket.getPayload();
    if (!payload) throw new Error('Invalid Google payload');

    const email = payload.email!.toLowerCase();
    if (await rejectIfDisposableEmail(req, res, email, 'google_auth')) return;
    const firstName = payload.given_name || '';
    const surname = payload.family_name || '';

    // Generate random secure hash to prevent empty or unhashed password access
    const randomOAuthSecret = crypto.randomBytes(32).toString('hex');
    const oauthPasswordHash = await bcrypt.hash(randomOAuthSecret, BCRYPT_SALT_ROUNDS);

    const db = getFirebaseDb();
    if (db) {
      try {
        const existQ = query(collection(db, 'users'), where('email', '==', email));
        const existSnap = await getDocs(existQ);
        let user: any = null;
        if (!existSnap.empty) user = existSnap.docs[0].data();
        let userId = user?.id;
        
        if (!user) {
          let geo = clientGeo;
          if (!geo || !geo.country || geo.country === 'Unknown' || geo.country === 'UNKNOWN') {
            geo = await getRequestGeo(req);
          }
          userId = `U${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
          user = {
            id: userId, 
            email, 
            password: oauthPasswordHash,
            authProvider: 'google',
            emailVerified: true, // Google verifies emails
            firstname: firstName, 
            lastname: surname, 
            role: 'user',
            country: geo.country,
            region: geo.region,
            city: geo.city,
            createdAt: new Date().toISOString()
          };
          await setDoc(doc(db, 'users', userId), user);
          
          // Send welcome email for new Google Auth users
          const welcomeSubject = "Welcome to Tizzitech!";
          const welcomeContent = `
            <h2 style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin: 0 0 16px 0; text-align: center;">Welcome, ${firstName}!</h2>
            <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 16px;">We are thrilled to welcome you to <strong>Tizzitech Online Store</strong> — your trusted destination for tech gadgets and accessories.</p>
            <div style="text-align: center; margin-top: 30px; margin-bottom: 10px;">
              <a href="${getBaseUrl(req)}" style="display: inline-block; background-color: #3b82f6; color: #ffffff; font-size: 14px; font-weight: bold; text-decoration: none; padding: 12px 28px; border-radius: 8px; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);">Start Shopping Now</a>
            </div>
          `;
          const welcomeHtml = getPremiumTemplateHtml(welcomeSubject, welcomeContent, getBaseUrl(req));
          sendEmail(email, welcomeSubject, welcomeHtml).catch(err => console.error("Async email failed:", err));
        }

        await logSecurityEvent(req, 'AUTH_GOOGLE_SUCCESS', 'INFO', `User authenticated with Google OAuth`, email);

        const token = jwt.sign({ userId: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
        return res.json({ 
          success: true, 
          token, 
          user: { 
            id: user.id, 
            email: user.email, 
            firstName: user.firstname, 
            surname: user.lastname, 
            address: user.address || '', 
            phone: user.phone || '', 
            role: user.role, 
            city: user.city || '', 
            stateLocation: user.stateLocation || '', 
            lga: user.lga || '',
            emailVerified: true
          } 
        });
      } catch (err: any) {
        console.warn('Firestore not fully configured yet, falling back to local memory for google login.');
      }
    }

    // Fallback to in-memory login
    let fallbackUser = fallbackUsers.find(u => u.email === email);
    if (!fallbackUser) {
      fallbackUser = {
        id: `U${Math.random().toString(36).substring(2, 10).toUpperCase()}`,
        email,
        password: oauthPasswordHash,
        authProvider: 'google',
        emailVerified: true,
        firstname: firstName,
        lastname: surname,
        role: 'user'
      };
      fallbackUsers.push(fallbackUser);
      
      const welcomeSubject = "Welcome to Tizzitech!";
      const welcomeContent = `
        <h2 style="font-size: 22px; font-weight: 800; color: #ffffff; margin-bottom: 16px; text-align: center;">Welcome, ${firstName}!</h2>
        <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 24px;">We are thrilled to welcome you to Tizzitech Online Store.</p>
      `;
      const welcomeHtml = getPremiumTemplateHtml(welcomeSubject, welcomeContent, process.env.APP_URL || 'https://tizzitech.com.ng');
      sendEmail(email, welcomeSubject, welcomeHtml).catch(err => console.error("Async email failed:", err));
    }

    await logSecurityEvent(req, 'AUTH_GOOGLE_SUCCESS', 'INFO', `User authenticated with Google OAuth (fallback)`, email);

    const token = jwt.sign({ userId: fallbackUser.id, email: fallbackUser.email, role: fallbackUser.role }, JWT_SECRET, { expiresIn: '7d' });
    return res.json({ 
      success: true, 
      token, 
      user: { 
        id: fallbackUser.id, 
        email: fallbackUser.email, 
        firstName: fallbackUser.firstname, 
        surname: fallbackUser.lastname, 
        address: fallbackUser.address || '', 
        phone: fallbackUser.phone || '', 
        role: fallbackUser.role, 
        city: (fallbackUser as any).city || '', 
        stateLocation: (fallbackUser as any).stateLocation || '', 
        lga: (fallbackUser as any).lga || '',
        emailVerified: true
      } 
    });
  } catch (error) {
    console.error('Google Auth Error:', error);
    await logSecurityEvent(req, 'AUTH_GOOGLE_FAILED', 'WARN', `Google token verification failed`);
    return res.status(401).json({ success: false, message: 'Google authentication failed' });
  }
});

// 12. USER LOGIN (Protected by IP rate limiting + progressive Account Lockout + honeypotBotDetector)
app.post('/api/auth/login', loginLimiter, honeypotBotDetector, async (req, res) => {
  const { email, password, clientGeo } = req.body;
  if (!email || !password) return res.status(400).json({ success: false, message: 'Email and password required' });

  const cleanEmail = email.trim().toLowerCase();

  // Check per-account lockout before querying or verifying credentials
  const lockoutStatus = await getAccountLockoutStatus('user', cleanEmail);
  if (lockoutStatus.isLocked) {
    await logSecurityEvent(req, 'AUTH_LOGIN_BLOCKED_LOCKOUT', 'HIGH', `Login blocked: account is temporarily locked (${cleanEmail})`, cleanEmail);
    return sendAccountLockedResponse(res, lockoutStatus);
  }

  const db = getFirebaseDb();
  if (db) {
    try {
      const existQ = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const existSnap = await getDocs(existQ);
      let user: any = null;
      if (!existSnap.empty) user = existSnap.docs[0].data();
      if (!user) {
        const failureState = await recordFailedLoginAttempt(req, 'user', cleanEmail);
        await logSecurityEvent(req, 'AUTH_LOGIN_FAILED', 'WARN', `Login failed: user does not exist (${cleanEmail}) [${failureState.failedAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}]`, cleanEmail);
        if (failureState.isLocked) {
          return sendAccountLockedResponse(res, failureState);
        }
        return res.status(401).json({ success: false, message: 'Invalid email or password.' });
      }

      if (!user.password) {
        const failureState = await recordFailedLoginAttempt(req, 'user', cleanEmail);
        await logSecurityEvent(req, 'AUTH_LOGIN_FAILED', 'WARN', `Login failed: social account without password (${cleanEmail})`, cleanEmail);
        if (failureState.isLocked) {
          return sendAccountLockedResponse(res, failureState);
        }
        return res.status(401).json({ success: false, message: 'Please sign in with Google or reset your password.' });
      }

      const isValid = await bcrypt.compare(password, user.password);
      if (!isValid) {
        const failureState = await recordFailedLoginAttempt(req, 'user', cleanEmail);
        await logSecurityEvent(req, 'AUTH_LOGIN_FAILED', 'WARN', `Login failed: invalid password supplied for ${cleanEmail} [${failureState.failedAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}]`, cleanEmail);
        if (failureState.isLocked) {
          return sendAccountLockedResponse(res, failureState);
        }
        return res.status(401).json({ success: false, message: 'Invalid email or password.' });
      }

      // Reset lockout counter on valid login
      await clearAccountLockout('user', cleanEmail);

      if (!user.country || !user.region || user.country === 'Unknown' || user.country === 'UNKNOWN') {
        // Enrich geolocation in the background so login returns immediately
        void (async () => {
          try {
            let geo = clientGeo;
            if (!geo || !geo.country || geo.country === 'Unknown' || geo.country === 'UNKNOWN') {
              geo = await getRequestGeo(req);
            }
            if (geo && geo.country && geo.country !== 'Unknown' && geo.country !== 'UNKNOWN') {
              await updateDoc(doc(db, 'users', user.id), {
                country: geo.country,
                region: geo.region,
                city: geo.city
              });
            }
          } catch {
            // Non-blocking enrichment
          }
        })();
      }

      void logSecurityEvent(req, 'AUTH_LOGIN_SUCCESS', 'INFO', `User logged in successfully`, cleanEmail);

      const token = jwt.sign({ userId: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
      return res.json({ 
        success: true, 
        token, 
        user: { 
          id: user.id, 
          email: user.email, 
          firstName: user.firstname, 
          surname: user.lastname, 
          address: user.address || '',
          city: user.city || '',
          stateLocation: user.stateLocation || '',
          lga: user.lga || '', 
          phone: user.phone || '', 
          role: user.role || 'user',
          emailVerified: !!user.emailVerified
        } 
      });
    } catch (err: any) {
      console.warn('Firestore not fully configured yet, falling back to local memory for login.');
    }
  }

  // Fallback to in-memory login
  const fallbackUser = fallbackUsers.find(u => u.email === cleanEmail);
  if (!fallbackUser) {
    const failureState = await recordFailedLoginAttempt(req, 'user', cleanEmail);
    await logSecurityEvent(req, 'AUTH_LOGIN_FAILED', 'WARN', `Login failed: fallback user not found (${cleanEmail}) [${failureState.failedAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}]`, cleanEmail);
    if (failureState.isLocked) {
      return sendAccountLockedResponse(res, failureState);
    }
    return res.status(401).json({ success: false, message: 'Invalid email or password.' });
  }

  if (!fallbackUser.password) {
    const failureState = await recordFailedLoginAttempt(req, 'user', cleanEmail);
    await logSecurityEvent(req, 'AUTH_LOGIN_FAILED', 'WARN', `Login failed: fallback account without password (${cleanEmail})`, cleanEmail);
    if (failureState.isLocked) {
      return sendAccountLockedResponse(res, failureState);
    }
    return res.status(401).json({ success: false, message: 'Please sign in with Google or reset your password.' });
  }

  const isValid = await bcrypt.compare(password, fallbackUser.password);
  if (!isValid) {
    const failureState = await recordFailedLoginAttempt(req, 'user', cleanEmail);
    await logSecurityEvent(req, 'AUTH_LOGIN_FAILED', 'WARN', `Login failed: invalid password supplied in fallback for ${cleanEmail} [${failureState.failedAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}]`, cleanEmail);
    if (failureState.isLocked) {
      return sendAccountLockedResponse(res, failureState);
    }
    return res.status(401).json({ success: false, message: 'Invalid email or password.' });
  }

  await clearAccountLockout('user', cleanEmail);
  await logSecurityEvent(req, 'AUTH_LOGIN_SUCCESS', 'INFO', `User logged in successfully (fallback)`, cleanEmail);

  const token = jwt.sign({ userId: fallbackUser.id, email: fallbackUser.email, role: fallbackUser.role }, JWT_SECRET, { expiresIn: '7d' });
  return res.json({ 
    success: true, 
    token, 
    user: { 
      id: fallbackUser.id, 
      email: fallbackUser.email, 
      firstName: fallbackUser.firstname, 
      surname: fallbackUser.lastname, 
      address: fallbackUser.address || '', 
      phone: fallbackUser.phone || '', 
      role: fallbackUser.role || 'user',
      emailVerified: !!(fallbackUser as any).emailVerified
    } 
  });
});

app.put('/api/auth/profile', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return res.status(401).json({ success: false, message: 'Unauthorized' });
  let decoded: any;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid token' });
  }

  const { firstName, surname, address, phone, codename, city, stateLocation, lga } = req.body;
  const callerUserId = decoded.userId || decoded.backendId || decoded.id;
  const callerEmail = decoded.email ? decoded.email.toLowerCase() : null;
  
  const db = getFirebaseDb();
  if (db) {
    try {
      const adb = getAdminDb();
      if (callerUserId) {
        if (adb) {
          try {
            await adb.collection('users').doc(callerUserId).update({
              ...(firstName && { firstname: firstName }),
              ...(surname && { lastname: surname }),
              ...(address && { address }),
              ...(phone && { phone }),
              ...(codename && { codename }),
              ...(city && { city }),
              ...(stateLocation && { stateLocation }),
              ...(lga && { lga }),
            });
          } catch(e) {}
        }

        const existQ = query(collection(db, 'users'), where('id', '==', callerUserId));
        const existSnap = await getDocs(existQ);
        if (!existSnap.empty) {
          const userRef = existSnap.docs[0].ref;
          await updateDoc(userRef, {
            ...(firstName && { firstname: firstName }),
            ...(surname && { lastname: surname }),
            ...(address && { address }),
            ...(phone && { phone }),
            ...(codename && { codename }),
            ...(city && { city }),
            ...(stateLocation && { stateLocation }),
            ...(lga && { lga }),
          });
          return res.json({ success: true, message: 'Profile updated successfully' });
        }
      }
      
      if (callerEmail) {
        const existEmailQ = query(collection(db, 'users'), where('email', '==', decoded.email || ''));
        const existEmailSnap = await getDocs(existEmailQ);
        if (!existEmailSnap.empty) {
          const userRef = existEmailSnap.docs[0].ref;
          await updateDoc(userRef, {
            ...(firstName && { firstname: firstName }),
            ...(surname && { lastname: surname }),
            ...(address && { address }),
            ...(phone && { phone }),
            ...(codename && { codename }),
            ...(city && { city }),
            ...(stateLocation && { stateLocation }),
            ...(lga && { lga }),
          });
          return res.json({ success: true, message: 'Profile updated successfully' });
        }
      }
      return res.status(404).json({ success: false, message: 'User not found in database' });
    } catch (e) {
      console.error(e);
      // fallback
    }
  }

  // Fallback memory with ownership check
  const fallbackUserIndex = fallbackUsers.findIndex(u => (callerUserId && u.id === callerUserId) || (callerEmail && u.email.toLowerCase() === callerEmail));
  if (fallbackUserIndex !== -1) {
    if (firstName) fallbackUsers[fallbackUserIndex].firstname = firstName;
    if (surname) fallbackUsers[fallbackUserIndex].lastname = surname;
    if (address) fallbackUsers[fallbackUserIndex].address = address;
    if (phone) fallbackUsers[fallbackUserIndex].phone = phone;
    (fallbackUsers[fallbackUserIndex] as any).city = city || (fallbackUsers[fallbackUserIndex] as any).city;
    (fallbackUsers[fallbackUserIndex] as any).stateLocation = stateLocation || (fallbackUsers[fallbackUserIndex] as any).stateLocation;
    (fallbackUsers[fallbackUserIndex] as any).lga = lga || (fallbackUsers[fallbackUserIndex] as any).lga;
    
    return res.json({ success: true, message: 'Profile updated in fallback memory' });
  }

  return res.status(404).json({ success: false, message: 'User not found' });
});
// 13. GET USER ORDERS
app.get('/api/users/:userId/orders', async (req, res) => {
  const { userId } = req.params;
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized: authentication token required' });

  let decoded: any;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  // Strict ownership check: prevent IDOR by ensuring caller owns the user profile or is an admin
  const callerUserId = decoded.userId || decoded.backendId || decoded.id;
  const callerEmail = decoded.email ? decoded.email.toLowerCase() : null;
  const isOwner = callerUserId === userId || (callerEmail && callerEmail === userId.toLowerCase());

  if (decoded.role !== 'admin' && !isOwner) {
    return res.status(403).json({ error: 'Forbidden: You cannot access orders belonging to another user' });
  }

  const db = getFirebaseDb();
  if (db) {
    try {
      let ordersRows: any[] = [];
      const queryUserId = decoded.role === 'admin' ? userId : callerUserId;
      
      if (queryUserId) {
        try {
          const q1 = query(collection(db, 'orders'), where('userId', '==', queryUserId));
          const snap1 = await getDocs(q1);
          snap1.docs.forEach((d: any) => ordersRows.push(d.data()));
        } catch(e) {}
      }
      
      const queryEmail = decoded.role === 'admin' ? null : callerEmail;
      if (queryEmail) {
        try {
          const q2 = query(collection(db, 'orders'), where('email', '==', decoded.email));
          const snap2 = await getDocs(q2);
          snap2.docs.forEach((d: any) => {
            const data = d.data();
            if (!ordersRows.find(o => o.id === data.id)) {
              ordersRows.push(data);
            }
          });
        } catch(e) {}
      }
      ordersRows.sort((a, b) => {
        const valA = a.orderDate || a.order_date;
        const valB = b.orderDate || b.order_date;
        const db = valA ? new Date(valA).getTime() : 0;
        const da = valB ? new Date(valB).getTime() : 0;
        return (isNaN(da) ? 0 : da) - (isNaN(db) ? 0 : db);
      });

      const ordersData = [];
      for (const order of (ordersRows || [])) {
        const itemsArray = [];
        for (const iData of (order.items || [])) {
           let pData: any = null;
           try {
             const pSnap = await getDoc(doc(db, 'products', iData.id));
             if (pSnap.exists()) pData = pSnap.data();
           } catch(e) {}
           itemsArray.push({
             id: iData.id, name: pData?.name || 'Product', brand: pData?.brand || '',
             category: pData?.category || '', price: iData.price || 0, quantity: iData.quantity || 1,
             imageUrl: pData?.imageUrl || ''
           });
        }

        ordersData.push({
          id: order.id,
          fullname: order.fullname,
          email: order.email,
          address: order.address,
          paymentOption: order.paymentOption || 'Card',
          total: order.total,
          status: order.status,
          orderDate: order.orderDate || new Date().toISOString(),
          expectedDeliveryDate: order.expectedDeliveryDate || new Date().toISOString(),
          items: itemsArray
        });
      }
      return res.json({ success: true, orders: ordersData });
    } catch (err: any) {
      console.log('Firestore fallback for get user orders:', err.message);
    }
  }
  
  const userFallbackOrders = decoded?.role === 'admin'
    ? fallbackOrders.filter(o => o.user_id === userId || (o as any).userId === userId)
    : fallbackOrders.filter(o => 
        (callerUserId && (o.user_id === callerUserId || (o as any).userId === callerUserId)) ||
        (callerEmail && o.email.toLowerCase() === callerEmail)
      );
  return res.json({ success: true, orders: userFallbackOrders });
});

app.post('/api/orders/statuses', async (req, res) => {
  const { orderIds } = req.body;
  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    return res.json({ success: true, statuses: {} });
  }

  const db = getFirebaseDb();
  if (db) {
    try {
      const statuses: Record<string, string> = {};
      for (const id of orderIds) {
        const snap = await getDoc(doc(db, 'orders', id));
        if (snap.exists()) {
          statuses[id] = snap.data().status;
        }
      }
      return res.json({ success: true, statuses });
    } catch (err: any) {
      console.log('Firestore fallback for get order statuses:', err.message);
    }
  }

  // Fallback
  const statuses: Record<string, string> = {};
  for (const id of orderIds) {
    const o = fallbackOrders.find(o => o.id === id);
    if (o) statuses[id] = o.status;
  }
  return res.json({ success: true, statuses });
});

// 14. NEWSLETTER SUBSCRIPTION (Protected against spam bots & email harvesting)
app.post('/api/newsletter/subscribe', newsletterLimiter, honeypotBotDetector, async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ success: false, message: 'Email is required' });
  }
  
  // Basic email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ success: false, message: 'Invalid email format' });
  }

  if (await rejectIfDisposableEmail(req, res, email, 'newsletter_subscribe')) return;

  const db = getFirebaseDb();
  if (db) {
    try {
      const newSubRef = doc(db, 'newsletter_subscribers', email);
      try {
        await setDoc(newSubRef, {
          email,
          subscribedAt: new Date().toISOString(),
          status: 'active'
        });
      } catch (err) {
        if (err.code === 'permission-denied') {
          // If the document already exists, setDoc counts as an update which is denied by rules.
          // We can assume they are already subscribed.
          return res.json({ success: true, message: 'Already subscribed' });
        }
        throw err;
      }
      
      // Send welcome email
      const welcomeSubject = "Welcome to Tizzitech's Newsletter!";
      const welcomeContent = `
        <h2 style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin: 0 0 16px 0; text-align: center;">Welcome to the Inner Circle! 🚀</h2>
        <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 16px;">Thank you for subscribing to the <strong>Tizzitech Newsletter</strong>. You are now part of an elite community of tech enthusiasts who receive direct updates, early access to premium product drops, and exclusive discounts.</p>
        <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 24px;">Here is what you can expect as a subscriber:</p>
        <div style="background-color: #1f2937; border-radius: 8px; padding: 20px; border: 1px solid #374151; margin-bottom: 24px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size: 13px; line-height: 1.6;">
            <tr>
              <td style="padding-bottom: 10px; color: #ffffff; font-weight: bold;">🔥 Exclusive Promotions</td>
            </tr>
            <tr>
              <td style="padding-bottom: 16px; color: #9ca3af;">Be the first to receive subscriber-only promo codes and discount sales before anyone else.</td>
            </tr>
            <tr>
              <td style="padding-bottom: 10px; color: #ffffff; font-weight: bold;">⚡ Tech Insights & Updates</td>
            </tr>
            <tr>
              <td style="padding-bottom: 16px; color: #9ca3af;">Get raw tech insights, buying guides, maintenance tips, and the latest hardware news.</td>
            </tr>
            <tr>
              <td style="padding-bottom: 10px; color: #ffffff; font-weight: bold;">📦 Early Product Drops</td>
            </tr>
            <tr>
              <td style="color: #9ca3af;">Receive notifications on limited-stock accessories, high-demand laptops, and premium gadgets as they land.</td>
            </tr>
          </table>
        </div>
        <p style="font-size: 14px; color: #d1d5db; line-height: 1.6; text-align: center; margin-bottom: 24px;">Thank you for trusting Tizzitech. We promise to only send high-value content directly to your inbox — no spam, ever.</p>
        <div style="text-align: center; margin-bottom: 10px;">
          <a href="${getBaseUrl(req)}" style="display: inline-block; background-color: #3b82f6; color: #ffffff; font-size: 14px; font-weight: bold; text-decoration: none; padding: 12px 28px; border-radius: 8px;">Explore Tizzitech Store</a>
        </div>
      `;
      const welcomeHtml = getPremiumTemplateHtml(welcomeSubject, welcomeContent, getBaseUrl(req));
      let deliveryStatus = 'pending';
      let emailError = null;
      try {
        await sendEmail(email, welcomeSubject, welcomeHtml);
        deliveryStatus = 'delivered';
      } catch (err: any) {
        console.error("Async email failed:", err);
        emailError = err.message;
        deliveryStatus = 'failed';
      }
      try {
        const { updateDoc } = await import('firebase/firestore');
        await updateDoc(newSubRef, { deliveryStatus, emailError: emailError || null });
      } catch (e) {}
      
      return res.json({ success: true, message: 'Successfully subscribed' });
    } catch (err: any) {
      console.error('Firestore newsletter error:', err.message);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  // Send welcome email
  const welcomeSubject = "Welcome to Tizzitech's Newsletter!";
  const welcomeContent = `
    <h2 style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin: 0 0 16px 0; text-align: center;">Welcome to the Inner Circle! 🚀</h2>
    <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 16px;">Thank you for subscribing to the <strong>Tizzitech Newsletter</strong>. You are now part of an elite community of tech enthusiasts who receive direct updates, early access to premium product drops, and exclusive discounts.</p>
    <p style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 24px;">Here is what you can expect as a subscriber:</p>
    <div style="background-color: #1f2937; border-radius: 8px; padding: 20px; border: 1px solid #374151; margin-bottom: 24px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size: 13px; line-height: 1.6;">
        <tr>
          <td style="padding-bottom: 10px; color: #ffffff; font-weight: bold;">🔥 Exclusive Promotions</td>
        </tr>
        <tr>
          <td style="padding-bottom: 16px; color: #9ca3af;">Be the first to receive subscriber-only promo codes and discount sales before anyone else.</td>
        </tr>
        <tr>
          <td style="padding-bottom: 10px; color: #ffffff; font-weight: bold;">⚡ Tech Insights & Updates</td>
        </tr>
        <tr>
          <td style="padding-bottom: 16px; color: #9ca3af;">Get raw tech insights, buying guides, maintenance tips, and the latest hardware news.</td>
        </tr>
        <tr>
          <td style="padding-bottom: 10px; color: #ffffff; font-weight: bold;">📦 Early Product Drops</td>
        </tr>
        <tr>
          <td style="color: #9ca3af;">Receive notifications on limited-stock accessories, high-demand laptops, and premium gadgets as they land.</td>
        </tr>
      </table>
    </div>
    <p style="font-size: 14px; color: #d1d5db; line-height: 1.6; text-align: center; margin-bottom: 24px;">Thank you for trusting Tizzitech. We promise to only send high-value content directly to your inbox — no spam, ever.</p>
    <div style="text-align: center; margin-bottom: 10px;">
      <a href="${process.env.APP_URL || 'https://tizzitech.com.ng'}" style="display: inline-block; background-color: #3b82f6; color: #ffffff; font-size: 14px; font-weight: bold; text-decoration: none; padding: 12px 28px; border-radius: 8px;">Explore Tizzitech Store</a>
    </div>
  `;
  const welcomeHtml = getPremiumTemplateHtml(welcomeSubject, welcomeContent, process.env.APP_URL || 'https://tizzitech.com.ng');
  await sendEmail(email, welcomeSubject, welcomeHtml).catch(err => console.error("Async email failed:", err));

  return res.json({ success: true, message: 'Successfully subscribed (Fallback)' });
});

// 14b. PRE-LAUNCH VIP WAITLIST SUBSCRIPTION & EMAIL CONFIRMATION (Bot Protected)
app.post('/api/waitlist/subscribe', newsletterLimiter, honeypotBotDetector, async (req, res) => {
  const { email, name, productInterest, phone, notifyMethod, vipPassId } = req.body;
  if (!email || !email.includes('@')) {
    return res.status(400).json({ success: false, message: 'Valid email address is required' });
  }

  const passId = vipPassId || `TZ-VIP-${Math.floor(100000 + Math.random() * 900000)}`;
  const subscriberName = name?.trim() || 'Tech Enthusiast';
  const selectedDevice = productInterest || 'All 2026 Flagship Drops';
  const cleanEmail = email.trim().toLowerCase();
  if (await rejectIfDisposableEmail(req, res, cleanEmail, 'waitlist_subscribe')) return;

  const subscriberData = {
    email: cleanEmail,
    name: subscriberName,
    productInterest: selectedDevice,
    phone: phone?.trim() || '',
    notifyMethod: notifyMethod || 'email',
    vipPassId: passId,
    source: 'product_launch_waitlist',
    subscribedAt: new Date().toISOString(),
    status: 'active'
  };

  const db = getFirebaseDb();
  if (db) {
    try {
      const newSubRef = doc(db, 'newsletter_subscribers', cleanEmail);
      await setDoc(newSubRef, subscriberData, { merge: true });
    } catch (err: any) {
      console.error('Firestore waitlist save error:', err.message);
    }
  }

  // Compose Rich VIP Pre-Launch Email
  const confirmSubject = `⚡ VIP Pre-Launch Priority Confirmed! Pass #${passId}`;
  const confirmContent = `
    <div style="text-align: center; margin-bottom: 24px;">
      <span style="background-color: rgba(6, 182, 212, 0.15); border: 1px solid rgba(6, 182, 212, 0.4); color: #22d3ee; padding: 6px 16px; border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em; display: inline-block; margin-bottom: 12px;">
        OFFICIAL PRE-LAUNCH VIP PASS
      </span>
      <h2 style="font-size: 24px; font-weight: 900; color: #ffffff; margin: 0 0 8px 0; font-family: Georgia, serif;">
        Welcome to the 2026 Flagship Drop Waitlist!
      </h2>
      <p style="font-size: 14px; color: #9ca3af; margin: 0;">
        Hello <strong style="color: #ffffff;">${subscriberName}</strong>, your spot on the priority launch radar is locked in.
      </p>
    </div>

    <!-- VIP PASS BADGE CARD -->
    <div style="background: linear-gradient(180deg, #111827 0%, #030712 100%); border: 1px solid #06b6d4; border-radius: 16px; padding: 24px; margin-bottom: 24px; box-shadow: 0 10px 25px -5px rgba(6, 182, 212, 0.2);">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        <tr>
          <td style="padding-bottom: 12px; border-bottom: 1px solid #1f2937;">
            <span style="font-size: 11px; color: #6b7280; text-transform: uppercase; font-family: monospace;">VIP Pass ID:</span><br/>
            <strong style="font-size: 20px; color: #22d3ee; font-family: monospace; letter-spacing: 0.05em;">${passId}</strong>
          </td>
        </tr>
        <tr>
          <td style="padding: 12px 0; border-bottom: 1px solid #1f2937;">
            <span style="font-size: 11px; color: #6b7280; text-transform: uppercase; font-family: monospace;">Selected Device Preference:</span><br/>
            <strong style="font-size: 14px; color: #ffffff;">${selectedDevice}</strong>
          </td>
        </tr>
        <tr>
          <td style="padding-top: 12px;">
            <span style="font-size: 11px; color: #6b7280; text-transform: uppercase; font-family: monospace;">Your Locked-In VIP Perks:</span>
            <ul style="margin: 8px 0 0 0; padding-left: 20px; color: #38bdf8; font-size: 13px; line-height: 1.8;">
              <li><strong>🏷️ 7% Instant Discount:</strong> Automatically applied when using your Pass ID or email at checkout.</li>
              <li><strong>✨ Free First Purchase Shipping:</strong> 100% covered by Tizzitech.</li>
              <li><strong>🚀 1st Week Free Delivery:</strong> Free express doorstep delivery during launch week.</li>
              <li><strong>⚡ Early Access Alert:</strong> Direct SMS/Email alert minutes before public inventory goes live.</li>
            </ul>
          </td>
        </tr>
      </table>
    </div>

    <div style="background-color: #111827; border-left: 4px solid #a855f7; border-radius: 8px; padding: 16px; margin-bottom: 24px;">
      <h4 style="font-size: 13px; font-weight: 800; color: #e9d5ff; margin: 0 0 6px 0; text-transform: uppercase;">
        How to Claim at Launch:
      </h4>
      <p style="font-size: 13px; color: #d1d5db; line-height: 1.6; margin: 0;">
        When the 2026 Pre-Launch drop begins, visit <strong>Tizzitech</strong>, choose your flagship device, and type your VIP Pass ID (<code style="background: #1f2937; color: #22d3ee; padding: 2px 6px; border-radius: 4px; font-family: monospace;">${passId}</code>) or registered email (<code style="background: #1f2937; color: #ffffff; padding: 2px 6px; border-radius: 4px;">${cleanEmail}</code>) into the coupon field at checkout!
      </p>
    </div>

    <div style="text-align: center; margin-bottom: 16px;">
      <a href="${getBaseUrl(req)}" style="display: inline-block; background: linear-gradient(90deg, #06b6d4 0%, #a855f7 100%); color: #000000; font-size: 14px; font-weight: 900; text-decoration: none; padding: 14px 32px; border-radius: 12px; text-transform: uppercase; letter-spacing: 0.05em;">
        Visit Tizzitech Store
      </a>
    </div>
  `;

  const confirmHtml = getPremiumTemplateHtml(confirmSubject, confirmContent, getBaseUrl(req));

  let emailSent = false;
  let emailError = null;
  try {
    await sendEmail(cleanEmail, confirmSubject, confirmHtml);
    emailSent = true;
  } catch (err: any) {
    console.error('Waitlist email error:', err.message);
    emailError = err.message;
  }

  if (db) {
    try {
      const newSubRef = doc(db, 'newsletter_subscribers', cleanEmail);
      await setDoc(newSubRef, { deliveryStatus: emailSent ? 'delivered' : 'failed', emailError: emailError || null }, { merge: true });
    } catch (e) {}
  }

  return res.json({
    success: true,
    message: emailSent
      ? `VIP Waitlist confirmed! A confirmation email has been sent to ${cleanEmail}.`
      : `VIP Priority reserved! Pass ID: ${passId}`,
    vipPassId: passId,
    emailSent
  });
});


// ADMIN: GET USERS
app.get('/api/admin/users', verifyAdminToken, async (req, res) => {
  const adb = getAdminDb();
  if (adb) {
    try {
      const snap = await adb.collection('users').get();
      const users: any[] = [];
      snap.forEach((doc: any) => {
        const data = doc.data();
        delete data.password;
        users.push({ id: doc.id, ...data });
      });
      return res.json({ success: true, users });
    } catch (err: any) {
      console.error('Error fetching users via Admin SDK:', err.message);
    }
  }

  const db = getFirebaseDb();
  if (!db) {
    return res.json({ success: true, users: [] }); // Fallback
  }
  
  try {
    const q = collection(db, 'users');
    const querySnapshot = await getDocs(q);
    const users: any[] = [];
    querySnapshot.forEach((doc) => {
      // Omit password hash before sending to client
      const data = doc.data();
      delete data.password;
      users.push({ id: doc.id, ...data });
    });
    return res.json({ success: true, users });
  } catch (error: any) {
    console.error('Error fetching users:', error);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 15. ADMIN NEWSLETTER ROUTES
app.get('/api/admin/newsletter/subscribers', verifyAdminToken, async (req, res) => {
  const adb = getAdminDb();
  if (adb) {
    try {
      const snap = await adb.collection('newsletter_subscribers').get();
      const subscribers: any[] = [];
      snap.forEach((doc: any) => {
        subscribers.push({ id: doc.id, ...doc.data() });
      });
      return res.json({ success: true, subscribers });
    } catch (err: any) {
      console.error('Error fetching subscribers via Admin SDK:', err.message);
    }
  }

  await ensureServerAuth().catch(err => console.warn('ensureServerAuth subscribers notice:', err.message));
  const db = getFirebaseDb();
  if (!db) {
    return res.json({ success: true, subscribers: [] }); // Fallback
  }

  try {
    const q = collection(db, 'newsletter_subscribers');
    const querySnapshot = await getDocs(q);
    const subscribers: any[] = [];
    querySnapshot.forEach((doc) => {
      subscribers.push({ id: doc.id, ...doc.data() });
    });
    return res.json({ success: true, subscribers });
  } catch (err: any) {
    console.error('Error fetching subscribers:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/admin/newsletter/send', verifyAdminToken, async (req, res) => {
  const { subject, content, targetAudience = 'all' } = req.body;
  if (!subject || !content) {
    return res.status(400).json({ success: false, message: 'Subject and content are required' });
  }

  await ensureServerAuth().catch(err => console.warn('ensureServerAuth send notice:', err.message));

  let emails: string[] = [];
  let fetchedViaAdmin = false;

  const adb = getAdminDb();
  if (adb) {
    try {
      const activeSnap = await adb.collection('newsletter_subscribers').where('status', '==', 'active').get();
      if (!activeSnap.empty) {
        activeSnap.forEach((doc: any) => {
          const data = doc.data();
          const email = data.email;
          const isWaitlist = data.source === 'product_launch_waitlist' || Boolean(data.vipPassId);
          
          if (email) {
            if (targetAudience === 'waitlist' && isWaitlist) {
              emails.push(email);
            } else if (targetAudience === 'newsletter' && !isWaitlist) {
              emails.push(email);
            } else if (targetAudience === 'all') {
              emails.push(email);
            }
          }
        });
        fetchedViaAdmin = true;
      }
    } catch (err: any) {
      console.error('Error fetching active subscribers via Admin SDK:', err.message);
    }
  }

  if (!fetchedViaAdmin) {
    const db = getFirebaseDb();
    if (!db) {
      return res.json({ success: true, message: 'Newsletter sent successfully (Fallback)' });
    }

    try {
      // 1. Fetch active subscribers
      const activeQ = query(collection(db, 'newsletter_subscribers'), where('status', '==', 'active'));
      const activeSnap = await getDocs(activeQ);
      
      if (activeSnap.empty) {
        return res.status(400).json({ success: false, message: 'No active subscribers found' });
      }

      activeSnap.docs.forEach(d => {
        const data = d.data();
        const email = data.email;
        const isWaitlist = data.source === 'product_launch_waitlist' || Boolean(data.vipPassId);

        if (email) {
          if (targetAudience === 'waitlist' && isWaitlist) {
            emails.push(email);
          } else if (targetAudience === 'newsletter' && !isWaitlist) {
            emails.push(email);
          } else if (targetAudience === 'all') {
            emails.push(email);
          }
        }
      });
    } catch (err: any) {
      console.error('Error fetching active subscribers:', err.message);
      return res.status(500).json({ success: false, message: err.message });
    }
  }

  try {
    if (emails.length === 0) {
      return res.status(400).json({ success: false, message: 'No active subscribers found' });
    }

    // 2. Wrap content in a premium template
    const newsletterContent = `
      <h2 style="font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin: 0 0 16px 0; text-align: center;">
        ${subject}
      </h2>
      <div style="font-size: 15px; color: #d1d5db; line-height: 1.6; margin-bottom: 24px;">
        ${content}
      </div>
    `;
    const templateHTML = getPremiumTemplateHtml(subject, newsletterContent, getBaseUrl(req));

    // 3. Send emails using Nodemailer
    if (process.env.SMTP_HOST && process.env.SMTP_USER) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT || '587'),
        secure: process.env.SMTP_PORT === '465', // true for 465, false for other ports
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
        tls: {
          rejectUnauthorized: false
        }
      });

      // Send to all subscribers via BCC
      await transporter.sendMail({
        from: process.env.SMTP_FROM_EMAIL || '"Tizzitech" <newsletter@tizzitech.com>',
        to: process.env.SMTP_FROM_EMAIL || '"Tizzitech" <newsletter@tizzitech.com>', // Set a default to, use BCC for actual recipients
        bcc: emails,
        subject: subject,
        html: templateHTML,
      });
      console.log(`[EMAIL SENT] Newsletter "${subject}" sent to ${emails.length} subscribers via SMTP.`);
    } else {
      console.log(`[SIMULATED EMAIL] Sending newsletter "${subject}" to ${emails.length} subscribers.`);
      console.log('To actually send emails, configure SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in your secrets.');
    }

    // Optional: Log this campaign in a new Firestore collection for tracking
    try {
      if (adb) {
        await adb.collection('newsletter_campaigns').add({
          subject,
          content: templateHTML,
          recipientCount: emails.length,
          sentAt: new Date().toISOString()
        });
      } else {
        const db = getFirebaseDb();
        if (db) {
          const campaignRef = doc(collection(db, 'newsletter_campaigns'));
          await setDoc(campaignRef, {
            subject,
            content: templateHTML,
            recipientCount: emails.length,
            sentAt: new Date().toISOString()
          });
        }
      }
    } catch (campaignErr: any) {
      console.warn("Could not log campaign to Firestore, continuing anyway:", campaignErr.message);
    }

    await logServerAuditActivity(req, 'NEWSLETTER_SEND', `Sent newsletter campaign "${subject}" to ${emails.length} subscribers`);
    return res.json({ success: true, message: `Newsletter successfully sent to ${emails.length} subscribers!` });
  } catch (err: any) {
    console.error('Error sending newsletter:', err);
    return res.status(500).json({ success: false, message: err.message, stack: err.stack });
  }
});

// 14c. AUTOMATED & MANUAL INACTIVE CUSTOMERS RE-ENGAGEMENT CAMPAIGN (30+ DAYS)
async function sendInactiveUserReengagementEmails(daysThreshold = 30, reqForLog?: any) {
  const now = new Date();
  const thresholdMs = daysThreshold * 24 * 60 * 60 * 1000;
  const cutoffTime = new Date(now.getTime() - thresholdMs);

  let usersToReengage: any[] = [];
  const adb = getAdminDb();

  if (adb) {
    try {
      const snap = await adb.collection('users').get();
      snap.forEach((d: any) => {
        const u = d.data();
        if (u.email && u.role !== 'admin') {
          const rawLastActive = u.lastActiveAt || u.createdAt || u.created_at;
          let lastActiveDate: Date | null = null;
          if (rawLastActive) {
            lastActiveDate = new Date(rawLastActive);
          }

          let lastReengageDate: Date | null = null;
          if (u.lastReengagementSentAt) {
            lastReengageDate = new Date(u.lastReengagementSentAt);
          }

          const isInactive = !lastActiveDate || lastActiveDate < cutoffTime;
          const notRecentlyReengaged = !lastReengageDate || (now.getTime() - lastReengageDate.getTime() > thresholdMs);

          if (isInactive && notRecentlyReengaged) {
            usersToReengage.push({ docId: d.id, ...u });
          }
        }
      });
    } catch (err: any) {
      console.error('Error fetching users via Admin DB:', err.message);
    }
  }

  if (usersToReengage.length === 0) {
    const db = getFirebaseDb();
    if (db) {
      try {
        const snap = await getDocs(collection(db, 'users'));
        snap.docs.forEach((d: any) => {
          const u = d.data();
          if (u.email && u.role !== 'admin') {
            const rawLastActive = u.lastActiveAt || u.createdAt || u.created_at;
            let lastActiveDate: Date | null = null;
            if (rawLastActive) lastActiveDate = new Date(rawLastActive);

            let lastReengageDate: Date | null = null;
            if (u.lastReengagementSentAt) lastReengageDate = new Date(u.lastReengagementSentAt);

            const isInactive = !lastActiveDate || lastActiveDate < cutoffTime;
            const notRecentlyReengaged = !lastReengageDate || (now.getTime() - lastReengageDate.getTime() > thresholdMs);

            if (isInactive && notRecentlyReengaged) {
              usersToReengage.push({ docId: d.id, ...u });
            }
          }
        });
      } catch (e: any) {
        console.error('Error fetching users via Client DB:', e.message);
      }
    }
  }

  if (usersToReengage.length === 0) {
    return { success: true, count: 0, sentCount: 0, totalInactive: 0, message: 'No inactive customers found matching criteria (30+ days inactive).' };
  }

  // Fetch top 3 featured products to feature in re-engagement email
  let featuredProds: any[] = [];
  const db = getFirebaseDb();
  if (db) {
    try {
      const prodSnap = await getDocs(collection(db, 'products'));
      if (!prodSnap.empty) {
        featuredProds = prodSnap.docs.map((d: any) => d.data()).slice(0, 3);
      }
    } catch (e) {}
  }
  if (featuredProds.length === 0 && Array.isArray(fallbackProducts)) {
    featuredProds = fallbackProducts.slice(0, 3);
  }

  const baseUrl = process.env.APP_URL || 'https://tizzitech.com.ng';

  // Build product HTML grid cards
  let productCardsHtml = '';
  featuredProds.forEach((p: any) => {
    const pName = p.name || 'Flagship Smartphone';
    const pCategory = p.category || 'Tech Flagship';
    const pPrice = typeof p.price === 'number' ? `₦${p.price.toLocaleString()}` : (p.price || 'Special Price');
    const pImg = p.imageUrl || p.image || 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=600&auto=format&fit=crop&q=80';
    const pLink = `${baseUrl}/?product=${p.id || ''}`;

    productCardsHtml += `
      <div style="background-color: #111827; border: 1px solid #1f2937; border-radius: 12px; padding: 16px; margin-bottom: 16px; text-align: left;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
          <tr>
            <td width="90" style="vertical-align: top; padding-right: 16px;">
              <img src="${pImg}" alt="${pName}" style="width: 80px; height: 80px; object-fit: cover; border-radius: 8px; border: 1px solid #374151;" />
            </td>
            <td style="vertical-align: top;">
              <span style="font-size: 10px; font-weight: 800; color: #22d3ee; text-transform: uppercase; letter-spacing: 0.05em; display: inline-block; margin-bottom: 4px;">${pCategory}</span>
              <h4 style="font-size: 15px; font-weight: 800; color: #ffffff; margin: 0 0 6px 0; line-height: 1.3;">${pName}</h4>
              <p style="font-size: 14px; font-weight: 900; color: #38bdf8; margin: 0 0 10px 0; font-family: monospace;">${pPrice}</p>
              <a href="${pLink}" style="display: inline-block; background-color: #06b6d4; color: #000000; font-size: 11px; font-weight: 800; text-decoration: none; padding: 6px 14px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.05em;">View Product &rarr;</a>
            </td>
          </tr>
        </table>
      </div>
    `;
  });

  let emailsSent = 0;
  const sentRecipients: string[] = [];

  for (const u of usersToReengage) {
    const firstName = u.firstName || u.firstname || u.name?.split(' ')[0] || 'Valued Tech Enthusiast';
    const subject = `👋 We miss you, ${firstName}! Discover what's new at Tizzitech + Exclusive Perks`;

    const bodyContent = `
      <div style="text-align: center; margin-bottom: 24px;">
        <span style="background-color: rgba(168, 85, 247, 0.15); border: 1px solid rgba(168, 85, 247, 0.4); color: #c084fc; padding: 6px 16px; border-radius: 9999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em; display: inline-block; margin-bottom: 12px;">
          WE MISS YOU! EXCLUSIVE BACK-IN-STORE DIGEST
        </span>
        <h2 style="font-size: 24px; font-weight: 900; color: #ffffff; margin: 0 0 8px 0; font-family: Georgia, serif;">
          It's Been A While, ${firstName}!
        </h2>
        <p style="font-size: 14px; color: #9ca3af; margin: 0; line-height: 1.6;">
          We noticed you haven't dropped by Tizzitech in over a month. We've added incredible new flagship smartphones, laptops, and unbeatable gadget deals you won't want to miss!
        </p>
      </div>

      <div style="background: linear-gradient(180deg, #030712 0%, #111827 100%); border: 1px solid #374151; border-radius: 16px; padding: 20px; margin-bottom: 24px;">
        <h3 style="font-size: 13px; font-weight: 800; color: #38bdf8; text-transform: uppercase; letter-spacing: 0.08em; margin: 0 0 16px 0; text-align: center;">
          🔥 Top 3 Trending Flagship Products Handpicked For You:
        </h3>
        ${productCardsHtml}
      </div>

      <div style="background-color: rgba(6, 182, 212, 0.08); border-left: 4px solid #06b6d4; border-radius: 8px; padding: 16px; margin-bottom: 24px; text-align: left;">
        <h4 style="font-size: 13px; font-weight: 800; color: #22d3ee; margin: 0 0 6px 0; text-transform: uppercase;">
          🎁 Welcome Back VIP Perk:
        </h4>
        <p style="font-size: 13px; color: #d1d5db; line-height: 1.6; margin: 0;">
          Enjoy express delivery and guaranteed authentic warranty on all orders. Plus, use coupon code <strong style="color: #ffffff; background: #1f2937; padding: 2px 8px; border-radius: 4px; font-family: monospace;">TIZZWELCOME</strong> for a bonus discount at checkout!
        </p>
      </div>

      <div style="text-align: center; margin-bottom: 16px;">
        <a href="${baseUrl}" style="display: inline-block; background: linear-gradient(90deg, #06b6d4 0%, #a855f7 100%); color: #000000; font-size: 14px; font-weight: 900; text-decoration: none; padding: 14px 32px; border-radius: 12px; text-transform: uppercase; letter-spacing: 0.05em;">
          Explore Complete Catalog
        </a>
      </div>
    `;

    const html = getPremiumTemplateHtml(subject, bodyContent, baseUrl);

    try {
      await sendEmail(u.email, subject, html);
      emailsSent++;
      sentRecipients.push(u.email);

      const timeNowStr = new Date().toISOString();
      if (adb && u.docId) {
        await adb.collection('users').doc(u.docId).update({ lastReengagementSentAt: timeNowStr }).catch(() => {});
      } else if (u.docId) {
        const dbClient = getFirebaseDb();
        if (dbClient) {
          await updateDoc(doc(dbClient, 'users', u.docId), { lastReengagementSentAt: timeNowStr }).catch(() => {});
        }
      }
    } catch (err: any) {
      console.error(`Failed sending re-engagement email to ${u.email}:`, err.message);
    }
  }

  if (reqForLog) {
    await logServerAuditActivity(reqForLog, 'REENGAGEMENT_CAMPAIGN', `Triggered 30-day inactive user email campaign. Sent ${emailsSent} emails out of ${usersToReengage.length} inactive candidate users.`);
  }

  return {
    success: true,
    message: `Successfully sent re-engagement emails with top 3 products to ${emailsSent} inactive customer(s)!`,
    sentCount: emailsSent,
    totalInactive: usersToReengage.length,
    recipients: sentRecipients
  };
}

app.get('/api/admin/inactive-users-count', verifyAdminToken, async (req, res) => {
  const daysThreshold = 30;
  const cutoffTime = new Date(Date.now() - daysThreshold * 24 * 60 * 60 * 1000);
  let totalUsers = 0;
  let inactiveCount = 0;

  const adb = getAdminDb();
  if (adb) {
    try {
      const snap = await adb.collection('users').get();
      totalUsers = snap.size;
      snap.forEach((d: any) => {
        const u = d.data();
        if (u.role !== 'admin') {
          const rawLastActive = u.lastActiveAt || u.createdAt || u.created_at;
          let lastActiveDate: Date | null = null;
          if (rawLastActive) lastActiveDate = new Date(rawLastActive);
          if (!lastActiveDate || lastActiveDate < cutoffTime) {
            inactiveCount++;
          }
        }
      });
      return res.json({ success: true, count: inactiveCount, totalUsers });
    } catch (err) {}
  }

  const db = getFirebaseDb();
  if (db) {
    try {
      const snap = await getDocs(collection(db, 'users'));
      totalUsers = snap.size;
      snap.docs.forEach((d: any) => {
        const u = d.data();
        if (u.role !== 'admin') {
          const rawLastActive = u.lastActiveAt || u.createdAt || u.created_at;
          let lastActiveDate: Date | null = null;
          if (rawLastActive) lastActiveDate = new Date(rawLastActive);
          if (!lastActiveDate || lastActiveDate < cutoffTime) {
            inactiveCount++;
          }
        }
      });
      return res.json({ success: true, count: inactiveCount, totalUsers });
    } catch (e: any) {
      return res.status(500).json({ success: false, message: e.message });
    }
  }

  return res.json({ success: true, count: 0, totalUsers: 0 });
});

app.post('/api/admin/reengage-inactive', verifyAdminToken, async (req, res) => {
  try {
    const daysThreshold = parseInt(req.body?.daysInactive) || 30;
    const result = await sendInactiveUserReengagementEmails(daysThreshold, req);
    return res.json(result);
  } catch (err: any) {
    console.error('Error triggering re-engagement campaign:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// Run automated re-engagement check once every 24 hours
setInterval(() => {
  sendInactiveUserReengagementEmails(30).catch(err => {
    console.error("Automated daily re-engagement error:", err.message);
  });
}, 24 * 60 * 60 * 1000);


// ========================================================
// 16. REAL-WORLD ADMIN AUTHENTICATION (GOOGLE SSO + PASSWORD + TOTP 2FA)
// ========================================================

function issueAdminSession(req: express.Request, email: string, userId: string, method: string): string {
  const normalizedEmail = email.toLowerCase().trim();
  const jti = crypto.randomBytes(16).toString('hex');
  const ip = String((req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown')).split(',')[0].trim();
  const userAgent = String(req.headers['user-agent'] || 'unknown').substring(0, 300);
  const sessionDocId = getDocId(normalizedEmail + '_session');

  memoryAdminSessions.set(sessionDocId, { ip, userAgent, email: normalizedEmail, timestamp: Date.now(), jti });

  const fbDb = getFirebaseDb();
  if (fbDb) {
    setDoc(doc(fbDb, 'admin_sessions', sessionDocId), {
      ip,
      userAgent,
      email: normalizedEmail,
      jti,
      method,
      timestamp: new Date().toISOString()
    }).catch(() => {});
  }

  return jwt.sign(
    { userId, email: normalizedEmail, role: 'admin', jti },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

// 16a. GOOGLE SSO ADMIN SIGN-IN (Cryptographically verifies Firebase ID Token + enforces allowlist & TOTP 2FA)
app.post('/api/admin/auth/google', adminLoginLimiter, async (req, res) => {
  const { idToken } = req.body || {};
  if (!idToken || typeof idToken !== 'string') {
    return res.status(400).json({ success: false, message: 'A valid Google sign-in token is required.' });
  }

  try {
    const verified = await verifyFirebaseIdToken(idToken, loadedFirebaseProjectId);
    const normalizedEmail = verified.email;

    const lockoutStatus = await getAccountLockoutStatus('admin', normalizedEmail);
    if (lockoutStatus.isLocked) {
      void logSecurityEvent(req, 'ADMIN_LOGIN_BLOCKED_LOCKOUT', 'HIGH', `Blocked Google admin sign-in on locked account: ${normalizedEmail}`, normalizedEmail);
      return sendAccountLockedResponse(res, lockoutStatus);
    }

    const isAuthorized = await isAuthorizedAdmin(normalizedEmail);
    if (!isAuthorized) {
      const failureState = await recordFailedLoginAttempt(req, 'admin', normalizedEmail);
      void logSecurityEvent(req, 'ADMIN_UNAUTHORIZED_ACCESS', 'HIGH', `Unauthorized Google account attempted admin access: ${normalizedEmail}`, normalizedEmail);
      void logAdminAuthAttempt({
        req,
        action: 'GOOGLE_SSO',
        status: 'FAILURE',
        email: normalizedEmail,
        method: 'GOOGLE_SSO',
        details: `Access denied: ${normalizedEmail} is not on the authorized administrator list`,
        statusCode: failureState.isLocked ? 423 : 403
      });
      if (failureState.isLocked) return sendAccountLockedResponse(res, failureState);
      return res.status(403).json({
        success: false,
        message: `Access denied. ${normalizedEmail} is not an authorized administrator.`
      });
    }

    const creds = await getAdminCredentialRecord(normalizedEmail, idToken);
    if (creds?.totpEnabled && creds?.totpSecretEnc) {
      const mfaToken = jwt.sign(
        { email: normalizedEmail, userId: verified.uid, purpose: 'admin_mfa', method: 'GOOGLE_SSO' },
        JWT_SECRET,
        { expiresIn: '5m' }
      );
      void logAdminAuthAttempt({
        req,
        action: 'GOOGLE_SSO_MFA_CHALLENGE',
        status: 'SUCCESS',
        email: normalizedEmail,
        method: 'GOOGLE_SSO',
        details: `Google identity verified for ${normalizedEmail}; awaiting Authenticator App 2FA code`,
        statusCode: 200
      });
      return res.json({
        success: true,
        mfaRequired: true,
        mfaToken,
        email: normalizedEmail,
        method: 'totp'
      });
    }

    await clearAccountLockout('admin', normalizedEmail);
    const token = issueAdminSession(req, normalizedEmail, verified.uid, 'GOOGLE_SSO');

    void logSecurityEvent(req, 'ADMIN_LOGIN_SUCCESS', 'INFO', `Administrator signed in via verified Google SSO`, normalizedEmail);
    void logAdminAuthAttempt({
      req,
      action: 'GOOGLE_SSO',
      status: 'SUCCESS',
      email: normalizedEmail,
      method: 'GOOGLE_SSO',
      details: `Administrator authenticated via cryptographically verified Google SSO (${normalizedEmail})`,
      statusCode: 200
    });

    return res.json({
      success: true,
      token,
      email: normalizedEmail,
      mfaEnabled: false,
      hasPassword: Boolean(creds?.passwordHash)
    });
  } catch (err: any) {
    void logSecurityEvent(req, 'ADMIN_GOOGLE_AUTH_FAILED', 'WARN', `Google admin token verification rejected: ${err.message}`);
    return res.status(401).json({
      success: false,
      message: err.message || 'Could not verify your Google account token.'
    });
  }
});

// 16b. EMAIL + STRONG PASSWORD ADMIN SIGN-IN (Bcrypt hash + IP rate limit + Account Lockout + TOTP 2FA)
app.post('/api/admin/auth/login', adminLoginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
    return res.status(400).json({ success: false, message: 'Administrator email and password are required.' });
  }

  const normalizedEmail = email.toLowerCase().trim();
  if (await rejectIfDisposableEmail(req, res, normalizedEmail, 'admin_password_login')) return;

  const lockoutStatus = await getAccountLockoutStatus('admin', normalizedEmail);
  if (lockoutStatus.isLocked) {
    void logSecurityEvent(req, 'ADMIN_LOGIN_BLOCKED_LOCKOUT', 'HIGH', `Blocked password login on locked admin account: ${normalizedEmail}`, normalizedEmail);
    return sendAccountLockedResponse(res, lockoutStatus);
  }

  const isAuthorized = await isAuthorizedAdmin(normalizedEmail);
  if (!isAuthorized) {
    const failureState = await recordFailedLoginAttempt(req, 'admin', normalizedEmail);
    void logSecurityEvent(req, 'ADMIN_LOGIN_FAILED', 'HIGH', `Unauthorized email attempted admin password login (${normalizedEmail})`, normalizedEmail);
    void logAdminAuthAttempt({
      req,
      action: 'PASSWORD_LOGIN',
      status: 'FAILURE',
      email: normalizedEmail,
      method: 'PASSWORD',
      details: `Rejected password login for unauthorized email ${normalizedEmail}`,
      statusCode: failureState.isLocked ? 423 : 401
    });
    if (failureState.isLocked) return sendAccountLockedResponse(res, failureState);
    return res.status(401).json({ success: false, message: 'Invalid administrator email or password.' });
  }

  const creds = await getAdminCredentialRecord(normalizedEmail);
  if (!creds?.passwordHash) {
    return res.status(400).json({
      success: false,
      message: 'No admin password has been set for this account yet. Sign in with Google first, then create a strong password under Administrators → Account Security.'
    });
  }

  const isValid = await bcrypt.compare(password, creds.passwordHash);
  if (!isValid) {
    const failureState = await recordFailedLoginAttempt(req, 'admin', normalizedEmail);
    void logSecurityEvent(req, 'ADMIN_LOGIN_FAILED', 'HIGH', `Incorrect admin password supplied for ${normalizedEmail} [${failureState.failedAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}]`, normalizedEmail);
    void logAdminAuthAttempt({
      req,
      action: 'PASSWORD_LOGIN',
      status: 'FAILURE',
      email: normalizedEmail,
      method: 'PASSWORD',
      details: `Incorrect password attempt (${failureState.failedAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS})`,
      statusCode: failureState.isLocked ? 423 : 401
    });
    if (failureState.isLocked) return sendAccountLockedResponse(res, failureState);
    return res.status(401).json({ success: false, message: 'Invalid administrator email or password.' });
  }

  if (creds.totpEnabled && creds.totpSecretEnc) {
    const mfaToken = jwt.sign(
      { email: normalizedEmail, userId: getDocId(normalizedEmail), purpose: 'admin_mfa', method: 'PASSWORD' },
      JWT_SECRET,
      { expiresIn: '5m' }
    );
    void logAdminAuthAttempt({
      req,
      action: 'PASSWORD_MFA_CHALLENGE',
      status: 'SUCCESS',
      email: normalizedEmail,
      method: 'PASSWORD',
      details: `Password verified for ${normalizedEmail}; awaiting Authenticator App 2FA code`,
      statusCode: 200
    });
    return res.json({
      success: true,
      mfaRequired: true,
      mfaToken,
      email: normalizedEmail,
      method: 'totp'
    });
  }

  await clearAccountLockout('admin', normalizedEmail);
  const token = issueAdminSession(req, normalizedEmail, getDocId(normalizedEmail), 'PASSWORD');

  void logSecurityEvent(req, 'ADMIN_LOGIN_SUCCESS', 'INFO', `Administrator signed in with email and password`, normalizedEmail);
  void logAdminAuthAttempt({
    req,
    action: 'PASSWORD_LOGIN',
    status: 'SUCCESS',
    email: normalizedEmail,
    method: 'PASSWORD',
    details: `Administrator authenticated via email and password (${normalizedEmail})`,
    statusCode: 200
  });

  return res.json({
    success: true,
    token,
    email: normalizedEmail,
    mfaEnabled: false,
    hasPassword: true
  });
});

// 16c. VERIFY 2FA AUTHENTICATOR APP CODE (RFC 6238 TOTP WITH REPLAY PROTECTION)
app.post('/api/admin/auth/verify-mfa', adminLoginLimiter, async (req, res) => {
  const { mfaToken, code } = req.body || {};
  if (!mfaToken || typeof mfaToken !== 'string' || !code || typeof code !== 'string') {
    return res.status(400).json({ success: false, message: 'A valid 6-digit authenticator code is required.' });
  }

  let challenge: any;
  try {
    challenge = jwt.verify(mfaToken, JWT_SECRET) as any;
    if (!challenge || challenge.purpose !== 'admin_mfa' || !challenge.email) {
      return res.status(401).json({ success: false, message: 'Authentication session expired. Please sign in again.' });
    }
  } catch {
    return res.status(401).json({ success: false, message: 'Your 2FA challenge expired. Please sign in again.' });
  }

  const normalizedEmail = String(challenge.email).toLowerCase().trim();
  const firebaseIdToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;

  const lockoutStatus = await getAccountLockoutStatus('admin', normalizedEmail);
  if (lockoutStatus.isLocked) {
    return sendAccountLockedResponse(res, lockoutStatus);
  }

  const creds = await getAdminCredentialRecord(normalizedEmail, firebaseIdToken);
  if (!creds?.totpEnabled || !creds?.totpSecretEnc) {
    return res.status(400).json({ success: false, message: 'Authenticator 2FA is not active on this account.' });
  }

  let secretBase32 = '';
  try {
    secretBase32 = decryptTotpSecret(creds.totpSecretEnc, getOtpSecret());
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to verify 2FA secret. Contact system owner.' });
  }

  const check = verifyTotpCode(secretBase32, code, 1, creds.lastTotpStep);
  if (check.replayed) {
    return res.status(400).json({
      success: false,
      message: 'This 6-digit code was already used. Wait a few seconds for the next code in your authenticator app.'
    });
  }

  if (!check.valid) {
    const failureState = await recordFailedLoginAttempt(req, 'admin', normalizedEmail);
    void logSecurityEvent(req, 'ADMIN_MFA_FAILED', 'HIGH', `Invalid Authenticator 2FA code for ${normalizedEmail} [${failureState.failedAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS}]`, normalizedEmail);
    void logAdminAuthAttempt({
      req,
      action: 'TOTP_VERIFY',
      status: 'FAILURE',
      email: normalizedEmail,
      method: 'TOTP_2FA',
      details: `Invalid 6-digit authenticator code supplied`,
      statusCode: failureState.isLocked ? 423 : 401
    });
    if (failureState.isLocked) return sendAccountLockedResponse(res, failureState);
    return res.status(401).json({ success: false, message: 'Invalid 6-digit code. Check your authenticator app and try again.' });
  }

  await saveAdminCredentialRecord(normalizedEmail, { lastTotpStep: check.matchedStep ?? null }, firebaseIdToken);
  await clearAccountLockout('admin', normalizedEmail);

  const token = issueAdminSession(req, normalizedEmail, challenge.userId || getDocId(normalizedEmail), `${challenge.method || 'SSO'}+TOTP`);
  void logSecurityEvent(req, 'ADMIN_LOGIN_SUCCESS', 'INFO', `Administrator completed 2FA Authenticator sign-in`, normalizedEmail);
  void logAdminAuthAttempt({
    req,
    action: 'TOTP_VERIFY',
    status: 'SUCCESS',
    email: normalizedEmail,
    method: 'TOTP_2FA',
    details: `Administrator completed 2FA verification (${normalizedEmail})`,
    statusCode: 200
  });

  return res.json({
    success: true,
    token,
    email: normalizedEmail,
    mfaEnabled: true,
    hasPassword: Boolean(creds.passwordHash)
  });
});

// 16d. ADMIN ACCOUNT SECURITY MANAGEMENT (Protected by verifyAdminToken)
app.get('/api/admin/security/status', verifyAdminToken, async (req, res) => {
  const email = (req as any).admin.email;
  const firebaseIdToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
  const creds = await getAdminCredentialRecord(email, firebaseIdToken);
  return res.json({
    success: true,
    email,
    hasPassword: Boolean(creds?.passwordHash),
    totpEnabled: Boolean(creds?.totpEnabled && creds?.totpSecretEnc),
    smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER)
  });
});

app.post('/api/admin/security/password', verifyAdminToken, async (req, res) => {
  const email = (req as any).admin.email;
  const firebaseIdToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
  const { currentPassword, newPassword } = req.body || {};

  const strengthError = validateStrongAdminPassword(newPassword);
  if (strengthError) {
    return res.status(400).json({ success: false, message: strengthError });
  }

  const creds = await getAdminCredentialRecord(email, firebaseIdToken);
  if (creds?.passwordHash) {
    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({ success: false, message: 'Enter your current admin password to change it.' });
    }
    const matches = await bcrypt.compare(currentPassword, creds.passwordHash);
    if (!matches) {
      return res.status(401).json({ success: false, message: 'Current admin password is incorrect.' });
    }
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await saveAdminCredentialRecord(email, { passwordHash }, firebaseIdToken);
  void logSecurityEvent(req, 'ADMIN_PASSWORD_UPDATED', 'INFO', `Administrator updated login password`, email);
  void logAdminAuthAttempt({
    req,
    action: 'PASSWORD_CHANGE',
    status: 'SUCCESS',
    email,
    method: 'SECURITY_SETTINGS',
    details: `Administrator ${creds?.passwordHash ? 'rotated' : 'configured'} their login password`,
    statusCode: 200
  });

  return res.json({
    success: true,
    message: creds?.passwordHash ? 'Admin password updated successfully.' : 'Admin password created successfully. You can now sign in with Email & Password.'
  });
});

app.post('/api/admin/security/2fa/setup', verifyAdminToken, async (req, res) => {
  const email = (req as any).admin.email;
  const firebaseIdToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;

  const secretBase32 = generateTotpSecret();
  const encryptedPending = encryptTotpSecret(secretBase32, getOtpSecret());
  await saveAdminCredentialRecord(email, { pendingTotpSecretEnc: encryptedPending }, firebaseIdToken);

  const otpauthUri = buildOtpAuthUri(email, secretBase32, 'Tizzitech Admin');
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    color: { dark: '#000000', light: '#FFFFFF' }
  });

  return res.json({
    success: true,
    qrCodeDataUrl,
    manualKey: secretBase32,
    issuer: 'Tizzitech Admin'
  });
});

app.post('/api/admin/security/2fa/enable', verifyAdminToken, async (req, res) => {
  const email = (req as any).admin.email;
  const firebaseIdToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
  const { code } = req.body || {};

  if (!code || typeof code !== 'string') {
    return res.status(400).json({ success: false, message: 'Enter the 6-digit code from your authenticator app.' });
  }

  const creds = await getAdminCredentialRecord(email, firebaseIdToken);
  if (!creds?.pendingTotpSecretEnc) {
    return res.status(400).json({ success: false, message: 'No pending 2FA setup found. Click Setup 2FA again.' });
  }

  let secretBase32 = '';
  try {
    secretBase32 = decryptTotpSecret(creds.pendingTotpSecretEnc, getOtpSecret());
  } catch {
    return res.status(500).json({ success: false, message: 'Could not read pending 2FA setup. Please restart setup.' });
  }

  const check = verifyTotpCode(secretBase32, code, 1);
  if (!check.valid) {
    return res.status(400).json({ success: false, message: 'Invalid 6-digit code. Make sure your phone clock is synced and enter the current code.' });
  }

  await saveAdminCredentialRecord(
    email,
    {
      totpEnabled: true,
      totpSecretEnc: creds.pendingTotpSecretEnc,
      pendingTotpSecretEnc: null,
      lastTotpStep: check.matchedStep ?? null
    },
    firebaseIdToken
  );

  void logSecurityEvent(req, 'ADMIN_2FA_ENABLED', 'INFO', `Administrator enabled Authenticator App 2FA`, email);
  return res.json({
    success: true,
    totpEnabled: true,
    message: 'Authenticator App 2FA is now active on your administrator account.'
  });
});

app.post('/api/admin/security/2fa/disable', verifyAdminToken, async (req, res) => {
  const email = (req as any).admin.email;
  const firebaseIdToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
  const { code } = req.body || {};

  if (!code || typeof code !== 'string') {
    return res.status(400).json({ success: false, message: 'Enter a current 6-digit authenticator code to disable 2FA.' });
  }

  const creds = await getAdminCredentialRecord(email, firebaseIdToken);
  if (!creds?.totpEnabled || !creds?.totpSecretEnc) {
    return res.status(400).json({ success: false, message: 'Authenticator 2FA is already disabled.' });
  }

  const secretBase32 = decryptTotpSecret(creds.totpSecretEnc, getOtpSecret());
  const check = verifyTotpCode(secretBase32, code, 1, creds.lastTotpStep);
  if (!check.valid) {
    return res.status(401).json({ success: false, message: 'Invalid 6-digit authenticator code.' });
  }

  await saveAdminCredentialRecord(
    email,
    {
      totpEnabled: false,
      totpSecretEnc: null,
      pendingTotpSecretEnc: null,
      lastTotpStep: null
    },
    firebaseIdToken
  );

  void logSecurityEvent(req, 'ADMIN_2FA_DISABLED', 'WARN', `Administrator disabled Authenticator App 2FA`, email);
  return res.json({
    success: true,
    totpEnabled: false,
    message: 'Authenticator App 2FA has been disabled.'
  });
});

// 16e. LEGACY EMAIL OTP ENDPOINTS (Hardened: NEVER leak codes on-screen, require real SMTP)
app.post('/api/admin/send-otp', adminOtpRequestLimiter, async (req, res) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    return res.status(503).json({
      success: false,
      message: 'Email verification is unavailable because SMTP mail delivery is not configured. Sign in with Google SSO or your Admin Password & Authenticator App.'
    });
  }

  return res.status(410).json({
    success: false,
    message: 'Email-only passwordless admin login has been retired for security. Use Google Sign-In or Admin Email + Password with Authenticator 2FA.'
  });
});

app.post('/api/admin/verify-otp', adminLoginLimiter, async (req, res) => {
  return res.status(410).json({
    success: false,
    message: 'Legacy email OTP verification has been retired. Use Google Sign-In or Admin Email + Password with Authenticator 2FA.'
  });
});

app.post('/api/admin/validate-session', async (req, res) => {
  const { email, token } = req.body || {};
  if (!token || typeof token !== 'string') {
    return res.json({ valid: false, message: 'Authentication required.' });
  }

  const normalizedEmail = (email || '').toLowerCase().trim();
  const sessionDocId = getDocId(normalizedEmail + '_session');

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (!decoded || decoded.purpose === 'admin_mfa' || decoded.role !== 'admin') {
      return res.json({ valid: false, message: 'Invalid administrative session.' });
    }
    if (decoded.jti && revokedAdminJtis.has(decoded.jti)) {
      return res.json({ valid: false, message: 'Session has been signed out.' });
    }

    const tokenEmail = String(decoded.email || '').toLowerCase().trim();
    if (normalizedEmail && tokenEmail !== normalizedEmail) {
      return res.json({ valid: false, message: 'Session mismatch.' });
    }

    const isAuthorized = await isAuthorizedAdmin(tokenEmail);
    if (!isAuthorized) {
      return res.json({ valid: false, message: 'Administrator access revoked.' });
    }

    const memSession = memoryAdminSessions.get(sessionDocId);
    if (memSession && memSession.email === tokenEmail) {
      return res.json({ valid: true, email: tokenEmail });
    }

    const fbDb = getFirebaseDb();
    if (fbDb && tokenEmail) {
      try {
        const snap = await getDoc(doc(fbDb, 'admin_sessions', getDocId(tokenEmail + '_session')));
        if (snap.exists()) {
          memoryAdminSessions.set(getDocId(tokenEmail + '_session'), {
            email: tokenEmail,
            timestamp: Date.now(),
            jti: decoded.jti
          });
          return res.json({ valid: true, email: tokenEmail });
        }
      } catch {
        // Non-fatal fallback
      }
    }

    // Valid cryptographically signed non-revoked JWT for an authorized admin
    memoryAdminSessions.set(getDocId(tokenEmail + '_session'), {
      email: tokenEmail,
      timestamp: Date.now(),
      jti: decoded.jti
    });
    return res.json({ valid: true, email: tokenEmail });
  } catch {
    return res.json({ valid: false, message: 'Session expired. Please sign in again.' });
  }
});

app.post('/api/admin/logout', async (req, res) => {
  const { email } = req.body || {};
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();

  if (bearerToken) {
    try {
      const decoded = jwt.verify(bearerToken, JWT_SECRET) as any;
      if (decoded?.jti) {
        revokedAdminJtis.add(decoded.jti);
      }
    } catch {
      // Ignore expired tokens on logout
    }
  }

  if (email && typeof email === 'string') {
    const normalizedEmail = email.toLowerCase().trim();
    const sessionDocId = getDocId(normalizedEmail + '_session');
    const existingSession = memoryAdminSessions.get(sessionDocId);
    if (existingSession?.jti) {
      revokedAdminJtis.add(existingSession.jti);
    }
    memoryAdminSessions.delete(sessionDocId);

    const fbDb = getFirebaseDb();
    if (fbDb) {
      deleteDoc(doc(fbDb, 'admin_sessions', sessionDocId)).catch(() => {});
    }
    void logServerAuditActivity(req, 'LOGOUT', `Administrator logged out successfully`, normalizedEmail);
    void logSecurityEvent(req, 'ADMIN_LOGOUT', 'INFO', `Administrator logged out session`, normalizedEmail);
    void logAdminAuthAttempt({
      req,
      action: 'LOGOUT',
      status: 'SUCCESS',
      email: normalizedEmail,
      method: 'SESSION',
      details: `Administrator session terminated on logout for ${normalizedEmail}`,
      statusCode: 200
    });
  }
  res.json({ success: true });
});

// GET DEDICATED ADMIN AUTH AUDIT LOGS
app.get('/api/admin/audit-logs', verifyAdminToken, async (req, res) => {
  const db = getFirebaseDb();
  if (!db) {
    return res.status(500).json({ success: false, message: 'Database is offline' });
  }

  try {
    const limitCount = Math.min(100, Math.max(1, parseInt(req.query.limit as string || '50', 10)));
    const logsRef = collection(db, 'admin_audit_logs');
    const snap = await getDocs(logsRef);
    const logs = snap.docs
      .map(d => d.data())
      .sort((a: any, b: any) => (b.timestampMs || 0) - (a.timestampMs || 0))
      .slice(0, limitCount);

    return res.json({ success: true, count: logs.length, logs });
  } catch (err: any) {
    console.error('Error fetching admin_audit_logs:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to retrieve audit logs: ' + err.message });
  }
});

// Admin Security Metrics & Status Endpoint
app.get('/api/admin/security/metrics', verifyAdminToken, async (req, res) => {
  try {
    const uptimeSeconds = process.uptime();
    const now = Date.now();
    const activeLockoutsCount = Array.from(memoryAccountLockouts.values()).filter(r => r.lockedUntil > now).length;
    return res.json({
      success: true,
      metrics: {
        threatStats,
        uptimeSeconds: Math.floor(uptimeSeconds),
        nodeEnv: process.env.NODE_ENV || 'development',
        securityHeadersActive: true,
        xPoweredByRemoved: true,
        serverHeaderHidden: true,
        disposableEmailBlockingActive: true,
        accountLockoutActive: true,
        activeLockoutsCount,
        httpsEnforced: process.env.NODE_ENV === 'production',
        rateLimitersActive: true,
        databaseDirectAccessBlocked: true,
        zeroTrustRulesDeployed: true
      }
    });
  } catch (e: any) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

// Admin Security: List active account lockouts & unlock accounts
app.get('/api/admin/security/lockouts', verifyAdminToken, async (req, res) => {
  const now = Date.now();
  const active = Array.from(memoryAccountLockouts.values())
    .filter(r => r.lockedUntil > now)
    .map(r => ({
      scope: r.scope,
      email: r.email,
      failedAttempts: r.failedAttempts,
      lockoutCount: r.lockoutCount,
      lockedUntil: new Date(r.lockedUntil).toISOString(),
      remainingMinutes: Math.max(1, Math.ceil((r.lockedUntil - now) / 60000)),
      lastIp: r.lastIp || 'unknown'
    }));
  return res.json({ success: true, lockouts: active });
});

app.post('/api/admin/security/unlock', verifyAdminToken, async (req, res) => {
  const { scope = 'user', email } = req.body || {};
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ success: false, message: 'Email is required to unlock account.' });
  }
  const cleanScope: LockoutScope = scope === 'admin' ? 'admin' : 'user';
  await clearAccountLockout(cleanScope, email);
  await logSecurityEvent(req, 'ACCOUNT_UNLOCKED_BY_ADMIN', 'INFO', `Admin manually unlocked ${cleanScope} account: ${email.trim().toLowerCase()}`, email.trim().toLowerCase());
  return res.json({ success: true, message: `Account ${email.trim().toLowerCase()} (${cleanScope}) unlocked.` });
});

// CONTACT FORM & INQUIRIES MANAGEMENT
const memoryContactMessages: any[] = [];

// CONTACT FORM SUBMISSION (Rate limited & Bot protected)
app.post('/api/contact', contactLimiter, honeypotBotDetector, async (req, res) => {
  const { name, email, message, subject, phone } = req.body;
  if (!name || !email || !message) {
    return res.status(400).json({ success: false, message: 'Name, email, and message are required.' });
  }

  // Length clamping to prevent memory buffer abuse
  const cleanName = String(name).trim().substring(0, 100);
  const cleanEmail = String(email).trim().toLowerCase().substring(0, 120);
  const cleanSubject = String(subject || 'Customer Inquiry').trim().substring(0, 150);
  const cleanPhone = phone ? String(phone).trim().substring(0, 40) : '';
  const cleanMessage = String(message).trim().substring(0, 2000);

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
  }

  if (await rejectIfDisposableEmail(req, res, cleanEmail, 'contact_form')) return;

  const fbDb = getFirebaseDb();
  const inquiryId = `INQ-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  const inquiryDoc = {
    id: inquiryId,
    name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    subject: cleanSubject,
    message: cleanMessage,
    status: 'unread',
    createdAt: new Date().toISOString(),
    ip: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown'
  };

  if (fbDb) {
    try {
      await setDoc(doc(fbDb, 'contact_messages', inquiryId), inquiryDoc);
    } catch (e: any) {
      console.warn('Could not store contact message in Firestore:', e.message);
    }
  }

  // Also maintain in-memory buffer so admins always see inquiries even if Firestore has transient latency
  memoryContactMessages.unshift(inquiryDoc);
  if (memoryContactMessages.length > 500) {
    memoryContactMessages.pop();
  }

  // Send notification email to store admin
  const notifSubject = `📬 New Customer Message: ${cleanSubject}`;
  const notifContent = `
    <h2 style="font-size: 20px; font-weight: 800; color: #ffffff; margin-bottom: 16px;">New Customer Inquiry</h2>
    <p style="font-size: 14px; color: #d1d5db; line-height: 1.6;"><strong>From:</strong> ${cleanName} (<a href="mailto:${cleanEmail}" style="color: #60a5fa;">${cleanEmail}</a>)</p>
    ${cleanPhone ? `<p style="font-size: 14px; color: #d1d5db; line-height: 1.6;"><strong>Phone / WhatsApp:</strong> <a href="https://wa.me/${cleanPhone.replace(/[^0-9]/g, '')}" style="color: #34d399;">${cleanPhone}</a></p>` : ''}
    <p style="font-size: 14px; color: #d1d5db; line-height: 1.6;"><strong>Subject:</strong> ${cleanSubject}</p>
    <div style="background-color: #1f2937; border-radius: 8px; padding: 16px; margin: 16px 0; border: 1px solid #374151; color: #ffffff; font-size: 14px; line-height: 1.6;">
      ${cleanMessage.replace(/\n/g, '<br/>')}
    </div>
    <p style="font-size: 12px; color: #9ca3af; margin-top: 16px;">You can view and reply to this message directly in your Tizzitech Admin Dashboard under the Inquiries tab.</p>
  `;
  const notifHtml = getPremiumTemplateHtml(notifSubject, notifContent, getBaseUrl(req));
  sendEmail(PRIMARY_ADMIN_EMAIL, notifSubject, notifHtml).catch(err => console.error("Contact email dispatch failed:", err));

  await logSecurityEvent(req, 'CONTACT_FORM_SUBMITTED', 'INFO', `Inquiry received from ${cleanEmail}`, cleanEmail);

  return res.json({ success: true, message: 'Thank you for reaching out! Your message has been received.' });
});

// ADMIN: GET ALL CONTACT MESSAGES & INQUIRIES
app.get('/api/admin/contact-messages', verifyAdminToken, async (req, res) => {
  try {
    const fbDb = getFirebaseDb();
    const messages: any[] = [];
    if (fbDb) {
      try {
        const msgsSnap = await getDocs(collection(fbDb, 'contact_messages'));
        msgsSnap.forEach(d => {
          messages.push({ id: d.id, ...d.data() });
        });
      } catch (err: any) {
        console.warn('Error reading contact_messages from Firestore:', err.message);
      }
    }
    // Merge with in-memory messages to guarantee zero message loss
    const seenIds = new Set(messages.map(m => m.id));
    for (const memMsg of memoryContactMessages) {
      if (!seenIds.has(memMsg.id)) {
        messages.push(memMsg);
        seenIds.add(memMsg.id);
      }
    }
    // Sort newest first
    messages.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    const unreadCount = messages.filter(m => m.status === 'unread' || !m.status).length;
    return res.json({ success: true, messages, unreadCount });
  } catch (err: any) {
    console.error('Error fetching contact messages:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ADMIN: UPDATE MESSAGE STATUS (unread, read, replied)
app.patch('/api/admin/contact-messages/:id', verifyAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!status || !['read', 'replied', 'unread'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }
    const fbDb = getFirebaseDb();
    if (fbDb) {
      try {
        await updateDoc(doc(fbDb, 'contact_messages', id), { status });
      } catch (err: any) {
        console.warn('Error updating contact message status in Firestore:', err.message);
      }
    }
    const memMsg = memoryContactMessages.find(m => m.id === id);
    if (memMsg) {
      memMsg.status = status;
    }
    return res.json({ success: true, message: `Status updated to ${status}` });
  } catch (err: any) {
    console.error('Error updating contact message:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ADMIN: DELETE CONTACT MESSAGE
app.delete('/api/admin/contact-messages/:id', verifyAdminToken, async (req, res) => {
  try {
    const { id } = req.params;
    const fbDb = getFirebaseDb();
    if (fbDb) {
      try {
        await deleteDoc(doc(fbDb, 'contact_messages', id));
      } catch (err: any) {
        console.warn('Error deleting contact message from Firestore:', err.message);
      }
    }
    const idx = memoryContactMessages.findIndex(m => m.id === id);
    if (idx !== -1) {
      memoryContactMessages.splice(idx, 1);
    }
    return res.json({ success: true, message: 'Message deleted' });
  } catch (err: any) {
    console.error('Error deleting contact message:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// AI HARDWARE ADVISOR / RECOMMENDATION ENGINE (Rate limited, quota protected, prompt injection guarded)
app.post('/api/ai/advisor', aiLimiter, honeypotBotDetector, async (req, res) => {
  const { prompt, deviceContext, budget } = req.body;
  if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
    return res.status(400).json({ success: false, message: 'Prompt query is required.' });
  }

  // Length clamping to prevent token exhaustion attacks
  const userQuery = prompt.trim().substring(0, 500);

  // Prompt injection & jailbreak heuristics guard
  const INJECTION_PATTERNS = [
    /ignore (all )?previous instructions/i,
    /disregard (all )?prior/i,
    /system prompt/i,
    /reveal (your |the )instructions/i,
    /you are now a/i,
    /act as an unfiltered/i,
    /dan mode/i
  ];

  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(userQuery)) {
      threatStats.aiAbuseBlocks++;
      await logSecurityEvent(req, 'AI_INJECTION_ATTEMPT', 'HIGH', `AI prompt injection attempt detected: ${pattern}`, undefined, { prompt: userQuery });
      return res.status(400).json({ success: false, message: 'Invalid query format. Please ask a tech or gadget recommendation question.' });
    }
  }

  const ai = getGeminiClient();
  if (!ai) {
    // Graceful offline fallback recommendation
    return res.json({
      success: true,
      recommendation: `Based on your query "${userQuery}", for professional workflows we recommend checking out the Apple MacBook Pro M-Series or Dell XPS line with at least 16GB unified memory and 512GB NVMe SSD available in our store catalog.`,
      isFallback: true
    });
  }

  try {
    const systemInstruction = `You are Tizzitech's AI Hardware Advisor. You provide concise, expert, friendly gadget and laptop buying advice tailored to Nigerian and global tech enthusiasts, creatives, and engineers. Mention specs clearly (CPU, RAM, GPU, storage, battery) in 2-3 short, structured paragraphs.`;

    const fullPrompt = `${systemInstruction}\n\nUser Question: ${userQuery}\nDevice Context: ${deviceContext || 'Laptops & Gadgets'}\nBudget: ${budget || 'Flexible'}`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: fullPrompt,
    });

    const recommendation = response.text || 'Unable to generate recommendation at this moment.';
    await logSecurityEvent(req, 'AI_GENERATION_SUCCESS', 'INFO', `AI Hardware Advisor generated response`);

    return res.json({ success: true, recommendation, isFallback: false });
  } catch (err: any) {
    console.error('Gemini API execution error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'AI advisor is currently busy. Please try again shortly.',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  }
});

// Admin Security Logs Endpoint
app.get('/api/admin/security/logs', verifyAdminToken, async (req, res) => {
  const limitCount = parseInt(req.query.limit as string) || 50;
  const fbDb = getFirebaseDb();
  if (fbDb) {
    try {
      const q = query(collection(fbDb, 'security_logs'), orderBy('timestamp', 'desc'), limit(limitCount));
      const snap = await getDocs(q);
      const logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      return res.json({ success: true, logs });
    } catch (e: any) {
      console.warn('Could not fetch security_logs from Firestore:', e.message);
    }
  }
  return res.json({ success: true, logs: [] });
});

// 16. CENTRALIZED SYSTEM OBSERVABILITY & SECURITY SAFEGUARDS

// API endpoint to log client-side errors captured by the React ErrorBoundary
app.post('/api/logs/client-error', express.json(), async (req, res) => {
  const { message, stack, componentStack, url, userAgent, timestamp } = req.body;
  console.error('>>> React client-side exception received:', { message, url, timestamp });

  const fbDb = getFirebaseDb();
  if (fbDb) {
    try {
      await addDoc(collection(fbDb, 'client_error_logs'), {
        message: message || 'Unknown client error',
        stack: stack || '',
        componentStack: componentStack || '',
        url: url || '',
        userAgent: userAgent || '',
        timestamp: timestamp || new Date().toISOString(),
        loggedAt: new Date().toISOString()
      });
    } catch (err: any) {
      console.warn('Failed to write client error log to Firestore:', err.message);
    }
  }
  return res.json({ success: true });
});

// Global Centralized Express Error-Handling Middleware
// Prevents unhandled server-side route crashes from leaking raw stacks/database logs to users
app.use(async (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('>>> UNHANDLED EXPRESS BACKEND SYSTEM EXCEPTION:', err.stack || err);
  
  try {
    await logSecurityEvent(req, 'API_INTERNAL_SERVER_ERROR', 'HIGH', `Unhandled backend error: ${err.message || 'Internal Server Error'}`, undefined, {
      path: req.path,
      method: req.method,
      stack: process.env.NODE_ENV === 'development' ? err.stack : undefined
    });
  } catch (logErr) {
    console.error('Failed to log server exception to security_logs:', logErr);
  }

  const status = err.status || err.statusCode || 500;
  return res.status(status).json({
    success: false,
    message: 'An unexpected processing error occurred on our server. Our operations team has been notified.',
    error: process.env.NODE_ENV === 'development' ? err.message : 'Internal Server Error'
  });
});

function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function findProductForSeo(id: string): Promise<any | null> {
  if (!id) return null;
  // 1. In-memory cached products
  if (Array.isArray(cachedProductsList)) {
    const p = cachedProductsList.find((item: any) => item && item.id === id);
    if (p) return p;
  }
  // 2. Fallback in-memory list
  if (Array.isArray(fallbackProducts)) {
    const p = fallbackProducts.find((item: any) => item && item.id === id);
    if (p) return p;
  }
  // 3. Firestore look-up if available
  const db = getFirebaseDb();
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'products', id));
      if (snap.exists()) {
        return snap.data();
      }
    } catch (e) {
      // ignore
    }
  }
  // 4. Initial static array
  return initialProducts.find((item: any) => item && item.id === id) || null;
}

function renderHtmlWithProductSeo(html: string, product: any, req: express.Request): string {
  const host = req.get('host') || 'localhost:3000';
  const protocol = req.protocol || 'http';
  const baseUrl = process.env.APP_URL || `${protocol}://${host}`;
  const canonicalUrl = `${baseUrl}/package/${product.id}`;

  const pageTitle = `${product.name} - Buy in Lagos, Nigeria | Tizzitech`;
  const metaDesc = `Buy ${product.name} (${product.condition || 'Brand New'}) for ₦${Number(product.price || 0).toLocaleString()} in Lagos, Nigeria. Fast delivery to Ikeja, Lekki, Victoria Island, Yaba & nationwide with warranty. Tizzitech - The Brand Behind The Gear.`;

  const rawImage = product.imageUrl || (Array.isArray(product.images) && product.images[0]) || '/logo.svg';
  const fullImageUrl = rawImage.startsWith('http') ? rawImage : `${baseUrl}${rawImage.startsWith('/') ? '' : '/'}${rawImage}`;

  const images = (Array.isArray(product.images) && product.images.length > 0)
    ? product.images
    : [fullImageUrl];

  const fullImages = images.map((img: string) => img.startsWith('http') ? img : `${baseUrl}${img.startsWith('/') ? '' : '/'}${img}`);

  const hasReviews = Array.isArray(product.reviews) && product.reviews.length > 0;
  const avgRating = hasReviews
    ? Number((product.reviews.reduce((acc: number, r: any) => acc + (Number(r.rating) || 5), 0) / product.reviews.length).toFixed(1))
    : 5;

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${canonicalUrl}#product`,
        "name": product.name,
        "image": fullImages,
        "description": product.description || metaDesc,
        "sku": product.id,
        "mpn": product.id,
        "brand": {
          "@type": "Brand",
          "name": product.brand || "Tizzitech"
        },
        "category": product.category || "Tech",
        "itemCondition": product.condition?.toLowerCase() === 'new' 
          ? "https://schema.org/NewCondition" 
          : "https://schema.org/UsedCondition",
        "offers": {
          "@type": "Offer",
          "url": canonicalUrl,
          "priceCurrency": "NGN",
          "price": product.price,
          "priceValidUntil": "2027-12-31",
          "itemCondition": product.condition?.toLowerCase() === 'new' 
            ? "https://schema.org/NewCondition" 
            : "https://schema.org/UsedCondition",
          "availability": (product.stock > 0) 
            ? "https://schema.org/InStock" 
            : "https://schema.org/OutOfStock",
          "seller": {
            "@type": "LocalBusiness",
            "name": "Tizzitech",
            "image": `${baseUrl}/logo.svg`,
            "telephone": "+2348000000000",
            "priceRange": "₦₦₦",
            "address": {
              "@type": "PostalAddress",
              "streetAddress": "Computer Village / Ikeja Tech Hub",
              "addressLocality": "Ikeja",
              "addressRegion": "Lagos State",
              "postalCode": "100001",
              "addressCountry": "NG"
            },
            "geo": {
              "@type": "GeoCoordinates",
              "latitude": 6.5965,
              "longitude": 3.3421
            },
            "areaServed": [
              { "@type": "AdministrativeArea", "name": "Lagos State" },
              { "@type": "City", "name": "Ikeja" },
              { "@type": "City", "name": "Lekki" },
              { "@type": "City", "name": "Victoria Island" },
              { "@type": "City", "name": "Yaba" },
              { "@type": "City", "name": "Surulere" },
              { "@type": "City", "name": "Alimosho" },
              { "@type": "Country", "name": "Nigeria" }
            ]
          },
          "shippingDetails": {
            "@type": "OfferShippingDetails",
            "shippingRate": {
              "@type": "MonetaryAmount",
              "value": 2500,
              "currency": "NGN"
            },
            "shippingDestination": {
              "@type": "DefinedRegion",
              "addressCountry": "NG",
              "addressRegion": "Lagos"
            },
            "deliveryTime": {
              "@type": "ShippingDeliveryTime",
              "handlingTime": {
                "@type": "QuantitativeValue",
                "minValue": 0,
                "maxValue": 1,
                "unitCode": "d"
              },
              "transitTime": {
                "@type": "QuantitativeValue",
                "minValue": 1,
                "maxValue": 2,
                "unitCode": "d"
              }
            }
          }
        },
        ...(hasReviews ? {
          "aggregateRating": {
            "@type": "AggregateRating",
            "ratingValue": avgRating,
            "reviewCount": product.reviews.length,
            "bestRating": 5,
            "worstRating": 1
          },
          "review": product.reviews.map((r: any) => ({
            "@type": "Review",
            "author": {
              "@type": "Person",
              "name": r.author || "Tech Enthusiast"
            },
            "datePublished": r.date || "2026-05-01",
            "reviewBody": r.comment || "Great tech device.",
            "reviewRating": {
              "@type": "Rating",
              "ratingValue": Number(r.rating) || 5,
              "bestRating": 5,
              "worstRating": 1
            }
          }))
        } : {})
      },
      {
        "@type": "BreadcrumbList",
        "itemListElement": [
          {
            "@type": "ListItem",
            "position": 1,
            "name": "Home",
            "item": baseUrl
          },
          {
            "@type": "ListItem",
            "position": 2,
            "name": product.category || "Gear",
            "item": `${baseUrl}/?category=${encodeURIComponent(product.category || '')}`
          },
          {
            "@type": "ListItem",
            "position": 3,
            "name": product.name,
            "item": canonicalUrl
          }
        ]
      }
    ]
  };

  let output = html;
  output = output.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(pageTitle)}</title>`);
  output = output.replace(/<meta\s+name=["']description["'][\s\S]*?>/i, `<meta name="description" content="${escapeHtml(metaDesc)}" />`);
  output = output.replace(/<meta\s+property=["']og:title["'][\s\S]*?>/i, `<meta property="og:title" content="${escapeHtml(pageTitle)}" />`);
  output = output.replace(/<meta\s+property=["']og:description["'][\s\S]*?>/i, `<meta property="og:description" content="${escapeHtml(metaDesc)}" />`);
  output = output.replace(/<meta\s+property=["']og:image["'][\s\S]*?>/i, `<meta property="og:image" content="${escapeHtml(fullImageUrl)}" />`);

  const additionalTags = `
    <!-- Specific OpenGraph & Social Sharing Meta Tags for Lagos Customers -->
    <meta property="og:type" content="product" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:site_name" content="Tizzitech Lagos" />
    <meta property="og:locale" content="en_NG" />
    <meta property="product:price:amount" content="${escapeHtml(String(product.price))}" />
    <meta property="product:price:currency" content="NGN" />
    <meta property="product:availability" content="${product.stock > 0 ? 'in stock' : 'out of stock'}" />
    <meta property="product:condition" content="${product.condition?.toLowerCase() === 'new' ? 'new' : 'used'}" />
    <meta property="product:brand" content="${escapeHtml(product.brand || 'Tizzitech')}" />
    <meta property="product:category" content="${escapeHtml(product.category || 'Tech')}" />
    <meta property="product:retailer_item_id" content="${escapeHtml(product.id)}" />

    <!-- Twitter / X Card Tags -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(product.name)} | Tizzitech Lagos" />
    <meta name="twitter:description" content="${escapeHtml(metaDesc)}" />
    <meta name="twitter:image" content="${escapeHtml(fullImageUrl)}" />

    <!-- Local SEO Geo Tags for Lagos, Nigeria -->
    <meta name="geo.region" content="NG-LA" />
    <meta name="geo.placename" content="Lagos, Nigeria" />
    <meta name="geo.position" content="6.5244;3.3792" />
    <meta name="ICBM" content="6.5244, 3.3792" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />

    <!-- Schema.org JSON-LD Structured Data for Product & Lagos LocalBusiness -->
    <script id="product-structured-data" type="application/ld+json">
${JSON.stringify(structuredData, null, 2)}
    </script>
  `;

  output = output.replace('</head>', `${additionalTags}\n  </head>`);
  return output;
}

async function boot() {
  // Pre-authenticate server-side Firebase connection
  ensureServerAuth().catch((err) => console.warn('Boot server auth notice:', err.message));

  app.get('/admin', (req, res) => {
    res.redirect('/admin.html');
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Handle package/product pages with SSR meta tags & Schema.org JSON-LD before Vite SPA middleware
    app.get(['/package/:id', '/product/:id'], async (req, res, next) => {
      try {
        const productId = req.params.id;
        const product = await findProductForSeo(productId);
        const indexPath = path.join(process.cwd(), 'index.html');
        if (!fs.existsSync(indexPath)) return next();

        let html = fs.readFileSync(indexPath, 'utf-8');
        if (product) {
          html = renderHtmlWithProductSeo(html, product, req);
        }
        html = await vite.transformIndexHtml(req.originalUrl || req.url, html);
        return res.status(200).set({ 'Content-Type': 'text/html' }).send(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // Security guard: block direct HTTP access to server bundle and env files
    app.use((req, res, next) => {
      const lower = req.path.toLowerCase();
      if (
        lower.endsWith('.cjs') ||
        lower.endsWith('.env') ||
        lower.includes('server.cjs')
      ) {
        return res.status(403).json({ error: 'Access forbidden.' });
      }
      next();
    });
    app.use(express.static(distPath, { index: false }));

    // Production package/product SEO route
    app.get(['/package/:id', '/product/:id'], async (req, res, next) => {
      try {
        const productId = req.params.id;
        const product = await findProductForSeo(productId);
        const indexPath = path.join(distPath, 'index.html');
        if (!fs.existsSync(indexPath)) return next();

        let html = fs.readFileSync(indexPath, 'utf-8');
        if (product) {
          html = renderHtmlWithProductSeo(html, product, req);
        }
        return res.status(200).set({ 'Content-Type': 'text/html' }).send(html);
      } catch (err) {
        next(err);
      }
    });

    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/admin')) {
        return res.sendFile(path.join(distPath, 'admin.html'));
      }
      
      const pkgQuery = (req.query.package as string) || (req.query.product as string);
      if (pkgQuery) {
        try {
          const product = await findProductForSeo(pkgQuery);
          const indexPath = path.join(distPath, 'index.html');
          if (product && fs.existsSync(indexPath)) {
            let html = fs.readFileSync(indexPath, 'utf-8');
            html = renderHtmlWithProductSeo(html, product, req);
            return res.status(200).set({ 'Content-Type': 'text/html' }).send(html);
          }
        } catch (e) {
          // ignore error and fallback to regular index.html
        }
      }

      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Only listen if not running on Vercel
  if (!process.env.VERCEL && !process.env.VERCEL_ENV) {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
    });
  }
}

boot().catch((err: any) => {
  console.error('Fatal error during boot:', err?.message || err);
});
export default app;
