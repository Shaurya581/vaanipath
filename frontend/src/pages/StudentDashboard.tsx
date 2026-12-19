import { StartQuiz } from '../components/quiz/StartQuiz';
import { ArrowRight, BookOpen, History, MessageCircleQuestion, Plus } from 'lucide-react';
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
      <div className="mx-auto max-w-5xl space-y-7">
        <h1 className="study-title">
          {t('dashboard.welcome')}
          {!user?.isDemo && user?.name ? ', ' + user.name : ''}
        </h1>
        <section className="border border-border rounded-xl bg-white p-6 sm:p-8 text-navy">
          <div className="flex items-center gap-2 text-teal-dark text-sm font-bold">
            <BookOpen size={20} />
            {t('dashboard.chapterCardTitle')}
          </div>
          <h2 className="mt-3 max-w-lg text-2xl sm:text-3xl leading-snug font-extrabold text-balance">
            {t('dashboard.chapterName')}
          </h2>
          <div className="mt-6 flex flex-wrap gap-3 items-center">
            <Link className="study-action" to="/solve">
              <Plus className="shrink-0" />
              {t('dashboard.askDoubt')}
            </Link>
            <StartQuiz label="dashboard.takeQuiz" questionId={questions?.[0]?.questionId} />
          </div>
        </section>
        <section>
          <h2 className="study-heading flex items-center gap-2 mb-3">
            <History className="text-teal-dark" />
            {t('dashboard.recentTitle')}
          </h2>
          <div className="rounded-xl border border-border bg-white divide-y divide-border">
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
              <div className="p-10 text-center text-muted">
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
