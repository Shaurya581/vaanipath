// The built-in sample notes in all four languages, with natural recordings made once with Indic-Mio
// (SPRING Lab, IIT Madras). File names end the same way for the same sentence in every language.
import { readFileSync } from 'node:fs';
import type { LanguageCode } from '../types/api.js';
import { pcmToWav } from './pcmToWav.js';

const FOLDER = new URL('../../voice/recordings/', import.meta.url);
const WAV_HEADER = 44;
const SAMPLE_RATE = 24_000;
const PAUSE = Buffer.alloc(SAMPLE_RATE * 0.25 * 2);
const LANGUAGES: LanguageCode[] = ['en', 'hi', 'hinglish', 'ta'];
const TITLES: Record<LanguageCode, string> = {
  en: 'The water cycle',
  hi: 'जल चक्र',
  hinglish: 'Water cycle',
  ta: 'நீர் சுழற்சி',
};

type Sentences = Record<LanguageCode, Record<string, string>>;
let files: Map<string, string> | undefined;
let sentences: Map<string, string> | undefined;

function load() {
  if (files && sentences) return { files, sentences };
  const saved = JSON.parse(readFileSync(new URL('sentences.json', FOLDER), 'utf8')) as Sentences;
  files = new Map();
  sentences = new Map();
  for (const language of LANGUAGES)
    for (const [sentence, file] of Object.entries(saved[language])) {
      files.set(`${language}\n${sentence}`, file);
      sentences.set(file, sentence);
    }
  return { files, sentences };
}

const fileFor = (sentence: string, language: LanguageCode) => load().files.get(`${language}\n${sentence}`);

export const hasRecording = (sentence: string, language: LanguageCode) =>
  fileFor(sentence, language) !== undefined;

/** The same sample sentence or title in all four languages, or just the given text if it is not ours. */
export function everyVersion(text: string): Partial<Record<LanguageCode, string>> {
  if (Object.values(TITLES).includes(text)) return TITLES;
  for (const from of LANGUAGES) {
    const file = fileFor(text, from);
    if (file)
      return Object.fromEntries(
        LANGUAGES.map((to) => [to, load().sentences.get(file.replace(`${from}-`, `${to}-`))])
      );
  }
  return {};
}

export const inLanguage = (text: string, language: LanguageCode) => everyVersion(text)[language] ?? text;

/** Returns audio only when every sentence has a recording, so voices never mix within an answer. */
export function sampleRecording(text: string, language: LanguageCode): Buffer | null {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const found = lines.map((line) => fileFor(line, language));
  if (!found.length || !found.every((file) => file !== undefined)) return null;
  const audio = found.map((file) => readFileSync(new URL(file, FOLDER)).subarray(WAV_HEADER));
  return pcmToWav(Buffer.concat(audio.flatMap((pcm, i) => (i ? [PAUSE, pcm] : [pcm]))), SAMPLE_RATE);
}
