import type { Part } from '@google/genai';
import type { LanguageCode } from '../types/api.js';

const DELIVERY: Record<LanguageCode, string> = {
  en: 'Warm, friendly Indian English tutor; conversational rhythm, clear pronunciation, gently reassuring.',
  hi: 'Natural Hindi tutor voice; warm, clear and reassuring, with relaxed pacing and natural pauses.',
  ta: 'Natural Tamil tutor voice; warm, clear and reassuring, with relaxed pacing and natural pauses.',
  hinglish:
    'Conversational Hinglish; pronounce Romanized Hindi as Hindi and English in natural Indian English, warmly and clearly.',
};

export function speechPart(text: string, language: LanguageCode): Part {
  return {
    text,
    speechMetadata: { style: DELIVERY[language] },
  };
}
