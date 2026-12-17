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
