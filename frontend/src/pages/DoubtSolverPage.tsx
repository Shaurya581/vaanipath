import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen } from 'lucide-react';
import { PageShell } from '../components/layout/PageShell';
import { ImageUploader } from '../components/doubt/ImageUploader';
import { VoiceRecorder } from '../components/doubt/VoiceRecorder';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiClient } from '../services/apiClient';
import { failureKey, latestAnswer } from '../services/useHistory';
export function DoubtSolverPage() {
  const { token, user } = useAuth();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const blocked = busy || sending || !text.trim() || text.length > 1000;
  async function submit() {
    if (!token || blocked) return;
    setSending(true);
    setError('');
    try {
      const answer = await apiClient.solveDoubt(token, {
        language,
        chapterId: 'class7-science-ch1',
        questionText: text.trim(),
        image: file,
      });
      if (!active.current) return;
      if (answer.userId !== user?.userId) throw new Error('Mismatched answer owner');
      latestAnswer.set(token, answer);
      navigate('/answer/' + encodeURIComponent(answer.questionId));
    } catch (err) {
      setError(failureKey(err));
      setSending(false);
    }
  }
  return (
    <PageShell>
      <div className="mx-auto max-w-5xl">
        <h1 className="study-title">{t('doubtSolver.title')}</h1>
        <p className="text-muted mt-2">{t('doubtSolver.subtitle')}</p>
        <p className="flex gap-2 items-center mt-5 text-teal-dark font-semibold">
          <BookOpen className="shrink-0" />
          {t('dashboard.chapterName')}
        </p>
        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <fieldset disabled={sending} className="grid md:grid-cols-[2fr_3fr] gap-5 min-w-0">
            <ImageUploader file={file} onChange={setFile} />
            <div className="study-panel space-y-4">
              <label htmlFor="question" className="study-heading block">
                {t('doubtSolver.questionLabel')}
              </label>
              <VoiceRecorder
                onBusy={setBusy}
                onText={(value) => setText((old) => (old ? old + ' ' + value : value))}
              />
              <textarea
                id="question"
                rows={5}
                aria-describedby="count"
                aria-invalid={text.length > 1000}
                className="w-full rounded-xl border border-slate-500 p-4 placeholder:text-slate-600"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t('doubtSolver.questionPlaceholder')}
              />
              <p id="count" className={text.length > 1000 ? 'text-red-700' : 'text-muted'}>
                {text.length} / 1000
              </p>
              {error && (
                <p role="alert" className="text-red-700">
                  {t(error)}
                </p>
              )}
              <button type="submit" className="study-action w-full" disabled={blocked}>
                <span aria-live="polite">
                  {t(sending ? 'doubtSolver.solving' : 'doubtSolver.submitBtn')}
                </span>
                <ArrowRight />
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </PageShell>
  );
}
