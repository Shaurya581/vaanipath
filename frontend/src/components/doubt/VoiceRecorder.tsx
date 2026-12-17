import { Mic, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { failureKey } from '../../services/useHistory';

export function VoiceRecorder({
  onText,
  onBusy,
}: {
  onText: (s: string) => void;
  onBusy: (b: boolean) => void;
}) {
  const { t, language } = useLanguage();
  const { token } = useAuth();
  const [phase, setPhase] = useState<'idle' | 'asking' | 'recording' | 'sending'>('idle');
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  function release() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    recorder.current = null;
  }
  useEffect(
    () => () => {
      generation.current++;
      release();
    },
    []
  );
  async function start() {
    if (!token || phase !== 'idle') return;
    const id = ++generation.current;
    setError('');
    onBusy(true);
    setPhase('asking');
    function finish(key = '') {
      if (id !== generation.current) return;
      generation.current++;
      release();
      setError(key);
      setPhase('idle');
      onBusy(false);
    }
    try {
      const source = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (id !== generation.current) {
        source.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = source;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(
        (type) => MediaRecorder.isTypeSupported?.(type)
      );
      const media = new MediaRecorder(source, mimeType ? { mimeType } : undefined);
      recorder.current = media;
      const chunks: Blob[] = [];
      let bytes = 0;
      media.ondataavailable = (e) => {
        bytes += e.data.size;
        if (bytes > 10 * 1024 * 1024) {
          finish('errors.PAYLOAD_TOO_LARGE');
          return;
        }
        chunks.push(e.data);
      };
      media.onerror = () => finish('doubtSolver.micError');
      media.onstop = async () => {
        if (id !== generation.current) return;
        release();
        if (!bytes) return finish('doubtSolver.micError');
        setPhase('sending');
        try {
          const audio = new Blob(chunks, { type: media.mimeType || chunks[0].type });
          const { transcript } = await apiClient.transcribeAudio(token, audio, language);
          if (id === generation.current) onText(transcript);
          finish();
        } catch (err) {
          finish(failureKey(err));
        }
      };
      media.start(1000);
      setPhase('recording');
    } catch {
      finish('doubtSolver.micError');
    }
  }
  const recording = phase === 'recording';
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={phase === 'asking' || phase === 'sending'}
        onClick={() => {
          if (recording) {
            if (recorder.current?.state === 'recording') recorder.current.stop();
          } else void start();
        }}
        className={recording ? 'study-action bg-red-700 hover:bg-red-800' : 'study-outline'}
      >
        {recording ? <Square fill="currentColor" size={16} /> : <Mic />}
        <span aria-live="polite">
          {t(
            recording
              ? 'doubtSolver.micStop'
              : phase === 'sending'
                ? 'doubtSolver.transcribing'
                : phase === 'asking'
                  ? 'common.loading'
                  : 'doubtSolver.micStart'
          )}
        </span>
      </button>
      {error && (
        <p role="alert" className="text-red-700">
          {t(error)}
        </p>
      )}
    </div>
  );
}
