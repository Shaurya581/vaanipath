import { useEffect, useState, useRef } from 'react';
import { Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { apiClient } from '../../services/apiClient';
import { speechFallback } from '../../services/speechFallback';
import type { LanguageCode } from '../../types';
export function AudioPlayer({ text, language }: { text: string; language: LanguageCode }) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const [phase, setPhase] = useState<'idle' | 'loading' | 'playing' | 'paused'>('idle');
  const [notice, setNotice] = useState('');
  const player = useRef<{ stop: () => void; pause: () => void; resume: () => void } | null>(null);
  const serial = useRef(0);
  const cached = useRef<{ key: string; url: string } | null>(null);
  const cacheKey = language + '\u0000' + text;
  function reset() {
    serial.current++;
    player.current?.stop();
    player.current = null;
  }
  useEffect(() => {
    cached.current = null;
    reset();
    setPhase('idle');
    setNotice('');
    return reset;
  }, [cacheKey]);
  async function play() {
    if (!token) return;
    reset();
    const id = serial.current;
    setPhase('loading');
    setNotice('');
    function end() {
      if (id === serial.current) setPhase('idle');
    }
    function fail() {
      if (id === serial.current) {
        setNotice('answer.audioError');
        end();
      }
    }
    function fallback() {
      if (id !== serial.current) return;
      player.current?.stop();
      try {
        setPhase('playing');
        const local = speechFallback(text, language, end, fail);
        player.current = local;
        setNotice(local.missing ? 'answer.voiceMissing' : 'answer.fallbackNotice');
      } catch {
        fail();
      }
    }
    try {
      if (!cached.current || cached.current.key !== cacheKey) {
        const result = await apiClient.synthesizeSpeech(token, text, language);
        if (id !== serial.current) return;
        if (result.fallbackRecommended) return fallback();
        cached.current = {
          key: cacheKey,
          url: 'data:' + result.mimeType + ';base64,' + result.audioBase64,
        };
      }
      if (cached.current.key !== cacheKey) return;
      const audio = new Audio(cached.current.url);
      audio.onended = end;
      audio.onerror = fallback;
      player.current = {
        pause: () => audio.pause(),
        resume: () => void audio.play().catch(fail),
        stop: () => {
          audio.onerror = null;
          audio.onended = null;
          audio.pause();
        },
      };
      await audio.play();
      if (id === serial.current) setPhase('playing');
    } catch {
      fallback();
    }
  }
  function toggle() {
    if (phase === 'playing') {
      player.current?.pause();
      setPhase('paused');
    } else if (phase === 'paused') {
      player.current?.resume();
      setPhase('playing');
    } else void play();
  }
  return (
    <section className="study-panel space-y-4">
      <h2 className="study-heading flex gap-2 items-center">
        <Volume2 className="shrink-0" />
        {t('answer.listenTitle')}
      </h2>
      <div className="flex flex-wrap gap-2">
        <button className="study-action" disabled={phase === 'loading'} onClick={toggle}>
          {phase === 'playing' ? <Pause /> : <Play />}
          {t(
            phase === 'playing'
              ? 'answer.pause'
              : phase === 'loading'
                ? 'answer.loadingAudio'
                : 'answer.play'
          )}
        </button>
        <button className="study-outline" disabled={phase === 'loading'} onClick={play}>
          <RotateCcw />
          {t('answer.replay')}
        </button>
      </div>
      {notice && (
        <p role="status" className="text-muted">
          {t(notice)}
        </p>
      )}
    </section>
  );
}
