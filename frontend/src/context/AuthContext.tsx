import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type UserCredential,
} from 'firebase/auth';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getFirebaseClientAuth, isFirebaseClientConfigured } from '../config/firebase';
import { apiClient, ApiError } from '../services/apiClient';
import {
  readDemo,
  rememberDemo,
  verifyDemo,
  verifyFirebase,
  type Session,
} from '../services/session';
import type { UserProfile, UserRole } from '../types';
import { useLanguage } from './LanguageContext';

interface AuthContextValue {
  user: UserProfile | null;
  token: Session['getToken'] | null;
  loading: boolean;
  error: string | null;
  isFirebaseAvailable: boolean;
  demoEnabled: boolean;
  sampleAnswers: boolean;
  loginDemo: (role: UserRole) => Promise<UserProfile>;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile>;
  loginWithGoogle: () => Promise<UserProfile>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function errorKey(error: unknown) {
  return error instanceof ApiError ? 'errors.' + error.code : 'auth.signInFailed';
}

function revoke(session: Session) {
  return apiClient.logout(session.getToken).catch(() => undefined);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { language, setLanguage, t } = useLanguage();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [sampleAnswers, setSampleAnswers] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const savedLanguage = useRef(language);
  const mode = useRef<'demo' | 'firebase' | 'signingIn' | 'signedOut'>('firebase');

  // A later auth event invalidates unfinished work, including an earlier verification.
  function clear(next: typeof mode.current, message: string | null = null) {
    generation.current++;
    mode.current = next;
    rememberDemo(null);
    setSession(null);
    setError(message);
    setLoading(false);
  }

  async function authenticate(load: () => Promise<Session>) {
    const attempt = ++generation.current;
    setLoading(true);
    setSession(null);
    setError(null);
    try {
      const verified = await load();
      if (attempt !== generation.current) throw new ApiError(401, 'UNAUTHORIZED');
      mode.current = verified.demo ? 'demo' : 'firebase';
      rememberDemo(verified.demo ?? null);
      const token = Object.assign(verified.getToken, {
        onUnauthorized() {
          if (attempt !== generation.current) return;
          clear('signedOut', 'errors.UNAUTHORIZED');
          const auth = getFirebaseClientAuth();
          if (!verified.demo && auth?.currentUser?.uid === verified.user.userId) {
            void signOut(auth).catch(() => setError('common.errorGeneric'));
          }
        },
      });
      savedLanguage.current = verified.user.preferredLanguage;
      setSession({ ...verified, getToken: token });
      setLanguage(verified.user.preferredLanguage);
      setLoading(false);
      return verified.user;
    } catch (cause) {
      if (attempt === generation.current) clear('signedOut', errorKey(cause));
      throw cause;
    }
  }

  useEffect(() => {
    let active = true;
    apiClient
      .health()
      .then((health) => {
        if (!active) return;
        setDemoEnabled(health.demoModeEnabled);
        setSampleAnswers(Boolean(health.sampleAnswers));
      })
      .catch((cause) => {
        if (active) setError(errorKey(cause));
      });

    const demo = readDemo();
    const auth = getFirebaseClientAuth();
    mode.current = demo ? 'demo' : 'firebase';
    if (demo) {
      void authenticate(() => verifyDemo(demo)).catch(() => {});
    } else if (!auth) {
      setLoading(false);
    }
    const unsubscribe =
      auth &&
      onAuthStateChanged(auth, (account) => {
        // Explicit sign-ins verify their own result. Only a Firebase session follows this observer.
        if (!active || mode.current !== 'firebase') return;
        if (!account) clear('firebase');
        else void authenticate(() => verifyFirebase(auth, account)).catch(() => {});
      });
    return () => {
      active = false;
      generation.current++;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!session?.demo) return;
    const timer = setTimeout(
      () => clear('signedOut', 'errors.UNAUTHORIZED'),
      Date.parse(session.demo.expiresAt) - Date.now()
    );
    return () => clearTimeout(timer);
  }, [session]);

  // Serialize changes so an older response cannot overwrite a newer preference.
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    if (!session) return;
    const attempt = generation.current;
    writes.current = writes.current.then(async () => {
      if (attempt !== generation.current || savedLanguage.current === language) return;
      try {
        const { user } = await apiClient.updateMe(session.getToken, {
          preferredLanguage: language,
        });
        if (attempt !== generation.current) return;
        if (user.userId !== session.user.userId || user.preferredLanguage !== language) {
          throw new ApiError(200, 'INVALID_RESPONSE');
        }
        // A preference write can only update this one attribute of the verified profile.
        savedLanguage.current = language;
        setSession({ ...session, user: { ...session.user, preferredLanguage: language } });
        setError(null);
      } catch (cause) {
        if (attempt === generation.current) setError(errorKey(cause));
      }
    });
  }, [language, session]);

  function loginDemo(role: UserRole) {
    const auth = getFirebaseClientAuth();
    clear('demo');
    return authenticate(async () => {
      const attempt = generation.current;
      if (session) void revoke(session);
      if (auth?.currentUser) await signOut(auth);
      const { user, token, expiresAt } = await apiClient.demoLogin(role, language);
      if (attempt !== generation.current) {
        void apiClient.logout(token).catch(() => undefined);
        throw new ApiError(401, 'UNAUTHORIZED');
      }
      return { user, getToken: async () => token, demo: { token, expiresAt } };
    });
  }

  function loginFirebase(signIn: (auth: Auth) => Promise<UserCredential>) {
    clear('signingIn');
    return authenticate(async () => {
      if (session?.demo) void revoke(session);
      const auth = getFirebaseClientAuth();
      if (!auth) throw new ApiError(503, 'UNAVAILABLE');
      const attempt = generation.current;
      const { user } = await signIn(auth);
      if (attempt !== generation.current) {
        if (
          auth.currentUser === user &&
          (mode.current === 'signedOut' || mode.current === 'demo')
        ) {
          await signOut(auth);
        }
        throw new ApiError(401, 'UNAUTHORIZED');
      }
      return verifyFirebase(auth, user);
    });
  }

  async function logout() {
    clear('signedOut');
    const auth = getFirebaseClientAuth();
    const pending = session && revoke(session);
    if (auth?.currentUser) await signOut(auth).catch(() => setError('common.errorGeneric'));
    await pending;
  }

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        token: session?.getToken ?? null,
        loading,
        demoEnabled,
        sampleAnswers,
        error: error ? t(error) : null,
        isFirebaseAvailable: isFirebaseClientConfigured,
        loginDemo,
        loginWithEmail: (email, password) =>
          loginFirebase((auth) => signInWithEmailAndPassword(auth, email, password)),
        loginWithGoogle: () =>
          loginFirebase((auth) => signInWithPopup(auth, new GoogleAuthProvider())),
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
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
