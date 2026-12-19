import { ArrowRight, BookOpen, Mic, Pause, Play, Volume2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { hasLandingRecording, landingAudioAsset } from '../../services/landingAudioAssets';
import { PlantDiagram } from './PlantDiagram';

function ExampleAudio() {
  const { language, t } = useLanguage();
  const recorded = hasLandingRecording(language);
  const noticeId = useId();
  const player = useRef<HTMLAudioElement>(null);
  const isPlaying = useRef(false);
  const [phase, setPhase] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [notice, setNotice] = useState(recorded ? '' : 'landing.audioUnavailable');
  useEffect(() => {
    const audio = player.current;
    return () => {
      if (isPlaying.current) audio?.pause();
    };
  }, []);
  function toggle() {
    const audio = player.current;
    if (!audio) return;
    if (phase === 'playing') {
      audio.pause();
      isPlaying.current = false;
      setPhase('paused');
      return;
    }
    setNotice('');
    void audio.play().then(() => {
      isPlaying.current = true;
      setPhase('playing');
    }).catch(fail);
  }
  function fail() {
    isPlaying.current = false;
    setPhase('idle');
    setNotice('landing.audioUnavailable');
  }
  return (
    <>
      <button
        type="button"
        className="example-audio"
        disabled={!recorded}
        aria-describedby={notice ? noticeId : undefined}
        onClick={toggle}
      >
        {phase === 'playing' ? <Pause /> : <Play />}
        {t(phase === 'playing' ? 'answer.pause' : 'answer.play')}
        <Volume2 className="ml-auto" />
      </button>
      {recorded && (
        <audio
          ref={player}
          src={landingAudioAsset(language)}
          preload="none"
          onEnded={() => {
            isPlaying.current = false;
            setPhase('idle');
          }}
          onError={fail}
        />
      )}
      {notice && (
        <p id={noticeId} role="status" className="mt-2 text-sm">
          {t(notice)}
        </p>
      )}
    </>
  );
}

export function LessonPreview() {
  const { t, language } = useLanguage();
  return (
    <section id="lesson" aria-label={t('landing.sample')} className="showcase" tabIndex={-1}>
      <svg className="tide" viewBox="0 0 1440 125" preserveAspectRatio="none" aria-hidden="true">
        <path fill="currentColor" d="M0 50C290 -84 570 174 909 70S1314 -3 1440 43V126H0Z" />
      </svg>
      <div className="lesson-flow">
        <div className="lesson-page paper">
          <div className="step-label">
            <BookOpen />
            {t('landing.pageLabel')}
          </div>
          <h2>{t('landing.chapter')}</h2>
          <PlantDiagram />
          <span className="scan-frame" aria-hidden="true" />
        </div>
        <ArrowRight className="connector" aria-hidden="true" />
        <div className="lesson-page question">
          <div className="step-label">{t('landing.voiceLabel')}</div>
          <h2>{t('landing.question')}</h2>
          <div className="waveform" aria-hidden="true">
            {[8, 14, 25, 42, 23, 15, 31, 50, 36, 18, 11, 24, 36, 15, 9, 17, 33, 41, 26, 15, 9].map(
              (height, i) => (
                <i key={i} style={{ height }} />
              )
            )}
          </div>
          <span className="mic-symbol">
            <Mic aria-hidden="true" />
          </span>
        </div>
        <ArrowRight className="connector" aria-hidden="true" />
        <div className="lesson-page explanation">
          <div className="step-label">
            <Volume2 />
            {t('landing.answerLabel')}
          </div>
          <h2>{t('landing.answerTitle')}</h2>
          <p className="example-text">{t('landing.explanation')}</p>
          <ExampleAudio key={language} />
        </div>
      </div>
    </section>
  );
}
