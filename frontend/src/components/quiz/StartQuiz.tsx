import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { apiClient, ApiError } from '../../services/apiClient';
import { failureKey } from '../../services/useHistory';

type PublicQuiz = Awaited<ReturnType<typeof apiClient.generateQuiz>>;
// One active public quiz per verified session. Never persist keys or scores.
export const activeQuiz = new WeakMap<() => Promise<string>, PublicQuiz>();

export function StartQuiz({ label, questionId }: { label: string; questionId?: string }) {
  const { token } = useAuth();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const pending = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(
    () => () => {
      pending.current = false;
    },
    []
  );
  async function start() {
    if (!token || pending.current) return;
    pending.current = true;
    setLoading(true);
    setError('');
    try {
      const quiz = await apiClient.generateQuiz(token, {
        language,
        questionId,
      });
      if (!pending.current) return;
      if (quiz.language !== language || new Set(quiz.questions.map((q) => q.id)).size !== 3)
        throw new ApiError(200, 'INVALID_RESPONSE');
      activeQuiz.set(token, quiz);
      navigate('/quiz/' + encodeURIComponent(quiz.quizId));
    } catch (e) {
      if (pending.current) setError(failureKey(e));
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }
  return (
    <div>
      <button className="study-outline w-full" disabled={loading || !questionId} onClick={start}>
        <ListChecks />
        <span aria-live="polite">{t(loading ? 'quiz.generating' : questionId ? label : 'quiz.askFirst')}</span>
      </button>
      {error && (
        <p role="alert" className="mt-2 rounded-xl p-3 bg-red-50 text-red-800">
          {t(error)}
        </p>
      )}
    </div>
  );
}
