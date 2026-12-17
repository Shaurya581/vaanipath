import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ChapterRecord,
  QuestionRecord,
  QuizRecord,
  UserProfile,
} from '../types/api.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SEED_DIR = resolve(__dirname, '../../../firebase/seed');

function readSeedJson<T>(filename: string, fallback: T): T {
  try {
    const raw = readFileSync(resolve(SEED_DIR, filename), 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface DemoStore {
  users: Map<string, UserProfile>;
  chapters: Map<string, ChapterRecord>;
  questions: Map<string, QuestionRecord>;
  quizzes: Map<string, QuizRecord>;
}

export function createDemoStore(): DemoStore {
  const chapters = new Map<string, ChapterRecord>();
  const seedChapters = readSeedJson<ChapterRecord[]>('chapters.json', []);
  for (const ch of seedChapters) {
    chapters.set(ch.chapterId, ch);
  }

  const questions = new Map<string, QuestionRecord>();
  const seedQuestions = readSeedJson<QuestionRecord[]>('demoAnalytics.json', []);
  for (const q of seedQuestions) {
    questions.set(q.questionId, q);
  }

  return {
    users: new Map<string, UserProfile>(),
    chapters,
    questions,
    quizzes: new Map<string, QuizRecord>(),
  };
}
