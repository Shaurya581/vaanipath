import { ScanText, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { apiClient } from '../../services/apiClient';
import { failureKey } from '../../services/useHistory';

interface Props {
  file: File;
  onRead: () => void;
  append: (passage: string) => boolean;
  disabled: boolean;
}

export function NoteReader({ file, onRead, append, disabled }: Props) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const review = useRef<HTMLTextAreaElement>(null);
  const [reading, setReading] = useState(false);
  const [provider, setProvider] = useState<'mac' | 'gemini'>();
  const [text, setText] = useState<string>();
  const [original, setOriginal] = useState<string>();
  const [error, setError] = useState('');
  const [added, setAdded] = useState(false);
  async function read() {
    if (!token || reading) return;
    onRead();
    setReading(true);
    setError('');
    try {
      const result = await apiClient.readNotes(token, file);
      setProvider(result.provider);
      setOriginal(result.original);
      if (!result.text.trim()) setError('reader.empty');
      else setText(result.text);
    } catch (err) {
      setError(failureKey(err));
    } finally {
      setReading(false);
    }
  }
  function insert() {
    const box = review.current;
    if (!box || text === undefined) return;
    const passage = (
      box.selectionStart === box.selectionEnd
        ? text
        : text.slice(box.selectionStart, box.selectionEnd)
    ).trim();
    if (!passage) return;
    const ok = append(passage);
    setAdded(ok);
    setError(ok ? '' : 'reader.limit');
  }

  return (
    <section className="study-panel space-y-3">
      <p className="text-sm text-muted">
        {t(text === undefined ? 'reader.hint' : 'reader.private')}
      </p>
      {provider === 'mac' && (
        <p className="rounded-xl p-3 text-sm bg-soft-yellow-light text-navy">{t('reader.local')}</p>
      )}
      {text !== undefined ? (
        <div className="space-y-3">
          <label htmlFor="review" className="study-heading">
            {t('reader.title')}
          </label>
          <textarea
            id="review"
            ref={review}
            dir="auto"
            rows={8}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setError('');
              setAdded(false);
            }}
            aria-describedby="review-help"
            className="mt-2 w-full rounded-xl border border-slate-500 p-3 leading-relaxed"
          />
          {original && (
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-teal-dark">
                {t('reader.compare')}
              </summary>
              <p dir="auto" className="whitespace-pre-wrap text-sm max-h-64 overflow-auto">
                {original}
              </p>
            </details>
          )}
          <p id="review-help" className="text-sm text-muted">
            {t('reader.review')}
          </p>
          <button
            type="button"
            disabled={disabled || !text.trim()}
            onClick={insert}
            className="study-action w-full"
          >
            <Plus />
            {t('reader.add')}
          </button>
          {added && (
            <p role="status" className="text-teal-dark">
              {t('reader.added')}
            </p>
          )}
        </div>
      ) : (
        <button
          className="study-action w-full"
          type="button"
          onClick={read}
          disabled={reading || disabled}
        >
          <ScanText />
          <span aria-live="polite">{t(reading ? 'reader.reading' : 'reader.read')}</span>
        </button>
      )}
      {error && (
        <p role="alert" className="text-red-800">
          {t(error)}
        </p>
      )}
    </section>
  );
}
