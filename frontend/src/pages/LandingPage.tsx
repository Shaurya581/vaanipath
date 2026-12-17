import { ArrowRight, BookOpen, Camera, GraduationCap, Mic, Sparkles, Volume2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { LanguageSelector } from '../components/common/LanguageSelector';
import { PageShell } from '../components/layout/PageShell';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export function LandingPage() {
  const { t } = useLanguage();
  const { loginDemo, loading, error, demoEnabled } = useAuth();
  const navigate = useNavigate();

  const handleDemo = async (role: 'student' | 'teacher') => {
    try {
      await loginDemo(role);
      navigate(role === 'teacher' ? '/teacher' : '/dashboard');
    } catch {
      // AuthProvider exposes a translated error.
    }
  };

  const steps = [
    {
      icon: Camera,
      label: t('landing.cycleSteps.photo'),
      accent: 'bg-soft-yellow-light text-navy',
    },
    { icon: Mic, label: t('landing.cycleSteps.ask'), accent: 'bg-teal-100 text-teal-dark' },
    {
      icon: BookOpen,
      label: t('landing.cycleSteps.understand'),
      accent: 'bg-indigo-100 text-navy',
    },
    {
      icon: Volume2,
      label: t('landing.cycleSteps.listen'),
      accent: 'bg-soft-yellow-light text-navy',
    },
  ];

  return (
    <PageShell>
      <section className="rounded-2xl bg-white border border-slate-200 p-4 sm:p-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 max-w-2xl space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full bg-soft-yellow-light px-3.5 py-1.5 text-xs font-bold text-navy border border-soft-yellow">
              <Sparkles className="h-4 w-4 text-teal-dark" aria-hidden="true" />
              {t('landing.badge')}
            </span>

            <h1 className="text-2xl min-[375px]:text-3xl sm:text-4xl font-extrabold tracking-tight text-navy leading-snug">
              {t('landing.heroTitle')}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
              {t('landing.heroSubtitle')}
            </p>

            <div className="pt-1">
              <LanguageSelector />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
              >
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/auth"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-navy hover:bg-navy-dark text-white font-bold text-base transition-colors"
              >
                <span>{t('landing.ctaStart')}</span>
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>

              {demoEnabled && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemo('student')}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-teal-dark hover:bg-teal-hover text-white font-bold text-base transition-colors disabled:opacity-60"
                  >
                    <GraduationCap className="h-5 w-5" aria-hidden="true" />
                    <span>{t('landing.ctaDemoStudent')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemo('teacher')}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-soft-yellow hover:bg-soft-yellow-dark text-navy font-bold text-base transition-colors disabled:opacity-60"
                  >
                    <span>{t('landing.ctaDemoTeacher')}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-xl font-bold text-navy mb-4">{t('landing.cycleTitle')}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            return (
              <div
                key={step.label}
                className="rounded-xl bg-white border border-slate-200 p-5 flex items-start gap-4"
              >
                <div className={`p-3 rounded-xl shrink-0 ${step.accent}`}>
                  <Icon className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-dark">
                    0{idx + 1}
                  </span>
                  <p className="mt-1 font-bold text-navy">{step.label}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </PageShell>
  );
}
