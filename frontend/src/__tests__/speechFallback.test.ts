import { expect, it, vi } from 'vitest';
import { speechFallback } from '../services/speechFallback';

class UtteranceMock {
  lang = '';
  voice?: SpeechSynthesisVoice;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly text: string) {}
}

it.each(['en', 'hi', 'hinglish', 'ta'] as const)(
  'speaks every browser-fallback segment in %s and signals completion after the final segment',
  (language) => {
    const utterances: UtteranceMock[] = [];
    const synth = {
      paused: false,
      getVoices: () => [{ lang: language === 'ta' ? 'ta-IN' : language === 'en' ? 'en-IN' : 'hi-IN' }],
      speak: (utterance: UtteranceMock) => utterances.push(utterance),
      pause: vi.fn(),
      resume: vi.fn(),
      cancel: vi.fn(),
    };
    vi.stubGlobal('SpeechSynthesisUtterance', UtteranceMock);
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
    const sentence = {
      en: 'Here is one complete explanation with its final detail. ',
      hi: 'यह पूरी व्याख्या अपने अंतिम विवरण तक जारी रहती है। ',
      hinglish: 'Yeh poori explanation apne final detail tak jaati hai. ',
      ta: 'இறுதி விவரம் வரை இந்த விளக்கம் முழுமையாகத் தொடர்கிறது. ',
    }[language];
    const text = sentence.repeat(50);
    const onEnd = vi.fn();
    const player = speechFallback(text, language, onEnd, vi.fn());

    expect(utterances[0].lang).toBe(language === 'en' ? 'en-IN' : language === 'ta' ? 'ta-IN' : 'hi-IN');
    for (let index = 0; index < utterances.length; index++) utterances[index].onend?.();
    expect(utterances.length).toBeGreaterThan(1);
    expect(utterances.map((part) => part.text).join(' ').replace(/\s+/gu, ' ').trim()).toBe(
      text.replace(/\s+/gu, ' ').trim(),
    );
    expect(onEnd).toHaveBeenCalledTimes(1);
    player.stop();
    expect(synth.cancel).toHaveBeenCalledOnce();
  },
);

it('speaks one sentence at a time, slightly slower, with the best installed voice for the language', () => {
  const utterances: (UtteranceMock & { rate?: number })[] = [];
  const voices = [
    { lang: 'en-US', name: 'Premium American' },
    { lang: 'hi-IN', name: 'Lekha' },
    { lang: 'hi-IN', name: 'Lekha (Enhanced)' },
  ];
  vi.stubGlobal('SpeechSynthesisUtterance', UtteranceMock);
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      paused: false,
      getVoices: () => voices,
      speak: (utterance: UtteranceMock) => utterances.push(utterance),
      cancel: vi.fn(),
    },
  });
  speechFallback('बादल बनते हैं। बारिश 2.5 घंटे होती है! \nचक्र फिर शुरू होता है', 'hi', vi.fn(), vi.fn());
  for (let index = 0; index < utterances.length; index++) utterances[index].onend?.();

  expect(utterances.map((part) => part.text)).toEqual([
    'बादल बनते हैं।',
    'बारिश 2.5 घंटे होती है!',
    'चक्र फिर शुरू होता है',
  ]);
  expect(utterances[0].voice).toBe(voices[2]);
  expect(utterances[0].rate).toBeLessThan(1);
});
