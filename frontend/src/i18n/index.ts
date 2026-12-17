import type { LanguageCode } from '../types';
import en from './en.json';
import hi from './hi.json';
import hinglish from './hinglish.json';
import ta from './ta.json';

export const LANGUAGES: { code: LanguageCode; label: string; htmlLang: string }[] = [
  { code: 'en', label: 'English', htmlLang: 'en' },
  { code: 'hi', label: 'हिन्दी', htmlLang: 'hi' },
  { code: 'hinglish', label: 'Hinglish', htmlLang: 'en-IN' },
  { code: 'ta', label: 'தமிழ்', htmlLang: 'ta' },
];

const DICTIONARIES: Record<LanguageCode, Record<string, unknown>> = {
  en,
  hi,
  hinglish,
  ta,
};

export function translate(language: LanguageCode, key: string): string {
  const parts = key.split('.');
  let current: unknown = DICTIONARIES[language] ?? DICTIONARIES.en;

  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      current = undefined;
      break;
    }
  }

  if (typeof current === 'string') {
    return current;
  }

  // Fallback to English if a key is missing
  let fallback: unknown = DICTIONARIES.en;
  for (const part of parts) {
    if (fallback && typeof fallback === 'object' && part in fallback) {
      fallback = (fallback as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof fallback === 'string' ? fallback : key;
}
