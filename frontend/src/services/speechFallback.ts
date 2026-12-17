import type { LanguageCode } from '../types';
const locales = { en: 'en-IN', hi: 'hi-IN', hinglish: 'hi-IN', ta: 'ta-IN' };
export function speechFallback(
  text: string,
  language: LanguageCode,
  end: () => void,
  fail: () => void
) {
  const synth = window.speechSynthesis;
  const speech = new SpeechSynthesisUtterance(text);
  speech.lang = locales[language];
  const voices = synth.getVoices();
  const voice =
    voices.find((v) => v.lang === speech.lang) ??
    voices.find((v) => v.lang.startsWith(speech.lang.slice(0, 2)));
  if (voice) speech.voice = voice;
  speech.onend = end;
  speech.onerror = fail;
  if (synth.paused) synth.resume();
  synth.speak(speech);
  return {
    pause: () => synth.pause(),
    resume: () => synth.resume(),
    stop: () => {
      speech.onend = null;
      speech.onerror = null;
      synth.cancel();
    },
    missing: voices.length > 0 && !voice,
  };
}
