import type { LanguageCode } from '../types/api.js';

const STT_INSTRUCTIONS: Record<LanguageCode, string> = {
  en: 'Transcribe the spoken student question accurately in English.',
  hi: 'Transcribe the spoken student question accurately in Hindi using Devanagari script.',
  hinglish:
    'Transcribe the spoken code-switched Hinglish (Hindi + English) student question using ONLY Roman/Latin script (never Devanagari).',
  ta: 'Transcribe the spoken student question accurately in Tamil using Tamil script.',
};

export function buildSpeechToTextPrompt(language: LanguageCode): string {
  return [
    STT_INSTRUCTIONS[language],
    'Return ONLY the transcribed question text with no extra commentary, quotes, or labels.',
  ].join(' ');
}

export function buildTransliterationPrompt(words: string[]): string {
  return [
    'Transliterate each Hindi word into conversational Hinglish in Roman script.',
    'Return a JSON array containing one Latin word per input word in the same order.',
    'Do not translate, answer, combine or omit any words.',
    JSON.stringify(words),
  ].join('\n');
}
