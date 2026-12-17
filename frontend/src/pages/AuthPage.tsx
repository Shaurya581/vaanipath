import { GraduationCap, LogIn, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { PageShell } from '../components/layout/PageShell';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export function AuthPage() {
  const { t } = useLanguage();
  const {
    loginDemo,
    loginWithEmail,
    loginWithGoogle,
    isFirebaseAvailable,
    demoEnabled,
    loading,
    error,
    clearError,
  } = useAuth();
  const navigate = useNavigate();

  const [invalid, setInvalid] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleEmailSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    clearError();
    if (!e.currentTarget.checkValidity()) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    try {
      const profile = await loginWithEmail(email, password);
      navigate(profile.role === 'teacher' ? '/teacher' : '/dashboard');
    } catch {
      // Error state is handled by AuthContext
    }
  };

  const handleGoogle = async () => {
    clearError();
    setInvalid(false);
    try {
      const profile = await loginWithGoogle();
      navigate(profile.role === 'teacher' ? '/teacher' : '/dashboard');
    } catch {
      // Error state is handled by AuthContext
    }
  };

  const handleDemo = async (role: 'student' | 'teacher') => {
    clearError();
    setInvalid(false);
    try {
      await loginDemo(role);
      navigate(role === 'teacher' ? '/teacher' : '/dashboard');
    } catch {
      // Error state is handled by AuthContext
    }
  };

  return (
    <PageShell>
      <div className="max-w-md mx-auto rounded-2xl bg-white border border-slate-200 p-6 sm:p-8">
        <div className="text-center space-y-2 mb-6">
          <h1 className="text-2xl font-extrabold text-navy">{t('auth.title')}</h1>
          <p className="text-sm text-slate-600">
            {t(demoEnabled ? 'auth.subtitle' : 'auth.signInOnly')}
          </p>
        </div>

        {(error || invalid) && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
          >
            {invalid ? t('auth.invalidFields') : error}
          </div>
        )}

        {isFirebaseAvailable ? (
          <form noValidate onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label htmlFor="auth-email" className="block text-sm font-semibold text-navy mb-1">
                {t('auth.emailLabel')}
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-slate-500 px-3.5 py-2 text-base focus:border-teal-dark"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-sm font-semibold text-navy mb-1">
                {t('auth.passwordLabel')}
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-slate-500 px-3.5 py-2 text-base focus:border-teal-dark"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-navy hover:bg-navy-dark text-white font-bold transition-colors disabled:opacity-60"
            >
              <LogIn className="h-5 w-5" aria-hidden="true" />
              <span>{t('auth.signInBtn')}</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogle}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl border border-slate-500 bg-white hover:bg-slate-50 text-navy font-bold transition-colors disabled:opacity-60"
            >
              <span>{t('auth.googleBtn')}</span>
            </button>
          </form>
        ) : (
          <div className="rounded-xl bg-soft-yellow-light border border-soft-yellow px-4 py-3 text-sm font-medium text-navy mb-5">
            {t(demoEnabled ? 'auth.firebaseUnavailable' : 'auth.unavailable')}
          </div>
        )}

        {demoEnabled && (
          <>
            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {t('auth.demoDivider')}
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <div className="space-y-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemo('student')}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-teal-dark hover:bg-teal-hover text-white font-bold transition-colors disabled:opacity-60"
              >
                <GraduationCap className="h-5 w-5" aria-hidden="true" />
                <span>{t('auth.demoStudent')}</span>
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleDemo('teacher')}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-soft-yellow hover:bg-soft-yellow-dark text-navy font-bold transition-colors disabled:opacity-60"
              >
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                <span>{t('auth.demoTeacher')}</span>
              </button>
            </div>
          </>
        )}

        {loading && <LoadingSpinner label={t('common.loading')} />}
      </div>
    </PageShell>
  );
}
