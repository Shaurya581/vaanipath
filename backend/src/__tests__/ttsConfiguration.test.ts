import { expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';

it('keeps the current voice for every language until recordings are compared', () => {
  const config = loadEnv({ NODE_ENV: 'test' });

  expect(config.ttsVoices).toEqual({
    en: 'Kore',
    hi: 'Kore',
    hinglish: 'Kore',
    ta: 'Kore',
  });
});

it('allows each language voice to be configured independently', () => {
  const config = loadEnv({
    NODE_ENV: 'test',
    GEMINI_TTS_VOICE_EN: 'Achird',
    GEMINI_TTS_VOICE_HI: 'Sulafat',
    GEMINI_TTS_VOICE_HINGLISH: 'Kore',
    GEMINI_TTS_VOICE_TA: 'Vindemiatrix',
  });

  expect(config.ttsVoices).toEqual({
    en: 'Achird',
    hi: 'Sulafat',
    hinglish: 'Kore',
    ta: 'Vindemiatrix',
  });
});
