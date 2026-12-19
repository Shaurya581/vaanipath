import { ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { PageShell } from '../components/layout/PageShell';
import { LessonPreview } from '../components/landing/LessonPreview';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import './landing.css';

export function LandingPage() {
  const { t } = useLanguage();
  const { loginDemo, loading, error, demoEnabled, user } = useAuth();
  const navigate = useNavigate();
  async function handleDemo(role: 'student' | 'teacher') {
    try {
      await loginDemo(role);
      navigate(role === 'teacher' ? '/teacher' : '/dashboard');
    } catch {
      // AuthProvider exposes a translated error.
    }
  }
  const showDemo = demoEnabled && !user;
  return (
    <PageShell teacherDemo={showDemo ? () => void handleDemo('teacher') : undefined}>
      <section className="intro">
        <p className="chapter-label">{t('landing.badge')}</p>
        <h1>
          {t('landing.heroTitle')} <span>{t('landing.heroAccent')}</span>
        </h1>
        <p className="intro-copy">{t('landing.heroSubtitle')}</p>
        {error && (
          <p role="alert" className="mt-4 text-red-800">
            {error}
          </p>
        )}
        <div className="intro-actions">
          <Link
            className="study-action"
            to={!user ? '/auth' : user.role === 'teacher' ? '/teacher' : '/dashboard'}
          >
            {t(
              !user ? 'landing.ctaStart' : user.role === 'teacher' ? 'nav.teacher' : 'nav.dashboard'
            )}
            <ArrowRight />
          </Link>
          {showDemo && (
            <button
              disabled={loading}
              type="button"
              className="study-outline"
              onClick={() => void handleDemo('student')}
            >
              {t('landing.ctaDemoStudent')}
            </button>
          )}
        </div>
      </section>
      <LessonPreview />
    </PageShell>
  );
}
