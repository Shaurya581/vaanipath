import { useEffect, useState } from 'react';
import { BookOpen, ChartNoAxesColumn, History, MessagesSquare, Lightbulb } from 'lucide-react';
import { PageShell } from '../components/layout/PageShell';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiClient } from '../services/apiClient';
import { failureKey } from '../services/useHistory';
import { LANGUAGES } from '../i18n';
import type { TeacherAnalytics } from '../types';

// Never display raw sample questions, unknown model labels or document identifiers.
const topics = new Set([
  'Chlorophyll',
  'Photosynthesis',
  'Stomata',
  'Parasitism',
  'Symbiosis',
  'Nitrogen fixation',
  'Saprotrophs',
  'Nutrition',
]);
function topicKey(label: string) {
  return 'topics.' + (topics.has(label) ? label : 'general');
}

function Bars({ rows, total }: { rows: { label: string; count: number }[]; total?: number }) {
  const { t } = useLanguage();
  const scale = Math.max(1, total ?? 0, ...rows.map((row) => row.count));
  if (!rows.length) return <p className="text-muted">{t('teacher.empty')}</p>;
  return (
    <ul className="space-y-4">
      {rows.map(({ label, count }, i) => (
        <li key={i}>
          <div className="flex items-baseline gap-3 justify-between mb-2">
            <span className="font-semibold">{label}</span>
            <strong className="text-navy tabular-nums">{count}</strong>
          </div>
          <div aria-hidden="true" className="h-2.5 rounded-full bg-teal-50 overflow-hidden">
            <div
              className="h-full bg-teal-dark rounded-full"
              style={{ width: (100 * count) / scale + '%' }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Report({ data }: { data: TeacherAnalytics }) {
  const { language, t } = useLanguage();
  const date = new Intl.DateTimeFormat(LANGUAGES.find((l) => l.code === language)?.htmlLang, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const title = 'study-heading flex gap-2 items-center mb-5';
  return (
    <>
      <div className="grid md:grid-cols-[2fr_3fr] gap-5">
        <section className="bg-navy rounded-xl text-white p-8 min-w-0 flex flex-col justify-center">
          <h2 className="font-bold flex items-center gap-3">
            <MessagesSquare className="text-soft-yellow shrink-0" />
            {t('teacher.totalQuestions')}
          </h2>
          <strong className="mt-4 text-6xl tracking-tight tabular-nums text-soft-yellow">
            {data.totalQuestions}
          </strong>
        </section>
        <section className="study-panel">
          <h2 className={title}>
            <BookOpen className="shrink-0 text-teal-dark" />
            {t('teacher.chapterDist')}
          </h2>
          <Bars
            total={data.totalQuestions}
            rows={data.chapterDistribution.map((c) => ({
              label: t(
                c.chapterId === 'class7-science-ch1'
                  ? 'teacher.sampleChapter'
                  : 'teacher.otherChapter'
              ),
              count: c.count,
            }))}
          />
        </section>
      </div>
      {data.totalQuestions === 0 && (
        <p role="status" className="text-muted">
          {t('teacher.noData')}
        </p>
      )}
      <div className="grid md:grid-cols-2 gap-5">
        <section className="study-panel">
          <h2 className={title}>
            <ChartNoAxesColumn className="shrink-0 text-teal-dark" />
            {t('teacher.topDoubts')}
          </h2>
          <Bars
            rows={data.topDoubts.map((row) => ({
              label: t(topicKey(row.topic)),
              count: row.count,
            }))}
          />
        </section>
        <section className="study-panel">
          <h2 className={title}>
            <Lightbulb className="shrink-0 text-teal-dark" />
            {t('teacher.misunderstood')}
          </h2>
          <Bars
            rows={data.misunderstoodConcepts.map((row) => ({
              label: t(topicKey(row.concept)),
              count: row.count,
            }))}
          />
        </section>
      </div>
      <section className="study-panel">
        <h2 className={title}>
          <History className="shrink-0 text-teal-dark" />
          {t('teacher.recentQuestions')}
        </h2>
        {!data.recentQuestions.length ? (
          <p className="text-muted">{t('teacher.empty')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.recentQuestions.map((row, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="font-semibold flex-1 min-w-32">
                  {t(topicKey(row.questionText))}
                </span>
                <span className="rounded-full bg-teal-50 text-teal-dark px-3 py-1 text-sm font-semibold">
                  {LANGUAGES.find((l) => l.code === row.language)?.label}
                </span>
                <time className="text-sm text-muted">{date.format(new Date(row.createdAt))}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
export function TeacherDashboard() {
  const { user, token } = useAuth();
  const { t } = useLanguage();
  const [data, setData] = useState<TeacherAnalytics>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!token || user?.role !== 'teacher') return;
    let current = true;
    setError('');
    apiClient
      .getTeacherAnalytics(token)
      .then((report) => {
        if (current) setData(report);
      })
      .catch((err) => {
        if (current) setError(failureKey(err));
      });
    return () => {
      current = false;
    };
  }, [token, user?.role, attempt]);
  if (!token || user?.role !== 'teacher') return null;
  return (
    <PageShell>
      <div className="max-w-5xl mx-auto space-y-5">
        <div>
          <h1 className="study-title">{t('teacher.title')}</h1>
          <p className="text-muted mt-2">{t('teacher.subtitle')}</p>
        </div>
        {error ? (
          <div role="alert" className="study-panel space-y-4">
            <p className="text-red-800">{t(error)}</p>
            <button className="study-outline" onClick={() => retry((n) => n + 1)}>
              {t('common.retry')}
            </button>
          </div>
        ) : data ? (
          <Report data={data} />
        ) : (
          <p role="status" className="study-panel">
            {t('teacher.loading')}
          </p>
        )}
      </div>
    </PageShell>
  );
}
