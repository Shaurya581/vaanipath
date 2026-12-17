import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { getFirebaseClientAuth, isFirebaseClientConfigured } from '../config/firebase';
import { apiClient, ApiError } from '../services/apiClient';
import type { LanguageCode, UserProfile, UserRole } from '../types';
import { useLanguage } from './LanguageContext';

const SESSION_KEY = 'vaanipath_session';

interface StoredSession {
  token: string;
  user: UserProfile;
}

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  isFirebaseAvailable: boolean;
  loginDemo: (role: UserRole) => Promise<UserProfile>;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile>;
  loginWithGoogle: () => Promise<UserProfile>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredSession | null) {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { language, setLanguage } = useLanguage();
  const initial = readStoredSession();
  const [user, setUser] = useState<UserProfile | null>(initial?.user ?? null);
  const [token, setToken] = useState<string | null>(initial?.token ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const auth = getFirebaseClientAuth();
    if (!auth) return;

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      try {
        const idToken = await fbUser.getIdToken();
        const { user: profile } = await apiClient.getMe(idToken);
        setToken(idToken);
        setUser(profile);
        writeStoredSession({ token: idToken, user: profile });
      } catch {
        // Keep current state if backend sync fails silently
      }
    });
    return () => unsub();
  }, []);

  const loginDemo = async (role: UserRole): Promise<UserProfile> => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiClient.demoLogin(role, language);
      setToken(result.token);
      setUser(result.user);
      writeStoredSession(result);
      return result.user;
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to start demo session.';
      setError(msg);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const loginWithEmail = async (email: string, password: string): Promise<UserProfile> => {
    const auth = getFirebaseClientAuth();
    if (!auth) {
      const msg = 'Firebase authentication is not configured.';
      setError(msg);
      throw new Error(msg);
    }
    setLoading(true);
    setError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const idToken = await cred.user.getIdToken();
      const { user: profile } = await apiClient.getMe(idToken);
      setToken(idToken);
      setUser(profile);
      setLanguage(profile.preferredLanguage);
      writeStoredSession({ token: idToken, user: profile });
      return profile;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed.';
      setError(msg);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async (): Promise<UserProfile> => {
    const auth = getFirebaseClientAuth();
    if (!auth) {
      const msg = 'Firebase authentication is not configured.';
      setError(msg);
      throw new Error(msg);
    }
    setLoading(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const idToken = await cred.user.getIdToken();
      const { user: profile } = await apiClient.getMe(idToken);
      setToken(idToken);
      setUser(profile);
      setLanguage(profile.preferredLanguage);
      writeStoredSession({ token: idToken, user: profile });
      return profile;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign in failed.';
      setError(msg);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    const auth = getFirebaseClientAuth();
    if (auth && user && !user.isDemo) {
      await signOut(auth).catch(() => undefined);
    }
    setToken(null);
    setUser(null);
    setError(null);
    writeStoredSession(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        error,
        isFirebaseAvailable: isFirebaseClientConfigured,
        loginDemo,
        loginWithEmail,
        loginWithGoogle,
        logout,
        clearError: () => setError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export type { LanguageCode };
