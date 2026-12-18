import React, { createContext, useContext, useEffect, useState } from 'react';
import { jwtDecode } from 'jwt-decode';
import { useToast } from './ToastContext';

export interface UserProfile {
  uid: string;
  email: string | null;
  role: 'admin' | 'user';
  surname?: string;
  firstName?: string;
  address?: string;
  city?: string;
  stateLocation?: string;
  lga?: string;
  codename?: string;
  phone?: string;
  emailVerified?: boolean;
  createdAt?: any;
}

export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified?: boolean;
}

export interface AuthContextType {
  user: User | null;
  role: 'admin' | 'user' | null;
  profile: UserProfile | null;
  loading: boolean;
  signInWithGoogle: (credential: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, additionalData: any) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  updateProfile: (updatedData: Partial<UserProfile>) => Promise<void>;
  logOut: () => Promise<void>;
  token: string | null;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  role: null,
  profile: null,
  loading: true,
  signInWithGoogle: async () => {},
  registerWithEmail: async () => {},
  loginWithEmail: async () => {},
  resetPassword: async () => {},
  changePassword: async () => {},
  resendVerificationEmail: async () => {},
  updateProfile: async () => {},
  logOut: async () => {},
  token: null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<'admin' | 'user' | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    // Check local storage for session and ensure JWT is not expired
    const storedToken = localStorage.getItem('authToken');
    const storedUser = localStorage.getItem('authUser');
    const storedProfile = localStorage.getItem('authProfile');
    
    if (storedToken && storedUser && storedProfile) {
      try {
        const decoded: any = jwtDecode(storedToken);
        const currentTime = Date.now() / 1000;
        if (decoded.exp && decoded.exp < currentTime) {
          // Token has expired; invalidate session securely
          localStorage.removeItem('authToken');
          localStorage.removeItem('authUser');
          localStorage.removeItem('authProfile');
          setToken(null);
          setUser(null);
          setProfile(null);
          setRole(null);
        } else {
          setToken(storedToken);
          setUser(JSON.parse(storedUser));
          setProfile(JSON.parse(storedProfile));
          setRole(JSON.parse(storedProfile).role);
        }
      } catch (err) {
        localStorage.removeItem('authToken');
        localStorage.removeItem('authUser');
        localStorage.removeItem('authProfile');
      }
    }
    setLoading(false);
  }, []);

  const setSession = (newToken: string, newUser: User, newProfile: UserProfile) => {
    setToken(newToken);
    setUser(newUser);
    setProfile(newProfile);
    setRole(newProfile.role);
    localStorage.setItem('authToken', newToken);
    localStorage.setItem('authUser', JSON.stringify(newUser));
    localStorage.setItem('authProfile', JSON.stringify(newProfile));
  };

  const signInWithGoogle = async (credential: string) => {
    try {
      const decoded: any = jwtDecode(credential);
      if (!decoded || !decoded.email) {
        throw new Error('Invalid Google credential token');
      }

      let clientGeo = null;
      try {
        const cached = localStorage.getItem('tizzitech_client_geo');
        if (cached) clientGeo = JSON.parse(cached);
      } catch {}

      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential, clientGeo })
      });
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }

      if (!res.ok || !data || !data.success || !data.token) {
        throw new Error(data?.message || data?.error || 'Google authentication could not be verified by the server. Please try again.');
      }

      const backendUser = data.user || {};
      const userId = backendUser.id || `g_${decoded.sub?.substring(0, 8) || Math.random().toString(36).substring(2, 10)}`;
      const authUser: User = {
        uid: userId,
        email: backendUser.email || decoded.email,
        displayName: [backendUser.firstName, backendUser.surname].filter(Boolean).join(' ') || decoded.name || decoded.given_name || 'Google User'
      } as any;

      const authProfile: UserProfile = {
        uid: userId,
        email: backendUser.email || decoded.email,
        firstName: backendUser.firstName || decoded.given_name || '',
        surname: backendUser.surname || decoded.family_name || '',
        address: backendUser.address || '',
        city: backendUser.city || '',
        stateLocation: backendUser.stateLocation || '',
        lga: backendUser.lga || '',
        phone: backendUser.phone || '',
        role: backendUser.role || 'user',
        emailVerified: backendUser.emailVerified ?? true
      };

      setSession(data.token, authUser, authProfile);
    } catch (err: any) {
      console.error('Google Sign-In caught error:', err);
      throw new Error(err.message || 'Google Sign-In failed');
    }
  };

  const registerWithEmail = async (email: string, password: string, additionalData: any) => {
    let clientGeo = null;
    try {
      const cached = localStorage.getItem('tizzitech_client_geo');
      if (cached) clientGeo = JSON.parse(cached);
    } catch (e) {}

    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, ...additionalData, clientGeo })
    });
    
    let data;
    let text = '';
    try {
      text = await res.text();
      data = text ? JSON.parse(text) : { success: false, message: 'Registration server error.' };
    } catch(e) {
      console.error("Failed to parse response:", text);
      data = { success: false, message: 'Server communication failed.' };
    }

    if (!data.success) {
      throw new Error(data.message || 'Registration failed');
    }

    const { user: userData, token: jwtConfiguredToken } = data;
    const authUser: User = { uid: userData.id, email: userData.email, displayName: userData.firstName };
    const authProfile: UserProfile = { ...userData, uid: userData.id };
    
    setSession(jwtConfiguredToken, authUser, authProfile);
  };

  const loginWithEmail = async (email: string, password: string) => {
    let clientGeo = null;
    try {
      const cached = localStorage.getItem('tizzitech_client_geo');
      if (cached) clientGeo = JSON.parse(cached);
    } catch (e) {}

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, clientGeo })
    });
    
    let data;
    let text = '';
    try {
      text = await res.text();
      data = text ? JSON.parse(text) : { success: false, message: 'Invalid credentials or server error.' };
    } catch(e) {
      console.error("Failed to parse response:", text);
      data = { success: false, message: 'Server communication failed.' };
    }
    
    if (!data.success) {
      throw new Error(data.message || 'Login failed');
    }

    const { user: userData, token: jwtConfiguredToken } = data;
    const authUser: User = { uid: userData.id, email: userData.email, displayName: userData.firstName };
    const authProfile: UserProfile = { ...userData, uid: userData.id };
    
    setSession(jwtConfiguredToken, authUser, authProfile);
  };

  const resetPassword = async (email: string) => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      let data = { success: false, message: '' };
      try {
        const text = await res.text();
        data = text ? JSON.parse(text) : { success: res.ok, message: 'Password reset sent.' };
      } catch(e) {
        data = { success: false, message: 'Invalid response from server.' };
      }
      if (!data.success || !res.ok) {
        throw new Error(data.message || 'Failed to send reset link');
      }
    } catch (error: any) {
      console.error('Password reset error:', error);
      throw error;
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    if (!token) throw new Error('You must be logged in to change your password');
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'Failed to update password');
    }
  };

  const resendVerificationEmail = async () => {
    if (!profile && !token) throw new Error('No user profile found');
    const res = await fetch('/api/auth/resend-verification', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ email: profile?.email || user?.email })
    });
    const data = await res.json();
    if (!data.success) {
      throw new Error(data.message || 'Failed to send verification email');
    }
  };

  const updateProfile = async (updatedData: Partial<UserProfile>) => {
    if (!user || !profile || !token) return;

    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(updatedData)
      });
      const data = await res.json();
      if (!data.success) {
        console.error('Failed to update profile on backend:', data.message);
      }
    } catch (e) {
      console.error('Error updating profile on backend:', e);
    }

    const newProfile = { ...profile, ...updatedData };
    const newUser = { 
      ...user, 
      displayName: (updatedData.firstName || updatedData.surname)
        ? `${updatedData.firstName || ''} ${updatedData.surname || ''}`.trim()
        : user.displayName 
    };
    setSession(token, newUser, newProfile);
  };

  const logOut = async () => {
    setToken(null);
    setUser(null);
    setProfile(null);
    setRole(null);
    localStorage.removeItem('authToken');
    localStorage.removeItem('authUser');
    localStorage.removeItem('authProfile');
    showToast('Logged out successfully. See you again soon!', 'info');
  };

  return (
    <AuthContext.Provider value={{ user, role, profile, loading, token, signInWithGoogle, registerWithEmail, loginWithEmail, resetPassword, changePassword, resendVerificationEmail, updateProfile, logOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
