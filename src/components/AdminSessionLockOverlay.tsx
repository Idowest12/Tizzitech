import React, { useState, useEffect } from 'react';
import { Lock, ShieldCheck, ShieldAlert, LogOut, RefreshCw, Eye, EyeOff, Smartphone } from 'lucide-react';
import { auth } from '../firebase';
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';

interface AdminSessionLockOverlayProps {
  adminEmail: string;
  inactiveSeconds?: number;
  onUnlock: () => void;
  onLogout: () => void;
}

export const AdminSessionLockOverlay: React.FC<AdminSessionLockOverlayProps> = ({
  adminEmail,
  inactiveSeconds = 300,
  onUnlock,
  onLogout
}) => {
  const [unlockMethod, setUnlockMethod] = useState<'google' | 'password'>('google');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pendingFirebaseIdToken, setPendingFirebaseIdToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [elapsedInactive, setElapsedInactive] = useState(inactiveSeconds);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedInactive(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatElapsed = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s < 10 ? '0' : ''}${s}s`;
  };

  // Re-verify with cryptographically verified Google SSO
  const handleGoogleReauth = async () => {
    setError('');
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      const userEmail = result.user?.email?.toLowerCase().trim();

      if (!userEmail || userEmail !== adminEmail.toLowerCase().trim()) {
        await signOut(auth).catch(() => {});
        setError(`Access denied. Google account (${userEmail || 'unknown'}) does not match the active admin session (${adminEmail}).`);
        return;
      }

      const idToken = await result.user.getIdToken(true);
      const res = await fetch('/api/admin/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Server could not verify your Google account.');
      }

      if (data.mfaRequired && data.mfaToken) {
        setMfaToken(data.mfaToken);
        setPendingFirebaseIdToken(idToken);
        setMfaCode('');
        return;
      }

      if (data.token) {
        sessionStorage.setItem('tizzitech_admin_token', data.token);
        sessionStorage.setItem('tizzitech_admin_email', adminEmail);
      }
      onUnlock();
    } catch (err: any) {
      if (err.code === 'auth/popup-closed-by-user') {
        setError('Verification cancelled. Please try again.');
      } else {
        setError(err.message || 'Google identity re-verification failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Re-verify with Admin Password
  const handlePasswordUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail, password })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Incorrect administrator password.');
      }

      if (data.mfaRequired && data.mfaToken) {
        setMfaToken(data.mfaToken);
        setPendingFirebaseIdToken('');
        setMfaCode('');
        setPassword('');
        return;
      }

      if (data.token) {
        sessionStorage.setItem('tizzitech_admin_token', data.token);
        sessionStorage.setItem('tizzitech_admin_email', adminEmail);
      }
      setPassword('');
      onUnlock();
    } catch (err: any) {
      setError(err.message || 'Password verification failed.');
    } finally {
      setLoading(false);
    }
  };

  // Verify TOTP 2FA if active on account
  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mfaCode.trim().length !== 6) return;
    setError('');
    setLoading(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (pendingFirebaseIdToken) {
        headers['X-Firebase-Id-Token'] = pendingFirebaseIdToken;
      }

      const res = await fetch('/api/admin/auth/verify-mfa', {
        method: 'POST',
        headers,
        body: JSON.stringify({ mfaToken, code: mfaCode.trim() })
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.token) {
        throw new Error(data.message || 'Invalid 6-digit authenticator code.');
      }

      sessionStorage.setItem('tizzitech_admin_token', data.token);
      sessionStorage.setItem('tizzitech_admin_email', adminEmail);
      setMfaToken('');
      setMfaCode('');
      onUnlock();
    } catch (err: any) {
      setError(err.message || 'Two-factor verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[99999] bg-black/85 backdrop-blur-2xl flex items-center justify-center p-4 overflow-y-auto animate-fadeIn select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lock-overlay-title"
    >
      <div className="w-full max-w-md bg-neutral-950 border border-neutral-800/80 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-amber-500/70 to-transparent"></div>

        <div className="flex flex-col items-center text-center">
          <div className="relative mb-5">
            <div className="h-16 w-16 bg-amber-500/10 rounded-2xl flex items-center justify-center border border-amber-500/30 shadow-lg shadow-amber-500/5">
              {mfaToken ? (
                <Smartphone className="h-8 w-8 text-amber-400" />
              ) : (
                <Lock className="h-8 w-8 text-amber-400" />
              )}
            </div>
            <span className="absolute -bottom-1 -right-1 flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-amber-500"></span>
            </span>
          </div>

          <h2 id="lock-overlay-title" className="text-xl font-bold tracking-tight text-white mb-1.5 font-sans">
            {mfaToken ? 'Two-Factor Verification' : 'Session Locked Due to Inactivity'}
          </h2>
          <p className="text-xs text-neutral-400 leading-relaxed max-w-xs mb-5 font-sans">
            {mfaToken
              ? 'Enter the current 6-digit code from your authenticator app to resume your session.'
              : 'Your administrative session was paused after 5 minutes of inactivity to protect store and customer data.'}
          </p>

          <div className="w-full bg-neutral-900/60 border border-neutral-800 rounded-xl px-4 py-3 mb-6 text-left flex items-center justify-between text-xs font-sans">
            <div>
              <span className="text-[10px] uppercase font-bold tracking-widest text-neutral-500 block">Active Account</span>
              <span className="text-neutral-200 font-mono text-[11px] truncate block max-w-[210px]">{adminEmail}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase font-bold tracking-widest text-neutral-500 block">Inactive For</span>
              <span className="text-amber-400 font-mono font-bold text-[11px]">{formatElapsed(elapsedInactive)}</span>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-5 bg-red-500/10 border border-red-500/30 rounded-xl p-3 flex gap-2.5 items-start text-left">
            <ShieldAlert className="h-4 w-4 text-red-400 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-red-300 font-medium leading-relaxed">{error}</p>
          </div>
        )}

        {mfaToken ? (
          <form onSubmit={handleVerifyMfa} className="space-y-4 font-sans">
            <div>
              <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-widest mb-1.5 text-center">
                Authenticator App Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={mfaCode}
                onChange={e => setMfaCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full bg-black border border-neutral-800 rounded-xl px-4 py-3.5 text-center text-white text-2xl tracking-[0.6em] focus:outline-none focus:border-amber-500 transition-colors font-mono"
                required
              />
            </div>

            <button
              type="submit"
              disabled={mfaCode.length !== 6 || loading}
              className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-bold py-3 px-6 rounded-xl text-xs tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Verify & Resume Session</span>
                </>
              )}
            </button>
          </form>
        ) : unlockMethod === 'google' ? (
          <div className="space-y-4 font-sans">
            <button
              type="button"
              onClick={handleGoogleReauth}
              disabled={loading}
              className="w-full bg-neutral-100 hover:bg-white text-black font-bold py-3.5 px-6 rounded-xl text-xs tracking-wider uppercase transition-all flex items-center justify-center gap-3 shadow-lg shadow-white/5 active:scale-[0.99] disabled:opacity-50 cursor-pointer"
            >
              <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              {loading ? 'Verifying Identity...' : 'Confirm Identity with Google'}
            </button>

            <button
              type="button"
              onClick={() => {
                setUnlockMethod('password');
                setError('');
              }}
              className="w-full py-2.5 px-4 bg-transparent hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-300 rounded-xl text-xs font-medium tracking-wide transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5 text-neutral-400" />
              <span>Or unlock with Admin Password</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handlePasswordUnlock} className="space-y-4 font-sans">
            <div>
              <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-widest mb-1.5 text-left">
                Admin Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  autoComplete="current-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter your administrator password"
                  className="w-full bg-black border border-neutral-800 rounded-xl pl-4 pr-11 py-3 text-white text-sm focus:outline-none focus:border-amber-500 transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300 cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={!password || loading}
              className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-bold py-3 px-6 rounded-xl text-xs tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Resume Session</span>
                </>
              )}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setUnlockMethod('google');
                  setError('');
                }}
                className="text-[11px] text-neutral-400 hover:text-white font-medium transition-colors cursor-pointer"
              >
                Switch back to Google Verification
              </button>
            </div>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-neutral-900 text-center">
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 text-xs text-neutral-500 hover:text-red-400 transition-colors font-medium tracking-wide cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out completely instead</span>
          </button>
        </div>
      </div>
    </div>
  );
};
