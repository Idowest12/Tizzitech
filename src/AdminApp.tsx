import React, { useState, useEffect } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminSessionLockOverlay } from './components/AdminSessionLockOverlay';
import { Product, Order } from './types';
import { Lock, ShieldAlert, ArrowLeft, Mail, ShieldCheck, RefreshCw, Eye, EyeOff, Smartphone } from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType, logAuditActivity } from './firebase';
import { signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
import { collection, doc, updateDoc, setDoc, onSnapshot, writeBatch } from 'firebase/firestore';

export default function AdminApp({ onExit }: { onExit?: () => void } = {}) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authStep, setAuthStep] = useState<'login' | 'mfa'>('login');
  const [adminEmail, setAdminEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pendingFirebaseIdToken, setPendingFirebaseIdToken] = useState('');
  const [isSessionLocked, setIsSessionLocked] = useState(false);
  const [lockedInactiveSeconds, setLockedInactiveSeconds] = useState(300);

  const [error, setError] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [visits, setVisits] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [isLoadingOrders, setIsLoadingOrders] = useState(true);

  // Verify existing admin session on load
  useEffect(() => {
    const sessionToken = sessionStorage.getItem('tizzitech_admin_token');
    const sessionEmail = sessionStorage.getItem('tizzitech_admin_email');

    if (!sessionToken || !sessionEmail) {
      setIsAuthenticated(false);
      setAuthStep('login');
      return;
    }

    fetch('/api/admin/validate-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: sessionEmail, token: sessionToken })
    })
      .then(res => res.json())
      .then(valData => {
        if (valData.valid) {
          setAdminEmail(valData.email || sessionEmail);
          setIsAuthenticated(true);
        } else {
          sessionStorage.removeItem('tizzitech_admin_token');
          sessionStorage.removeItem('tizzitech_admin_email');
          setIsAuthenticated(false);
          setAuthStep('login');
        }
      })
      .catch(() => {
        setIsAuthenticated(false);
        setAuthStep('login');
      });
  }, []);

  // Load Firestore listeners only after verified admin authentication
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubProducts = onSnapshot(collection(db, 'products'), (snap) => {
      setProducts(snap.docs.map(d => ({ id: d.id, ...d.data() }) as any));
      setIsLoadingProducts(false);
    }, (err) => {
      console.warn('Products read permission denied:', err.message);
      setIsLoadingProducts(false);
    });

    const unsubOrders = onSnapshot(collection(db, 'orders'), (snap) => {
      const ordersList = snap.docs.map(d => d.data() as any);
      ordersList.sort((a, b) => {
        const valA = a.orderDate || a.order_date || '';
        const valB = b.orderDate || b.order_date || '';
        const tA = valA ? new Date(valA).getTime() : 0;
        const tB = valB ? new Date(valB).getTime() : 0;
        return (isNaN(tB) ? 0 : tB) - (isNaN(tA) ? 0 : tA);
      });
      setOrders(ordersList);
      setIsLoadingOrders(false);
    }, (err) => {
      console.warn('Orders read permission denied:', err.message);
      setIsLoadingOrders(false);
    });

    const unsubAuditLogs = onSnapshot(collection(db, 'audit_logs'), (snap) => {
      const logs = snap.docs.map(d => d.data());
      logs.sort((a, b) => b.timestamp - a.timestamp);
      setAuditLogs(logs);
    }, (err) => console.warn('Audit logs read permission denied:', err.message));

    const unsubVisits = onSnapshot(collection(db, 'analytics_visits'), (snap) => {
      setVisits(snap.docs.map(d => d.data() as any));
    }, (err) => console.warn('Visits read permission denied:', err.message));

    const unsubUsers = onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() } as any)));
    }, (err) => console.warn('Users read permission denied:', err.message));

    const unsubCoupons = onSnapshot(collection(db, 'coupons'), (snap) => {
      setCoupons(snap.docs.map(d => d.data() as any));
    }, (err) => console.warn('Coupons read permission denied:', err.message));

    return () => {
      unsubProducts();
      unsubOrders();
      unsubAuditLogs();
      unsubVisits();
      unsubUsers();
      unsubCoupons();
    };
  }, [isAuthenticated]);

  const completeAdminLogin = (token: string, verifiedEmail: string, methodLabel: string) => {
    sessionStorage.setItem('tizzitech_admin_token', token);
    sessionStorage.setItem('tizzitech_admin_email', verifiedEmail);
    setAdminEmail(verifiedEmail);
    setPassword('');
    setMfaCode('');
    setMfaToken('');
    setPendingFirebaseIdToken('');
    setAuthStep('login');
    logAuditActivity('LOGIN_SUCCESS', `Administrator signed in via ${methodLabel}`, verifiedEmail);
    setIsAuthenticated(true);
  };

  // Real-world Google SSO Sign-In (cryptographically verified Firebase ID Token on server)
  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      const idToken = await cred.user.getIdToken(true);

      const res = await fetch('/api/admin/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        await signOut(auth).catch(() => {});
        throw new Error(data.message || 'Google administrator verification failed.');
      }

      if (data.mfaRequired && data.mfaToken) {
        setAdminEmail(data.email || cred.user.email || '');
        setMfaToken(data.mfaToken);
        setPendingFirebaseIdToken(idToken);
        setMfaCode('');
        setAuthStep('mfa');
        return;
      }

      if (!data.token) {
        await signOut(auth).catch(() => {});
        throw new Error('Server did not issue a valid session token.');
      }

      completeAdminLogin(data.token, data.email || cred.user.email || '', 'Google SSO');
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user') {
        setError('Google sign-in was cancelled.');
      } else {
        setError(err?.message || 'Google authentication failed.');
      }
      setAuthStep('login');
    } finally {
      setLoading(false);
    }
  };

  // Real-world Email + Strong Password Sign-In
  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminEmail.trim() || !password) {
      setError('Enter your administrator email and password.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const normalizedEmail = adminEmail.toLowerCase().trim();
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, password })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Invalid administrator email or password.');
      }

      if (data.mfaRequired && data.mfaToken) {
        setAdminEmail(data.email || normalizedEmail);
        setMfaToken(data.mfaToken);
        setPendingFirebaseIdToken('');
        setMfaCode('');
        setPassword('');
        setAuthStep('mfa');
        return;
      }

      if (!data.token) {
        throw new Error('Server did not issue a valid session token.');
      }

      completeAdminLogin(data.token, data.email || normalizedEmail, 'Email & Password');
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Verify 6-digit TOTP Authenticator App code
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

      completeAdminLogin(data.token, data.email || adminEmail, 'Authenticator 2FA');
    } catch (err: any) {
      setError(err?.message || 'Two-factor verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ email: adminEmail })
      }).catch(() => {});
      await signOut(auth).catch(() => {});
      sessionStorage.removeItem('tizzitech_admin_token');
      sessionStorage.removeItem('tizzitech_admin_email');
      setIsAuthenticated(false);
      setIsSessionLocked(false);
      setAuthStep('login');
      setPassword('');
      setMfaCode('');
      setMfaToken('');
      setPendingFirebaseIdToken('');
      setAdminEmail('');
      setError('');
    } catch (e) {
      console.error(e);
    }
  };


  // Active session protection: lock screen after 5 minutes of inactivity
  useEffect(() => {
    if (!isAuthenticated) return;

    let lockTimeoutId: any;
    let fullLogoutTimeoutId: any;

    const resetActivity = () => {
      if (isSessionLocked) return; // Do not reset timer while locked

      clearTimeout(lockTimeoutId);
      clearTimeout(fullLogoutTimeoutId);

      // Trigger visual lock overlay after 5 minutes of inactivity (300,000 ms)
      lockTimeoutId = setTimeout(() => {
        setIsSessionLocked(true);
        setLockedInactiveSeconds(300);
        logAuditActivity('SESSION_AUTO_LOCKED', 'Admin session locked after 5 minutes of inactivity', adminEmail);
      }, 5 * 60 * 1000);

      // Trigger full logout safety backstop after 30 minutes of total inactivity
      fullLogoutTimeoutId = setTimeout(() => {
        handleLogout();
      }, 30 * 60 * 1000);
    };

    resetActivity();

    const events = ['mousedown', 'mousemove', 'keypress', 'keydown', 'scroll', 'touchstart'];
    const handleActivity = () => resetActivity();
    
    events.forEach((event) => {
      window.addEventListener(event, handleActivity, { passive: true });
    });

    return () => {
      clearTimeout(lockTimeoutId);
      clearTimeout(fullLogoutTimeoutId);
      events.forEach((event) => {
        window.removeEventListener(event, handleActivity);
      });
    };
  }, [isAuthenticated, isSessionLocked, adminEmail]);

  const handleUnlockSession = () => {
    setIsSessionLocked(false);
    logAuditActivity('SESSION_RESUMED', 'Admin session re-authenticated and resumed', adminEmail);
  };

const handleUpdateStock = async (id: string, newStock: number) => {
    try {
      await updateDoc(doc(db, 'products', id), { stock: newStock });
      setProducts(prev => prev.map(p => p.id === id ? { ...p, stock: newStock } : p));
      logAuditActivity('STOCK_UPDATE', `Updated stock for product ${id} to ${newStock}`, adminEmail);
    } catch (e: any) {
      console.error("Error updating stock:", e);
      handleFirestoreError(e, OperationType.UPDATE, `products/${id}`);
    }
  };

  const handleBatchUpdateStock = async (updates: { id: string; stock: number }[]) => {
    if (!updates || updates.length === 0) return;
    try {
      // 1. Local state update for immediate UI response
      setProducts(prev => {
        const map = new Map(updates.map(u => [u.id, u.stock]));
        return prev.map(p => map.has(p.id) ? { ...p, stock: map.get(p.id)! } : p);
      });

      // 2. Batch write to Firestore
      try {
        const batch = writeBatch(db);
        for (const u of updates) {
          batch.update(doc(db, 'products', u.id), { stock: u.stock });
        }
        await batch.commit();
      } catch (fsErr) {
        console.warn("Direct Firestore batch stock update notice:", fsErr);
      }

      // 3. Sync with backend API
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      await fetch('/api/admin/products/batch-stock', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ updates })
      }).catch(err => console.error("Failed to sync batch stock update with API:", err));

      logAuditActivity('BATCH_STOCK_UPDATE', `Batch updated stock for ${updates.length} products`, adminEmail);
    } catch (e: any) {
      console.error("Error batch updating stock:", e);
      handleFirestoreError(e, OperationType.UPDATE, 'products/batch');
    }
  };

  const handleUpdateOrderStatus = async (id: string, newStatus: string) => {
    try {
      // 1. Local state update for instantaneous UI feedback
      setOrders(prev => prev.map(o => o.id === id ? { ...o, status: newStatus as any } : o));

      // 2. Update Firestore document directly
      try {
        await updateDoc(doc(db, 'orders', id), { status: newStatus });
      } catch (fsErr) {
        console.warn("Direct Firestore update notice:", fsErr);
      }

      // 3. Call backend API to persist & trigger branded HTML emails to customer
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      await fetch(`/api/admin/orders/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status: newStatus })
      }).catch(err => console.error("Failed to send status update email via API:", err));

      logAuditActivity('ORDER_UPDATE', `Updated order ${id} status to ${newStatus}`, adminEmail);
    } catch (e: any) {
      console.error("Error updating order status:", e);
      handleFirestoreError(e, OperationType.UPDATE, `orders/${id}`);
    }
  };

  const handleBatchUpdateOrderStatus = async (orderIds: string[], newStatus: string) => {
    if (!orderIds || orderIds.length === 0) return;
    try {
      // 1. Local state update for instant UI feedback
      setOrders(prev => {
        const idSet = new Set(orderIds);
        return prev.map(o => idSet.has(o.id) ? { ...o, status: newStatus as any } : o);
      });

      // 2. Batch write to Firestore
      try {
        const batch = writeBatch(db);
        for (const id of orderIds) {
          batch.update(doc(db, 'orders', id), { status: newStatus });
        }
        await batch.commit();
      } catch (fsErr) {
        console.warn("Direct Firestore batch order status notice:", fsErr);
      }

      // 3. Call backend API to persist & send status emails
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      await fetch('/api/admin/orders/batch-status', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ orderIds, status: newStatus })
      }).catch(err => console.error("Failed to batch update order status via API:", err));

      logAuditActivity('BATCH_ORDER_UPDATE', `Batch updated status of ${orderIds.length} orders to "${newStatus}"`, adminEmail);
    } catch (e: any) {
      console.error("Error batch updating order status:", e);
      handleFirestoreError(e, OperationType.UPDATE, 'orders/batch');
    }
  };

  const handleAddProduct = async (newProduct: Product) => {
    try {
      await setDoc(doc(db, 'products', newProduct.id), newProduct);
      setProducts(prev => [...prev, newProduct]);
      logAuditActivity('PRODUCT_CREATE', `Created product ${newProduct.name} (${newProduct.id}) with ${newProduct.images?.length || 1} images`, adminEmail);
    } catch (e: any) {
      console.error("Error adding product:", e);
      handleFirestoreError(e, OperationType.CREATE, 'products');
    }
  };

  const handleUpdateProduct = async (updatedProduct: Product) => {
    try {
      await updateDoc(doc(db, 'products', updatedProduct.id), { ...updatedProduct });
      setProducts(prev => prev.map(p => p.id === updatedProduct.id ? updatedProduct : p));
      
      const token = sessionStorage.getItem('tizzitech_admin_token') || '';
      await fetch(`/api/products/${updatedProduct.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedProduct)
      }).catch(err => console.warn('API update sync warning:', err));

      logAuditActivity('PRODUCT_UPDATE', `Updated product ${updatedProduct.name} (${updatedProduct.id}) with ${updatedProduct.images?.length || 1} images`, adminEmail);
    } catch (e: any) {
      console.error("Error updating product:", e);
      handleFirestoreError(e, OperationType.UPDATE, `products/${updatedProduct.id}`);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-black flex flex-col justify-center items-center px-4 py-8 font-sans text-neutral-300">
        <div className="w-full max-w-md bg-neutral-950 border border-neutral-900 rounded-2xl p-8 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-blue-500/50 to-transparent" />

          <div className="flex flex-col items-center text-center">
            <div className="h-14 w-14 bg-blue-500/10 rounded-2xl flex items-center justify-center border border-blue-500/20 mb-5">
              {authStep === 'login' ? (
                <Lock className="h-7 w-7 text-blue-500" />
              ) : (
                <Smartphone className="h-7 w-7 text-emerald-500" />
              )}
            </div>
            <h1 className="text-2xl font-serif font-black text-white uppercase tracking-tight mb-2">
              {authStep === 'login' ? 'ADMIN SIGN IN' : 'TWO-FACTOR VERIFICATION'}
            </h1>
            <p className="text-sm text-neutral-400 max-w-xs mb-6">
              {authStep === 'login'
                ? 'Restricted administrative portal. Verify your identity with an authorized Google account or administrator password.'
                : `Enter the 6-digit code from your authenticator app for ${adminEmail}.`}
            </p>
          </div>

          {authStep === 'login' ? (
            <div className="space-y-5">
              {/* Primary Real-World Sign-In: Verified Google SSO */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loading}
                className="w-full bg-white hover:bg-neutral-100 text-neutral-950 font-semibold py-3.5 px-4 rounded-xl text-sm transition-colors flex items-center justify-center gap-3 disabled:opacity-50 shadow-lg cursor-pointer"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                {loading ? 'Verifying Google Account...' : 'Continue with Google'}
              </button>

              <div className="relative my-2 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-neutral-900" />
                </div>
                <span className="relative bg-neutral-950 px-3 text-[10px] text-neutral-500 uppercase tracking-widest font-semibold">
                  Or Sign In with Admin Email &amp; Password
                </span>
              </div>

              {/* Secondary Real-World Sign-In: Email + Strong Password */}
              <form onSubmit={handlePasswordLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-400 mb-1.5 text-left">
                    Administrator Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                    <input
                      type="email"
                      required
                      autoComplete="username"
                      value={adminEmail}
                      onChange={e => setAdminEmail(e.target.value)}
                      placeholder="admin@yourdomain.com"
                      className="w-full bg-black border border-neutral-800 rounded-xl pl-10 pr-4 py-3 text-white text-sm focus:border-blue-500 focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-neutral-400 mb-1.5 text-left">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Enter your administrator password"
                      className="w-full bg-black border border-neutral-800 rounded-xl pl-10 pr-11 py-3 text-white text-sm focus:border-blue-500 focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(prev => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 flex gap-2.5 items-start text-left">
                    <ShieldAlert className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-red-400 font-medium leading-relaxed">{error}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !adminEmail.trim() || !password}
                  className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-3.5 px-6 rounded-xl text-xs tracking-widest uppercase transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-500/10 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Verifying Credentials...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Sign In
                    </>
                  )}
                </button>
              </form>

              <p className="text-[11px] text-neutral-500 text-center leading-relaxed pt-1">
                Protected by cryptographic Google SSO, bcrypt password hashing, progressive account lockout, and optional Authenticator App 2FA.
              </p>
            </div>
          ) : (
            <form onSubmit={handleVerifyMfa} className="space-y-5">
              <div>
                <label className="block text-[10px] font-bold text-neutral-400 uppercase tracking-widest mb-2 text-center">
                  AUTHENTICATOR APP 6-DIGIT CODE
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
                  className="w-full bg-black border border-neutral-800 rounded-xl px-4 py-4 text-center text-white text-2xl tracking-[0.75em] focus:outline-none focus:border-emerald-500 transition-colors font-mono"
                  required
                />
                <p className="text-[11px] text-neutral-500 text-center mt-2">
                  Open Google Authenticator, Authy, or Microsoft Authenticator for the active 30-second code.
                </p>
              </div>

              {error && (
                <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3.5 flex gap-2.5 items-start text-left">
                  <ShieldAlert className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-red-400 font-medium leading-relaxed">{error}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={mfaCode.length !== 6 || loading}
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold py-3.5 px-6 rounded-xl text-xs tracking-widest uppercase transition-colors flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/10 cursor-pointer"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Verifying 2FA...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    Verify &amp; Sign In
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  signOut(auth).catch(() => {});
                  setAuthStep('login');
                  setMfaCode('');
                  setMfaToken('');
                  setPendingFirebaseIdToken('');
                  setError('');
                }}
                className="w-full text-xs text-neutral-500 hover:text-white font-bold uppercase tracking-wider transition-colors py-2 cursor-pointer"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {authStep === 'login' && (
            <button
              type="button"
              onClick={() => (onExit ? onExit() : (window.location.href = '/'))}
              className="w-full mt-5 bg-transparent hover:bg-neutral-900 border border-neutral-900 hover:border-neutral-800 text-neutral-400 hover:text-white font-bold py-3 px-6 rounded-xl text-xs tracking-widest uppercase transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" /> Exit to Storefront
            </button>
          )}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex flex-col justify-center items-center text-neutral-400 font-sans">
        <div className="animate-spin rounded-full h-8 w-8 border-4 border-neutral-800 border-t-blue-500 mb-4"></div>
        <p className="text-xs font-bold uppercase tracking-widest">Entering Core Management System...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black flex flex-col font-sans text-neutral-300">
      <div className="relative z-10 w-full flex-1">
        <AdminDashboard visits={visits} allUsers={users} auditLogs={auditLogs}
          products={products}
          orders={orders}
          coupons={coupons}
          onUpdateStock={handleUpdateStock}
          onUpdateOrderStatus={handleUpdateOrderStatus}
          onBatchUpdateStock={handleBatchUpdateStock}
          onBatchUpdateOrderStatus={handleBatchUpdateOrderStatus}
          onAddProduct={handleAddProduct}
          onUpdateProduct={handleUpdateProduct}
          onLogout={handleLogout}
          isLoading={isLoadingProducts || isLoadingOrders}
          onGoHome={() => {
            if (onExit) onExit();
            else window.location.href = '/';
          }}
        />
      </div>

      {isSessionLocked && (
        <AdminSessionLockOverlay
          adminEmail={adminEmail}
          inactiveSeconds={lockedInactiveSeconds}
          onUnlock={handleUnlockSession}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}
