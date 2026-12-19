import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Trophy, ArrowLeft, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { PageShell } from '../components/layout/PageShell';
import { activeQuiz, StartQuiz } from '../components/quiz/StartQuiz';
import { apiClient, ApiError } from '../services/apiClient';
import { failureKey } from '../services/useHistory';
import { LANGUAGES } from '../i18n';

type Result = Awaited<ReturnType<typeof apiClient.submitQuiz>>;
export function QuizPage() {
  const { quizId } = useParams();
  return (
    <PageShell>
      <Attempt key={quizId} quizId={quizId} />
    </PageShell>
  );
}
function Attempt({ quizId }: { quizId?: string }) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const [quiz] = useState(() => (token ? activeQuiz.get(token) : undefined));
  const [answers, setAnswers] = useState([-1, -1, -1]);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const locked = useRef(false);
  const score = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (result) score.current?.focus();
  }, [result]);
  const answered = answers.filter((a) => a >= 0).length;
  async function submit() {
    if (!token || !quiz || locked.current || answered !== 3 || activeQuiz.get(token) !== quiz)
      return;
    locked.current = true;
    activeQuiz.delete(token);
    setBusy(true);
    setError('');
    try {
      const grade = await apiClient.submitQuiz(token, quiz.quizId, answers);
      if (
        grade.quizId !== quiz.quizId ||
        grade.results.some(
          (r, i) =>
            r.id !== quiz.questions[i].id ||
            r.selectedIndex !== answers[i] ||
            r.isCorrect !== (r.selectedIndex === r.correctIndex)
        ) ||
        grade.score !== grade.results.filter((r) => r.isCorrect).length
      )
        throw new ApiError(200, 'INVALID_RESPONSE');
      setResult(grade);
    } catch (e) {
      const terminal =
        e instanceof ApiError &&
        (e.code === 'INVALID_RESPONSE' || [403, 404, 409].includes(e.status));
      setError(e instanceof ApiError && e.status === 409 ? 'quiz.already' : failureKey(e));
      setClosed(terminal);
      if (!terminal) {
        if (!activeQuiz.has(token)) activeQuiz.set(token, quiz);
        locked.current = false;
      }
    } finally {
      setBusy(false);
    }
  }
  const locale = LANGUAGES.find((l) => l.code === quiz?.language);
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <Link className="inline-flex gap-2 items-center font-bold text-teal-dark" to="/dashboard">
        <ArrowLeft className="shrink-0" />
        {t('quiz.backDashboard')}
      </Link>
      <h1 className="study-title">{t('quiz.title')}</h1>
      {!quiz || quiz.quizId !== quizId || closed ? (
        <section className="study-panel space-y-4">
          <p role="alert">{t(error || 'quiz.missing')}</p>
          <StartQuiz label="quiz.newQuiz" />
        </section>
      ) : (
        <>
          <section className="bg-navy text-white rounded-xl p-5 sm:p-7">
            {result ? (
              <div className="flex items-center gap-4">
                <Trophy className="size-10 text-soft-yellow shrink-0" />
                <h2 ref={score} tabIndex={-1} className="font-bold text-xl flex-1">
                  {t('quiz.scoreTitle')}
                </h2>
                <strong className="text-3xl text-soft-yellow whitespace-nowrap">
                  {result.score} / {result.total}
                </strong>
              </div>
            ) : (
              <>
                <div className="flex gap-2 items-center justify-between font-semibold">
                  <span>
                    {t('quiz.subtitle')} · {locale?.label}
                  </span>
                  <span className="text-soft-yellow whitespace-nowrap" aria-live="polite">
                    {answered} / 3
                  </span>
                </div>
                <div className="flex gap-2 mt-4" aria-hidden="true">
                  {answers.map((a, i) => (
                    <span
                      key={i}
                      className={
                        'flex-1 h-2 rounded-full ' + (a >= 0 ? 'bg-soft-yellow' : 'bg-white/25')
                      }
                    />
                  ))}
                </div>
              </>
            )}
          </section>
          <form
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {quiz.questions.map((q, i) => {
              const grade = result?.results[i];
              return (
                <fieldset disabled={busy || !!grade} key={q.id} className="study-panel">
                  <legend className="sr-only">
                    {t('quiz.questionOf')} {i + 1}. {q.question}
                  </legend>
                  <div className="flex flex-wrap items-center gap-2 justify-between font-bold text-teal-dark">
                    <span>
                      {t('quiz.questionOf')} {i + 1}
                    </span>
                    {grade && (
                      <span
                        className={
                          'flex items-center gap-2 ' +
                          (grade.isCorrect ? 'text-teal-dark' : 'text-red-800')
                        }
                      >
                        {grade.isCorrect ? <CheckCircle2 /> : <XCircle />}
                        {t(grade.isCorrect ? 'quiz.correct' : 'quiz.incorrect')}
                      </span>
                    )}
                  </div>
                  <h2 lang={locale?.htmlLang} className="study-heading mt-2 mb-4">
                    {q.question}
                  </h2>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {q.options.map((option, j) => {
                      const chosen = answers[i] === j;
                      const correct = grade?.correctIndex === j;
                      const color = correct
                        ? 'bg-teal-50 border-teal-dark'
                        : chosen
                          ? grade
                            ? 'bg-red-50 border-red-700'
                            : 'bg-soft-yellow-light border-navy'
                          : 'border-slate-300';
                      return (
                        <label
                          key={j}
                          className={
                            'min-h-16 min-w-0 flex items-center gap-3 p-3 rounded-xl border-2 text-navy font-semibold focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-teal-dark ' +
                            color +
                            (!grade && !busy ? ' cursor-pointer hover:border-teal-dark' : '')
                          }
                        >
                          <input
                            className="size-5 shrink-0 accent-navy"
                            type="radio"
                            name={q.id}
                            checked={chosen}
                            onChange={() =>
                              setAnswers((prev) => prev.map((a, k) => (k === i ? j : a)))
                            }
                          />
                          <span className="min-w-0">
                            <span lang={locale?.htmlLang}>{option}</span>
                            {grade && (
                              <span className="block text-sm font-bold">
                                {correct ? t('quiz.rightAnswer') : ''}
                                {correct && chosen ? ' · ' : ''}
                                {chosen ? t('quiz.yours') : ''}
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {grade && (
                    <div className="mt-5 border-t border-border pt-4">
                      <h3 className="font-bold text-navy">{t('quiz.explanation')}</h3>
                      <p lang={locale?.htmlLang} className="mt-1 leading-7">
                        {grade.explanation}
                      </p>
                    </div>
                  )}
                </fieldset>
              );
            })}
            {error && (
              <p role="alert" className="text-red-800">
                {t(error)}
              </p>
            )}
            {!result && (
              <button
                className="study-action w-full"
                type="submit"
                disabled={busy || answered !== 3}
              >
                {t(busy ? 'quiz.submitting' : 'quiz.submitBtn')}
              </button>
            )}
          </form>
          {result && (
            <Link className="study-outline w-full" to="/solve">
              <Plus />
              {t('answer.askAnother')}
            </Link>
          )}
        </>
      )}
    </div>
  );
}
