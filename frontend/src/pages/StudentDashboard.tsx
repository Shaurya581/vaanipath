import { StartQuiz } from '../components/quiz/StartQuiz';
import { ArrowRight, BookOpen, History, Leaf, MessageCircleQuestion, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageShell } from '../components/layout/PageShell';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useHistory } from '../services/useHistory';
import { LANGUAGES } from '../i18n';

export function StudentDashboard() {
  const { t, language } = useLanguage();
  const { user } = useAuth();
  const { questions, error, retry } = useHistory();
  return (
    <PageShell>
      <div className="mx-auto max-w-4xl space-y-7">
        <h1 className="study-title">
          {t('dashboard.welcome')}
          {!user?.isDemo && user?.name ? ', ' + user.name : ''}
        </h1>
        <section className="relative isolate overflow-hidden rounded-3xl bg-navy p-6 sm:p-9 text-white">
          <div
            aria-hidden="true"
            className="absolute -z-10 -right-10 -bottom-14 text-teal-200 opacity-10 sm:opacity-25"
          >
            <Leaf size={300} strokeWidth={0.8} />
          </div>
          <div className="flex items-center gap-2 text-soft-yellow text-sm font-bold">
            <BookOpen size={20} />
            {t('dashboard.chapterCardTitle')}
          </div>
          <h2 className="mt-3 max-w-lg text-2xl sm:text-3xl leading-snug font-bold">
            {t('dashboard.chapterName')}
          </h2>
          <div className="mt-6 flex flex-wrap gap-3 items-center">
            <Link
              className="inline-flex items-center gap-2 px-5 py-3 bg-soft-yellow hover:bg-soft-yellow-dark rounded-xl text-navy font-bold"
              to="/solve"
            >
              <Plus className="shrink-0" />
              {t('dashboard.askDoubt')}
            </Link>
            <StartQuiz label="dashboard.takeQuiz" />
          </div>
        </section>
        <section>
          <h2 className="study-heading flex items-center gap-2 mb-3">
            <History className="text-teal-dark" />
            {t('dashboard.recentTitle')}
          </h2>
          <div className="rounded-2xl border border-border bg-white divide-y divide-border">
            {error ? (
              <div role="alert" className="p-5">
                {t(error)}{' '}
                <button className="study-outline" onClick={retry}>
                  {t('common.retry')}
                </button>
              </div>
            ) : !questions ? (
              <p role="status" className="p-5">
                {t('common.loading')}
              </p>
            ) : !questions.length ? (
              <div className="p-8 text-center text-muted">
                <MessageCircleQuestion size={32} className="mx-auto mb-3 text-teal-dark" />
                {t('dashboard.noRecent')}
              </div>
            ) : (
              questions.map((q) => (
                <Link
                  key={q.questionId}
                  to={'/answer/' + encodeURIComponent(q.questionId)}
                  className="flex items-center gap-4 p-5 hover:bg-teal-50"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-navy font-semibold">{q.questionText}</p>
                    <p className="mt-1 text-sm text-muted">
                      {new Date(q.createdAt).toLocaleDateString(
                        LANGUAGES.find((l) => l.code === language)?.htmlLang
                      )}{' '}
                      · {LANGUAGES.find((l) => l.code === q.language)?.label}
                    </p>
                  </div>
                  <span className="hidden sm:block text-teal-dark font-semibold">
                    {t('dashboard.viewAnswer')}
                  </span>
                  <ArrowRight className="text-teal-dark shrink-0" />
                </Link>
              ))
            )}
          </div>
        </section>
      </div>
    </PageShell>
  );
}
