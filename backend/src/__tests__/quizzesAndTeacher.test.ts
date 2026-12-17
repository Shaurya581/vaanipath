import { bearer } from './sessionHelper.js';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../index.js';
import type { GeminiService } from '../services/geminiService.js';
import type { LanguageCode, QuizQuestionFull } from '../types/api.js';

function makeThreeQuestions(language: LanguageCode): QuizQuestionFull[] {
  const prefix =
    language === 'hi'
      ? 'प्रश्न'
      : language === 'ta'
        ? 'கேள்வி'
        : language === 'hinglish'
          ? 'Sawal'
          : 'Question';
  return [
    {
      id: 'q1',
      question: `${prefix} 1: What pigment captures sunlight?`,
      options: ['Chlorophyll', 'Haemoglobin', 'Melanin', 'Carotene'],
      correctIndex: 0,
      explanation: 'Chlorophyll is the green pigment in leaves that captures sunlight.',
    },
    {
      id: 'q2',
      question: `${prefix} 2: Through which pores do plants take in CO2?`,
      options: ['Roots', 'Stomata', 'Xylem', 'Phloem'],
      correctIndex: 1,
      explanation: 'Stomata are tiny pores on leaves surrounded by guard cells.',
    },
    {
      id: 'q3',
      question: `${prefix} 3: Which plant is a parasite?`,
      options: ['Neem', 'Rose', 'Cuscuta', 'Mango'],
      correctIndex: 2,
      explanation: 'Cuscuta (Amarbel) lacks chlorophyll and takes food from a host plant.',
    },
  ];
}

function createMockGemini(questions?: QuizQuestionFull[]): GeminiService {
  return {
    solveDoubt: vi.fn(),
    transcribeAudio: vi.fn(),
    synthesizeSpeech: vi.fn(),
    generateQuiz: vi.fn(async ({ language }) => questions ?? makeThreeQuestions(language)),
  };
}

describe('POST /api/quizzes/generate & POST /api/quizzes/:quizId/submit', () => {
  const config = loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' });

  it.each<LanguageCode>(['en', 'hi', 'hinglish', 'ta'])(
    'generates 3 MCQs in %s without exposing correctIndex or explanation',
    async (language) => {
      const app = createApp(config, { geminiService: createMockGemini() });

      const res = await request(app)
        .post('/api/quizzes/generate')
        .set('Authorization', await bearer(app, 'student'))
        .send({ chapterId: 'class7-science-ch1', language });

      expect(res.status).toBe(200);
      expect(res.body.language).toBe(language);
      expect(res.body.questions).toHaveLength(3);
      for (const q of res.body.questions) {
        expect(q.options).toHaveLength(4);
        expect(q).not.toHaveProperty('correctIndex');
        expect(q).not.toHaveProperty('explanation');
      }
    }
  );

  it('deduplicates duplicate question IDs returned by Gemini', async () => {
    const dupQuestions: QuizQuestionFull[] = makeThreeQuestions('en').map((q) => ({
      ...q,
      id: 'dup-id',
    }));
    const app = createApp(config, { geminiService: createMockGemini(dupQuestions) });

    const res = await request(app)
      .post('/api/quizzes/generate')
      .set('Authorization', await bearer(app, 'student'))
      .send({ chapterId: 'class7-science-ch1', language: 'en' });

    expect(res.status).toBe(200);
    const ids = res.body.questions.map((q: { id: string }) => q.id);
    expect(new Set(ids).size).toBe(3);
  });

  it('evaluates answers server-side, returns score + explanations, and prevents re-submission', async () => {
    const app = createApp(config, { geminiService: createMockGemini() });

    const owner = await bearer(app);
    const genRes = await request(app)
      .post('/api/quizzes/generate')
      .set('Authorization', owner)
      .send({ chapterId: 'class7-science-ch1', language: 'en' });

    const quizId = genRes.body.quizId as string;

    const submitRes = await request(app)
      .post(`/api/quizzes/${quizId}/submit`)
      .set('Authorization', owner)
      .send({ answers: [0, 1, 0] }); // 2 correct, 1 wrong

    expect(submitRes.status).toBe(200);
    expect(submitRes.body.score).toBe(2);
    expect(submitRes.body.total).toBe(3);
    expect(submitRes.body.results).toHaveLength(3);
    expect(submitRes.body.results[0].isCorrect).toBe(true);
    expect(submitRes.body.results[2].isCorrect).toBe(false);
    expect(submitRes.body.results[2].correctIndex).toBe(2);
    expect(submitRes.body.results[2].explanation).toBeTruthy();

    // Prevent re-submission / score tampering
    const resubmitRes = await request(app)
      .post(`/api/quizzes/${quizId}/submit`)
      .set('Authorization', owner)
      .send({ answers: [0, 1, 2] });
    expect(resubmitRes.status).toBe(409);
  });

  it('prevents another student from submitting someone else’s quiz (403)', async () => {
    const app = createApp(config, { geminiService: createMockGemini() });

    const genRes = await request(app)
      .post('/api/quizzes/generate')
      .set('Authorization', await bearer(app, 'student'))
      .send({ chapterId: 'class7-science-ch1', language: 'en' });

    const quizId = genRes.body.quizId as string;

    const otherRes = await request(app)
      .post(`/api/quizzes/${quizId}/submit`)
      .set('Authorization', await bearer(app, 'student'))
      .send({ answers: [0, 1, 2] });

    expect(otherRes.status).toBe(403);
  });

  it('rejects invalid answer indices or lengths with 400', async () => {
    const app = createApp(config, { geminiService: createMockGemini() });

    const owner = await bearer(app);
    const genRes = await request(app)
      .post('/api/quizzes/generate')
      .set('Authorization', owner)
      .send({ chapterId: 'class7-science-ch1', language: 'en' });

    const quizId = genRes.body.quizId as string;

    const badRes = await request(app)
      .post(`/api/quizzes/${quizId}/submit`)
      .set('Authorization', owner)
      .send({ answers: [0, 5, 1] });

    expect(badRes.status).toBe(400);
  });
});

describe('GET /api/teacher/analytics', () => {
  const config = loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' });

  it('blocks unauthenticated requests (401) and student requests (403)', async () => {
    const app = createApp(config);

    const unauth = await request(app).get('/api/teacher/analytics');
    expect(unauth.status).toBe(401);

    const studentRes = await request(app)
      .get('/api/teacher/analytics')
      .set('Authorization', await bearer(app, 'student'));
    expect(studentRes.status).toBe(403);
  });

  it('returns anonymised analytics for teachers without exposing student userId or name', async () => {
    const app = createApp(config);

    const teacherRes = await request(app)
      .get('/api/teacher/analytics')
      .set('Authorization', await bearer(app, 'teacher'));

    expect(teacherRes.status).toBe(200);
    expect(teacherRes.body.totalQuestions).toBeGreaterThan(0);
    expect(Array.isArray(teacherRes.body.topDoubts)).toBe(true);
    expect(Array.isArray(teacherRes.body.chapterDistribution)).toBe(true);
    expect(Array.isArray(teacherRes.body.misunderstoodConcepts)).toBe(true);
    expect(Array.isArray(teacherRes.body.recentQuestions)).toBe(true);

    for (const q of teacherRes.body.recentQuestions) {
      expect(q).not.toHaveProperty('userId');
      expect(q).not.toHaveProperty('name');
      expect(q).not.toHaveProperty('email');
    }
  });
});

it('commits only one of two simultaneous submissions', async () => {
  const { createQuizzesRouter } = await import('../routes/quizzes.js');
  const { createDemoStore } = await import('../services/demoStore.js');
  const { createFirestoreService } = await import('../services/firestoreService.js');
  const service = createFirestoreService(null, createDemoStore());
  const { user } = service.sessions.issue('student', 'en');
  await service.saveQuiz(
    {
      quizId: 'quiz_one',
      userId: user.userId,
      questions: makeThreeQuestions('en'),
      chapterId: 'class7-science-ch1',
      language: 'en',
      score: null,
      createdAt: new Date().toISOString(),
    },
    true
  );
  const router = createQuizzesRouter({
    firestoreService: service,
    geminiService: createMockGemini(),
    requireAi: (_req, _res, next) => next(),
    requireAuth: (_req, _res, next) => next(),
  });
  // Dispatch both handlers in the same turn, without serializing through TCP.
  const submit = (answers: number[]) =>
    new Promise<number>((resolve, reject) => {
      const req = { method: 'POST', url: '/quiz_one/submit', user, body: { answers } };
      const res = {
        statusCode: 200,
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        json() {
          resolve(this.statusCode);
        },
      };
      router(req as never, res as never, reject);
    });
  const status = await Promise.all([submit([0, 1, 2]), submit([3, 3, 3])]);
  expect(status.sort()).toEqual([200, 409]);
  expect((await service.getQuiz('quiz_one', true))?.score).toBe(3);
});

it.each(['identical questions', 'repeated choices', 'blank explanation'])(
  'rejects %s from the provider',
  async (fault) => {
    const items = makeThreeQuestions('en');
    if (fault === 'identical questions') items[1].question = items[0].question.toUpperCase();
    if (fault === 'repeated choices') items[0].options[1] = ' chlorophyll ';
    if (fault === 'blank explanation') items[0].explanation = ' ';
    const app = createApp(loadEnv({ NODE_ENV: 'test' }), {
      geminiService: createMockGemini(items),
    });
    await request(app)
      .post('/api/quizzes/generate')
      .set('Authorization', await bearer(app))
      .send({ language: 'en' })
      .expect(502);
  }
);

it('never passes provider-generated identifiers to students', async () => {
  const items = makeThreeQuestions('en');
  items[0].id = 'correct-answer-0';
  const app = createApp(loadEnv({ NODE_ENV: 'test' }), { geminiService: createMockGemini(items) });
  const res = await request(app)
    .post('/api/quizzes/generate')
    .set('Authorization', await bearer(app))
    .send({ language: 'en' })
    .expect(200);
  expect(res.body.questions.map((q: QuizQuestionFull) => q.id)).toEqual(['q_1', 'q_2', 'q_3']);
});
