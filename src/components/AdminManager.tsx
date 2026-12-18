import React, { useState, useEffect } from 'react';
import { collection, getDocs, deleteDoc, doc, query, where, setDoc } from 'firebase/firestore';
import { db, auth, logAuditActivity } from '../firebase';
import {
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Plus,
  Mail,
  Lock,
  Smartphone,
  Eye,
  EyeOff,
  CheckCircle2,
  Copy,
  RefreshCw,
} from 'lucide-react';

interface Admin {
  id: string;
  email: string;
  addedAt: string;
}

interface SecurityStatus {
  email: string;
  hasPassword: boolean;
  totpEnabled: boolean;
  smtpConfigured: boolean;
}

export function AdminManager() {
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [loading, setLoading] = useState(true);
  const [newEmail, setNewEmail] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Personal Account Security State (Password + Authenticator App 2FA)
  const [secStatus, setSecStatus] = useState<SecurityStatus | null>(null);
  const [secLoading, setSecLoading] = useState(true);
  const [secError, setSecError] = useState('');
  const [secSuccess, setSecSuccess] = useState('');

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // 2FA TOTP setup state
  const [setupQr, setSetupQr] = useState('');
  const [setupManualKey, setSetupManualKey] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [busy2fa, setBusy2fa] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const token = sessionStorage.getItem('tizzitech_admin_token') || '';
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    try {
      const fbToken = await auth.currentUser?.getIdToken();
      if (fbToken) {
        headers['X-Firebase-Id-Token'] = fbToken;
      }
    } catch {
      // Optional header
    }
    return headers;
  };

  useEffect(() => {
    fetchAdmins();
    fetchSecurityStatus();
  }, []);

  const fetchSecurityStatus = async () => {
    try {
      setSecLoading(true);
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/status', { headers });
      const data = await res.json();
      if (res.ok && data.success) {
        setSecStatus({
          email: data.email,
          hasPassword: Boolean(data.hasPassword),
          totpEnabled: Boolean(data.totpEnabled),
          smtpConfigured: Boolean(data.smtpConfigured),
        });
      }
    } catch {
      // Non-fatal
    } finally {
      setSecLoading(false);
    }
  };

  const fetchAdmins = async () => {
    try {
      setLoading(true);
      const snapshot = await getDocs(collection(db, 'admins'));
      const adminList: Admin[] = [];
      snapshot.forEach(d => {
        adminList.push({ id: d.id, ...d.data() } as Admin);
      });
      setAdmins(adminList);
    } catch (err: any) {
      setError(err.message || 'Failed to load admins');
    } finally {
      setLoading(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecError('');
    setSecSuccess('');

    if (newPassword !== confirmPassword) {
      setSecError('New password and confirmation do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/password', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          currentPassword: secStatus?.hasPassword ? currentPassword : undefined,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to save admin password.');
      }

      setSecSuccess(data.message || 'Admin password updated.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      fetchSecurityStatus();
    } catch (err: any) {
      setSecError(err.message || 'Failed to save admin password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleStart2faSetup = async () => {
    setSecError('');
    setSecSuccess('');
    setBusy2fa(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/2fa/setup', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to initialize 2FA setup.');
      }
      setSetupQr(data.qrCodeDataUrl);
      setSetupManualKey(data.manualKey);
      setTotpCode('');
    } catch (err: any) {
      setSecError(err.message || 'Could not start Authenticator setup.');
    } finally {
      setBusy2fa(false);
    }
  };

  const handleConfirm2faEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totpCode.trim().length !== 6) return;
    setSecError('');
    setSecSuccess('');
    setBusy2fa(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/2fa/enable', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: totpCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Could not verify 6-digit authenticator code.');
      }
      setSecSuccess(data.message || 'Authenticator App 2FA enabled.');
      setSetupQr('');
      setSetupManualKey('');
      setTotpCode('');
      fetchSecurityStatus();
    } catch (err: any) {
      setSecError(err.message || 'Failed to enable 2FA.');
    } finally {
      setBusy2fa(false);
    }
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disableCode.trim().length !== 6) return;
    setSecError('');
    setSecSuccess('');
    setBusy2fa(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/security/2fa/disable', {
        method: 'POST',
        headers,
        body: JSON.stringify({ code: disableCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Invalid 6-digit code.');
      }
      setSecSuccess(data.message || 'Authenticator App 2FA disabled.');
      setDisableCode('');
      setShowDisableForm(false);
      fetchSecurityStatus();
    } catch (err: any) {
      setSecError(err.message || 'Failed to disable 2FA.');
    } finally {
      setBusy2fa(false);
    }
  };

  const handleCopyManualKey = () => {
    if (!setupManualKey) return;
    navigator.clipboard.writeText(setupManualKey).then(() => {
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    }).catch(() => {});
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setError('');
    setSuccess('');

    try {
      const emailToAdd = newEmail.trim().toLowerCase();
      const q = query(collection(db, 'admins'), where('email', '==', emailToAdd));
      const snap = await getDocs(q);
      if (!snap.empty) {
        setError('Admin already exists.');
        return;
      }

      const docId = emailToAdd.replace(/[^a-zA-Z0-9_-]/g, '_');
      await setDoc(doc(db, 'admins', docId), {
        email: emailToAdd,
        addedAt: new Date().toISOString()
      });

      logAuditActivity('ADMIN_ADD', `Added administrator: ${emailToAdd}`, auth.currentUser?.email || secStatus?.email || 'admin');
      setSuccess('Admin added successfully.');
      setNewEmail('');
      fetchAdmins();
    } catch (err: any) {
      setError(err.message || 'Failed to add admin');
    }
  };

  const handleRemove = async (id: string) => {
    if (!window.confirm('Are you sure you want to remove this admin?')) return;
    try {
      await deleteDoc(doc(db, 'admins', id));
      logAuditActivity('ADMIN_REMOVE', `Removed administrator: ${id}`, auth.currentUser?.email || secStatus?.email || 'admin');
      setAdmins(admins.filter(a => a.id !== id));
      setSuccess('Admin removed.');
    } catch (err: any) {
      setError(err.message || 'Failed to remove admin');
    }
  };

  const pwChecks = {
    length: newPassword.length >= 10,
    upper: /[A-Z]/.test(newPassword),
    lower: /[a-z]/.test(newPassword),
    number: /[0-9]/.test(newPassword),
    symbol: /[^A-Za-z0-9]/.test(newPassword),
  };

  return (
    <div className="space-y-8">
      {/* ACCOUNT SECURITY: AUTHENTICATOR 2FA + STRONG PASSWORD */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-neutral-800 bg-neutral-950/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-500" />
              Account Security &amp; Two-Factor Authentication
            </h2>
            <p className="text-sm text-neutral-400 mt-1">
              Protect <span className="text-white font-mono text-xs">{secStatus?.email || 'your admin account'}</span> with an Authenticator App (Google Authenticator, Authy, Microsoft Authenticator) and a strong personal password.
            </p>
          </div>
          {!secLoading && secStatus && (
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className={`px-3 py-1 rounded-md border ${secStatus.totpEnabled ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-amber-500/10 border-amber-500/30 text-amber-400'}`}>
                2FA: {secStatus.totpEnabled ? 'Enabled' : 'Not Set'}
              </span>
              <span className={`px-3 py-1 rounded-md border ${secStatus.hasPassword ? 'bg-blue-500/10 border-blue-500/30 text-blue-400' : 'bg-neutral-800 border-neutral-700 text-neutral-400'}`}>
                Password: {secStatus.hasPassword ? 'Configured' : 'Google SSO Only'}
              </span>
            </div>
          )}
        </div>

        <div className="p-6 space-y-6">
          {secError && (
            <div className="bg-red-500/10 border border-red-500/40 text-red-400 px-4 py-3 rounded-lg text-sm flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{secError}</span>
            </div>
          )}
          {secSuccess && (
            <div className="bg-emerald-500/10 border border-emerald-500/40 text-emerald-400 px-4 py-3 rounded-lg text-sm flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>{secSuccess}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Authenticator App (TOTP) 2FA Card */}
            <div className="bg-black border border-neutral-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <Smartphone className="h-5 w-5 text-emerald-400" />
                  <h3 className="font-bold text-white text-sm">Authenticator App 2FA (TOTP)</h3>
                </div>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  Requires a 6-digit rotating code from your phone app every time you sign in — codes are generated privately on your device and never shown on screen.
                </p>
              </div>

              {secStatus?.totpEnabled ? (
                <div className="space-y-3 pt-2">
                  <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 text-xs text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
                    <span>Two-factor authentication is actively protecting your sign-ins.</span>
                  </div>
                  {!showDisableForm ? (
                    <button
                      type="button"
                      onClick={() => { setShowDisableForm(true); setSecError(''); }}
                      className="text-xs font-semibold text-red-400 hover:text-red-300 border border-red-500/30 hover:bg-red-500/10 px-4 py-2 rounded-lg transition-colors cursor-pointer"
                    >
                      Disable Authenticator 2FA
                    </button>
                  ) : (
                    <form onSubmit={handleDisable2fa} className="space-y-3 pt-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={disableCode}
                        onChange={e => setDisableCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter current 6-digit code to confirm"
                        className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3.5 py-2.5 text-white text-sm font-mono focus:outline-none focus:border-red-500"
                        required
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={busy2fa || disableCode.length !== 6}
                          className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-bold px-4 py-2 rounded-lg cursor-pointer"
                        >
                          {busy2fa ? 'Disabling...' : 'Confirm Disable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setShowDisableForm(false); setDisableCode(''); }}
                          className="text-xs text-neutral-400 hover:text-white px-3 py-2 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : setupQr ? (
                <form onSubmit={handleConfirm2faEnable} className="space-y-4 pt-2">
                  <div className="flex flex-col sm:flex-row items-center gap-4 bg-neutral-950 border border-neutral-800 rounded-lg p-4">
                    <img src={setupQr} alt="Authenticator 2FA QR Code" className="w-36 h-36 rounded-lg bg-white p-1.5 flex-shrink-0" />
                    <div className="space-y-2 text-xs text-neutral-300 min-w-0">
                      <p className="font-semibold text-white">1. Scan with Google Authenticator or Authy</p>
                      <p className="text-neutral-400">Or enter this setup key manually:</p>
                      <div className="flex items-center gap-2 bg-black border border-neutral-800 rounded px-2.5 py-1.5">
                        <code className="text-[11px] text-emerald-400 font-mono break-all">{setupManualKey}</code>
                        <button
                          type="button"
                          onClick={handleCopyManualKey}
                          className="text-neutral-400 hover:text-white flex-shrink-0 cursor-pointer"
                          title="Copy manual setup key"
                        >
                          {copiedKey ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-400 mb-1.5">
                      2. Enter the 6-digit code shown in your app
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={totpCode}
                        onChange={e => setTotpCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="000000"
                        className="flex-1 bg-neutral-950 border border-neutral-800 rounded-lg px-3.5 py-2.5 text-white text-center font-mono tracking-[0.4em] focus:outline-none focus:border-emerald-500"
                        required
                      />
                      <button
                        type="submit"
                        disabled={busy2fa || totpCode.length !== 6}
                        className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-lg transition-colors cursor-pointer"
                      >
                        {busy2fa ? 'Verifying...' : 'Activate 2FA'}
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={handleStart2faSetup}
                    disabled={busy2fa}
                    className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-lg transition-colors inline-flex items-center gap-2 cursor-pointer"
                  >
                    {busy2fa ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
                    <span>Set Up Authenticator App 2FA</span>
                  </button>
                </div>
              )}
            </div>

            {/* 2. Strong Admin Password Card */}
            <form onSubmit={handleSavePassword} className="bg-black border border-neutral-800 rounded-xl p-5 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2.5">
                    <Lock className="h-5 w-5 text-blue-400" />
                    <h3 className="font-bold text-white text-sm">
                      {secStatus?.hasPassword ? 'Change Admin Password' : 'Set Personal Admin Password'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPasswords(v => !v)}
                    className="text-xs text-neutral-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{showPasswords ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <p className="text-xs text-neutral-400">
                  Stored securely with bcrypt hashing. Use alongside Google SSO or as a direct password sign-in.
                </p>
              </div>

              <div className="space-y-3">
                {secStatus?.hasPassword && (
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={e => setCurrentPassword(e.target.value)}
                    placeholder="Current admin password"
                    autoComplete="current-password"
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                    required
                  />
                )}
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="New strong password (min 10 characters)"
                  autoComplete="new-password"
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                  required
                />
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  autoComplete="new-password"
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3.5 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                  required
                />
              </div>

              {newPassword.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <span className={pwChecks.length ? 'text-emerald-400' : 'text-neutral-500'}>• 10+ characters</span>
                  <span className={pwChecks.upper ? 'text-emerald-400' : 'text-neutral-500'}>• Uppercase letter</span>
                  <span className={pwChecks.lower ? 'text-emerald-400' : 'text-neutral-500'}>• Lowercase letter</span>
                  <span className={pwChecks.number ? 'text-emerald-400' : 'text-neutral-500'}>• Number (0-9)</span>
                  <span className={pwChecks.symbol ? 'text-emerald-400' : 'text-neutral-500'}>• Special symbol</span>
                </div>
              )}

              <button
                type="submit"
                disabled={savingPassword || !newPassword || !confirmPassword}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-lg transition-colors cursor-pointer"
              >
                {savingPassword ? 'Saving...' : secStatus?.hasPassword ? 'Update Password' : 'Save Admin Password'}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* AUTHORIZED ADMINISTRATORS REGISTRY */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl overflow-hidden">
        <div className="p-6 border-b border-neutral-800 flex justify-between items-center bg-neutral-950/50">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-blue-500" />
              Authorized Administrators
            </h2>
            <p className="text-sm text-neutral-400 mt-1">Only verified emails on this allowlist can sign into the Tizzitech Admin Portal.</p>
          </div>
        </div>

        <div className="p-6">
          <form onSubmit={handleAddAdmin} className="flex gap-4 mb-8">
            <div className="flex-1">
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-neutral-500" />
                <input
                  type="email"
                  required
                  placeholder="Enter email address to grant admin access"
                  value={newEmail}
                  onChange={e => setNewEmail(e.target.value)}
                  className="w-full bg-black border border-neutral-800 rounded-lg pl-10 pr-4 py-3 text-white focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>
            </div>
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-500 text-white px-6 py-3 rounded-lg font-bold transition-colors flex items-center gap-2 cursor-pointer"
            >
              <Plus className="h-5 w-5" />
              Grant Access
            </button>
          </form>

          {error && <div className="bg-red-500/10 border border-red-500/50 text-red-500 p-4 rounded-lg mb-6">{error}</div>}
          {success && <div className="bg-green-500/10 border border-green-500/50 text-green-500 p-4 rounded-lg mb-6">{success}</div>}

          <div className="border border-neutral-800 rounded-lg overflow-hidden bg-black">
            <table className="w-full text-left">
              <thead className="bg-neutral-900 border-b border-neutral-800">
                <tr>
                  <th className="p-4 text-xs font-bold text-neutral-400 uppercase tracking-wider">Email Address</th>
                  <th className="p-4 text-xs font-bold text-neutral-400 uppercase tracking-wider">Granted On</th>
                  <th className="p-4 text-xs font-bold text-neutral-400 uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-900">
                {loading ? (
                  <tr><td colSpan={3} className="p-4 text-center text-neutral-500">Loading administrators...</td></tr>
                ) : admins.length === 0 ? (
                  <tr><td colSpan={3} className="p-4 text-center text-neutral-500">No additional administrators found.</td></tr>
                ) : admins.map(admin => (
                  <tr key={admin.id} className="hover:bg-neutral-900/50 transition-colors group">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-blue-900/30 text-blue-400 flex items-center justify-center font-bold text-sm">
                          {admin.email.charAt(0).toUpperCase()}
                        </div>
                        <span className="font-medium text-white">{admin.email}</span>
                      </div>
                    </td>
                    <td className="p-4 text-sm text-neutral-400">
                      {admin.addedAt ? new Date(admin.addedAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="p-4 text-right">
                      <button
                        onClick={() => handleRemove(admin.id)}
                        className="text-neutral-500 hover:text-red-400 transition-colors p-2 rounded-lg hover:bg-red-400/10 cursor-pointer"
                        title="Revoke Access"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
