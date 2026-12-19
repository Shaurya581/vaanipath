import request from 'supertest';
import { it, expect, vi } from 'vitest';
import { createApp } from '../index.js';
import { loadEnv } from '../config/env.js';
import { bearer } from './sessionHelper.js';

const config = loadEnv({ NODE_ENV: 'test' });

it('issues independent random sessions and never trusts a supplied demo role', async () => {
  const app = createApp(config);
  const first = await bearer(app);
  const second = await bearer(app);
  expect(first).not.toBe(second);
  expect(first).toMatch(/^Bearer demo:[\w-]{43}$/);
  await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer demo:teacher:some-id')
    .expect(401);
  await request(app)
    .patch('/api/auth/me')
    .set('Authorization', first)
    .send({ name: 'Private' })
    .expect(200);
  const res = await request(app).get('/api/auth/me').set('Authorization', second).expect(200);
  expect(res.body.user.name).not.toBe('Private');
});
it('rejects expired and logged out sessions', async () => {
  const app = createApp(config);
  const first = await bearer(app);
  await request(app).post('/api/auth/logout').set('Authorization', first).expect(200);
  await request(app).get('/api/auth/me').set('Authorization', first).expect(401);
  const login = await request(app).post('/api/auth/demo').send({ role: 'student' }).expect(200);
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(login.body.expiresAt) + 1);
  try {
    await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer ' + login.body.token)
      .expect(401);
  } finally {
    now.mockRestore();
  }
});
it('never shares question history or demo questions with a demo teacher', async () => {
  const app = createApp(config, {
    geminiService: {
      solveDoubt: vi.fn().mockResolvedValue({
        directAnswer: 'answer',
        isAvailableInText: true,
        textbookReference: 'Section 1.2',
        importantConcepts: ['private@example.test'],
        stepByStepExplanation: ['step'],
      }),
      generateQuiz: vi.fn(),
      transcribeAudio: vi.fn(),
      synthesizeSpeech: vi.fn(),
    },
  });
  const student = await bearer(app);
  await request(app)
    .post('/api/doubts/solve')
    .set('Authorization', student)
    .send({ language: 'en', questionText: 'private@example.test', chapterId: 'class7-science-ch1' })
    .expect(200);
  const other = await request(app)
    .get('/api/doubts/history')
    .set('Authorization', await bearer(app))
    .expect(200);
  const teacher = await request(app)
    .get('/api/teacher/analytics')
    .set('Authorization', await bearer(app, 'teacher'))
    .expect(200);
  expect.soft(other.body.questions).toEqual([]);
  expect(JSON.stringify(teacher.body)).not.toContain('private@example.test');
});
