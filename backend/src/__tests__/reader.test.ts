import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../index.js';
import { loadEnv } from '../config/env.js';
import { bearer } from './sessionHelper.js';

const image = readFileSync(new URL('./fixtures/page.png', import.meta.url));
const endpoint = '/api/doubts/read';
function setup(text: string, finishReason = 'STOP') {
  const calls: Request[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push(new Request(url, init));
    return Response.json({
      candidates: [{ finishReason, content: { role: 'model', parts: [{ text }] } }],
    });
  });
  return { app: createApp(loadEnv({ GEMINI_API_KEY: 'test-only' })), calls };
}
afterEach(() => {
  vi.unstubAllGlobals();
});
it('reads mixed scripts without storing a question or sending a filename', async () => {
  const text = 'Green leaves\nपत्ते இலைகள் CO₂ [?]';
  const { app, calls } = setup(JSON.stringify({ text }));
  const auth = await bearer(app);
  const result = await request(app)
    .post(endpoint)
    .set('Authorization', auth)
    .attach('image', image, 'private.png')
    .expect(200);
  expect(result.body).toEqual({ text, provider: 'gemini' });
  expect(result.headers['cache-control']).toBe('no-store');
  const body = await calls[0].json();
  expect(JSON.stringify(body)).not.toContain('private.png');
  expect(body.contents[0].parts[1].inlineData.mimeType).toBe('image/png');
  expect(body.generationConfig.responseMimeType).toBe('application/json');
  expect(
    (await request(app).get('/api/doubts/history').set('Authorization', auth)).body.questions
  ).toEqual([]);
});
it('requires student authorization and a decodable photo before OCR', async () => {
  const { app, calls } = setup('{}');
  await request(app).post(endpoint).expect(401);
  await request(app)
    .post(endpoint)
    .set('Authorization', await bearer(app, 'teacher'))
    .expect(403);
  const auth = await bearer(app);
  await request(app).post(endpoint).set('Authorization', auth).expect(400);
  await request(app)
    .post(endpoint)
    .set('Authorization', auth)
    .attach('image', Buffer.from('fake'), 'scan.jpg')
    .expect(400);
  expect(calls).toHaveLength(0);
});
it.each([
  ['{"text":""}', 'STOP', 200],
  ['{"text":"partial"}', 'MAX_TOKENS', 502],
  ['{"text":42}', 'STOP', 502],
  ['not JSON', 'STOP', 502],
])('handles %s / %s', async (output, reason, status) => {
  const { app } = setup(String(output), String(reason));
  const result = await request(app)
    .post(endpoint)
    .set('Authorization', await bearer(app))
    .attach('image', image, 'p.png')
    .expect(Number(status));
  if (status === 200) expect(result.body.text).toBe('');
  else expect(JSON.stringify(result.body)).not.toContain('partial');
});
it('does not invoke a workstation binary in production', async () => {
  const app = createApp(loadEnv({ NODE_ENV: 'production', ENABLE_DEMO_MODE: 'true' }));
  await request(app)
    .post(endpoint)
    .set('Authorization', await bearer(app))
    .attach('image', image, 'p.png')
    .expect(503);
});
