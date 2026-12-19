import { StartQuiz } from '../components/quiz/StartQuiz';
import { Link, useParams } from 'react-router-dom';
import { BookOpen, Plus } from 'lucide-react';
import { PageShell } from '../components/layout/PageShell';
import { AudioPlayer } from '../components/common/AudioPlayer';
import { useHistory } from '../services/useHistory';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGES } from '../i18n';
export function AnswerPage() {
  const { questionId } = useParams();
  const { questions, error, retry } = useHistory(50, questionId);
  const { t } = useLanguage();
  const record = questions?.find((q) => q.questionId === questionId);
  const a = record?.aiResponse;
  const lang = LANGUAGES.find((l) => l.code === record?.language)?.htmlLang;
  return (
    <PageShell>
      <div className="mx-auto max-w-5xl space-y-5">
        <h1 className="study-title">{t('answer.title')}</h1>
        {record && a ? (
          <>
            <p lang={lang} className="text-lg text-muted">
              {record.questionText}
            </p>
            <div className="grid gap-5 lg:grid-cols-[3fr_2fr] items-start">
              <article className="study-panel space-y-6">
                <section>
                  <h2 className="study-heading text-teal-dark">
                    {t(a.isAvailableInText ? 'answer.directAnswer' : 'answer.notInText')}
                  </h2>
                  <p lang={lang} className="text-xl leading-relaxed font-medium mt-2">
                    {a.directAnswer}
                  </p>
                  {a.needsClearerUpload && (
                    <p role="status" lang={lang} className="mt-3 rounded-lg border border-soft-yellow bg-soft-yellow-light p-3 text-navy">
                      {t('answer.clearerUpload')}
                    </p>
                  )}
                </section>
                {a.outsideMaterialExplanation && (
                  <section className="border-t border-border pt-5">
                    <h2 className="study-heading">{t('answer.outsideMaterial')}</h2>
                    <p lang={lang} className="mt-2 leading-relaxed">{a.outsideMaterialExplanation}</p>
                  </section>
                )}
                {a.isAvailableInText && (
                  <>
                    <section className="border-t border-border pt-5">
                      <h2 className="study-heading">{t('answer.stepByStep')}</h2>
                      <ol
                        lang={lang}
                        className="mt-3 space-y-3 list-decimal pl-6 marker:font-bold marker:text-teal-dark"
                      >
                        {a.stepByStepExplanation.map((s, i) => (
                          <li key={i} className="pl-1 leading-7">
                            {s}
                          </li>
                        ))}
                      </ol>
                    </section>
                    <section>
                      <h2 className="study-heading">{t('answer.concepts')}</h2>
                      <ul lang={lang} className="mt-3 flex gap-2 flex-wrap">
                        {a.importantConcepts.map((s, i) => (
                          <li
                            className="bg-teal-50 text-teal-dark font-semibold rounded-lg px-3 py-2"
                            key={i}
                          >
                            {s}
                          </li>
                        ))}
                      </ul>
                    </section>
                    {a.textbookReference && (
                      <section className="bg-soft-yellow-light text-navy p-4 rounded-xl">
                        <h2 className="flex gap-2 font-bold items-center">
                          <BookOpen className="shrink-0" />
                          {t('answer.reference')}
                        </h2>
                        <p lang={lang} className="mt-2">
                          {a.textbookReference}
                        </p>
                      </section>
                    )}
                  </>
                )}
              </article>
              <div className="space-y-4">
                <AudioPlayer
                  key={record.questionId}
                  language={record.language}
                  text={[a.directAnswer, ...a.stepByStepExplanation].join(' \n')}
                />
                <StartQuiz label="answer.quizCta" questionId={record.questionId} />
                <Link className="study-outline w-full" to="/solve">
                  <Plus />
                  {t('answer.askAnother')}
                </Link>
              </div>
            </div>
          </>
        ) : error ? (
          <div role="alert">
            {t(error)}{' '}
            <button className="study-outline" onClick={retry}>
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <p role="status">{t(questions ? 'errors.NOT_FOUND' : 'common.loading')}</p>
        )}
      </div>
    </PageShell>
  );
}
