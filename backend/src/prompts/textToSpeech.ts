import type { Part } from '@google/genai';
import type { LanguageCode } from '../types/api.js';

const DELIVERY: Record<LanguageCode, string> = {
  en: 'Clear Indian English',
  hi: 'Natural Hindi, with English scientific terms pronounced clearly',
  ta: 'Natural Tamil, with English scientific terms pronounced clearly',
  hinglish:
    'Conversational Hinglish, pronouncing Romanized Hindi as Hindi and English terms in Indian English',
};

export function speechPart(text: string, language: LanguageCode): Part {
  return {
    text: text.trim(),
    speechMetadata: { style: DELIVERY[language] + '. Speak slowly and warmly like a teacher.' },
  };
}
