import { Type, type Schema } from '@google/genai';
import type { LanguageCode } from '../types/api.js';

const LANGUAGE_INSTRUCTIONS: Record<LanguageCode, string> = {
  en: 'Respond in clear, simple English suitable for a Class 6–10 student.',
  hi: 'Respond in clear, simple Hindi using Devanagari script. Keep key scientific terms understandable (you may include the English term in parentheses once).',
  hinglish:
    'Respond in natural conversational Hinglish (combining Hindi and English in Roman/Latin script only — do NOT use Devanagari). Keep scientific terms understandable.',
  ta: 'Respond in clear, simple Tamil using Tamil script. Keep key scientific terms understandable (you may include the English term in parentheses once).',
};

export const DOUBT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    directAnswer: { type: Type.STRING },
    stepByStepExplanation: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    importantConcepts: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    textbookReference: {
      type: Type.STRING,
      nullable: true,
    },
    isAvailableInText: { type: Type.BOOLEAN },
  },
  required: [
    'directAnswer',
    'stepByStepExplanation',
    'importantConcepts',
    'textbookReference',
    'isAvailableInText',
  ],
};

export function buildDoubtSolverPrompt(params: {
  questionText: string;
  language: LanguageCode;
  chapterName: string;
  chapterText: string;
}): string {
  return [
    'You are VaaniPath, a textbook-grounded AI study assistant for Indian school students (Classes 6–10).',
    `Language rule: ${LANGUAGE_INSTRUCTIONS[params.language]}`,
    'Strict grounding rules:',
    '1. Prioritise the uploaded textbook photograph (if provided) and the chapter reference text below.',
    '2. NEVER invent textbook page numbers, section numbers, or paragraph references.',
    '3. If the answer is NOT present in the uploaded textbook image or chapter text, set "isAvailableInText" to false, set "textbookReference" to null, and clearly explain in the selected language that the topic is not covered in the provided textbook content.',
    '4. Preserve the exact meaning of scientific and academic terms.',
    `Chapter: ${params.chapterName}`,
    `Chapter Reference Content:\n${params.chapterText}`,
    `Student Question: ${params.questionText}`,
  ].join('\n\n');
}
