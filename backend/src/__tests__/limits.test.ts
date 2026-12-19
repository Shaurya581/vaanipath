import { expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../index.js';
import { loadEnv } from '../config/env.js';
import { bearer } from './sessionHelper.js';

const config = loadEnv({ NODE_ENV: 'test' });
it('uses a consistent JSON error contract for authentication and routing', async () => {
  const app = createApp(config);
  const res = await request(app).get('/api/auth/me').expect(401);
  expect.soft(res.body.code).toBe('UNAUTHORIZED');
  const missing = await request(app).get('/api/unknown').expect(404);
  expect(missing.body.code).toBe('NOT_FOUND');
});
it('bounds JSON requests and classifies parser errors', async () => {
  const app = createApp(config);
  const post = () => request(app).post('/api/auth/demo').type('json');
  const malformed = await post().send('{');
  expect.soft(malformed.status).toBe(400);
  expect.soft(malformed.body.code).toBe('INVALID_REQUEST');
  const large = await post().send({ role: 'student', padding: 'a'.repeat(33 * 1024) });
  expect(large.status).toBe(413);
  expect(large.body.code).toBe('PAYLOAD_TOO_LARGE');
});
it('limits repeated demo AI calls across endpoints, independently of other sessions', async () => {
  const synthesizeSpeech = vi
    .fn()
    .mockResolvedValue({ audioBase64: null, mimeType: null, fallbackRecommended: true });
  const app = createApp(config, {
    geminiService: {
      synthesizeSpeech,
      solveDoubt: vi.fn(),
      transcribeAudio: vi.fn(),
      generateQuiz: vi.fn(),
    },
  });
  const first = await bearer(app);
  const send = (token: string) =>
    request(app)
      .post('/api/tts')
      .set('Authorization', token)
      .send({ text: 'Plants', language: 'en' });
  for (let i = 0; i < 12; i++) await send(first).expect(200);
  const res = await request(app)
    .post('/api/quizzes/generate')
    .set('Authorization', first)
    .send({ language: 'en' })
    .expect(429);
  expect(res.body.code).toBe('RATE_LIMITED');
  await send(await bearer(app)).expect(200);
});
it('rejects fractional history limits instead of breaking the Firestore query', async () => {
  const app = createApp(config);
  await request(app)
    .get('/api/doubts/history?limit=1.5')
    .set('Authorization', await bearer(app))
    .expect(400);
});
it('maps timed-out provider calls without exposing internal details', async () => {
  const app = createApp(config, {
    geminiService: {
      synthesizeSpeech: vi.fn(),
      solveDoubt: vi.fn().mockRejectedValue(new DOMException('secret', 'TimeoutError')),
      transcribeAudio: vi.fn(),
      generateQuiz: vi.fn(),
    },
  });
  const res = await request(app)
    .post('/api/doubts/solve')
    .set('Authorization', await bearer(app))
    .send({ language: 'en', questionText: 'Leaves?', chapterId: 'class7-science-ch1' })
    .expect(504);
  expect(res.body.code).toBe('TIMEOUT');
  expect(res.text).not.toContain('secret');
});
