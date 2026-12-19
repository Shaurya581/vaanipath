import type { LanguageCode } from '../types';
const locales = { en: 'en-IN', hi: 'hi-IN', hinglish: 'hi-IN', ta: 'ta-IN' };
const MAX_CHARS = 900;

// Chrome loads its voice list on first request, so ask before the student presses Play.
if (typeof window !== 'undefined') window.speechSynthesis?.getVoices();

// One utterance per sentence gives the voice a real pause between ideas.
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।॥…])\s+|\s*\n\s*/u)
    .flatMap((sentence) => {
      const parts: string[] = [];
      let rest = sentence.trim();
      while (rest.length > MAX_CHARS) {
        const space = rest.lastIndexOf(' ', MAX_CHARS);
        const end = space > 0 ? space : MAX_CHARS;
        parts.push(rest.slice(0, end));
        rest = rest.slice(end).trim();
      }
      return [...parts, rest];
    })
    .filter(Boolean);
}

export function speechFallback(
  text: string,
  language: LanguageCode,
  end: () => void,
  fail: () => void
) {
  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  const matching = voices.filter((v) => v.lang === locales[language]);
  const voice =
    matching.find((v) => /natural|premium|enhanced|siri/i.test(v.name)) ??
    matching[0] ??
    voices.find((v) => v.lang.startsWith(locales[language].slice(0, 2)));
  // Queue every sentence at once; the browser speaks them in order.
  const queue = sentences(text).map((sentence) => {
    const speech = new SpeechSynthesisUtterance(sentence);
    speech.lang = locales[language];
    speech.rate = 0.92;
    if (voice) speech.voice = voice;
    return speech;
  });
  function stop() {
    for (const speech of queue) {
      speech.onend = null;
      speech.onerror = null;
    }
    synth.cancel();
  }
  for (const speech of queue)
    speech.onerror = () => {
      stop();
      fail();
    };
  const last = queue.at(-1);
  if (last) last.onend = end;
  if (synth.paused) synth.resume();
  for (const speech of queue) synth.speak(speech);
  if (!last) end();
  return {
    pause: () => synth.pause(),
    resume: () => synth.resume(),
    stop,
    missing: voices.length > 0 && !voice,
  };
}
