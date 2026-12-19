import { afterEach, expect, it, vi } from 'vitest';
import { apiClient } from '../services/apiClient';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each([
  [400, 'INVALID_REQUEST'],
  [401, 'UNAUTHORIZED'],
  [403, 'FORBIDDEN'],
  [404, 'NOT_FOUND'],
  [409, 'CONFLICT'],
  [413, 'PAYLOAD_TOO_LARGE'],
  [429, 'RATE_LIMITED'],
  [500, 'INTERNAL_ERROR'],
  [502, 'UPSTREAM_ERROR'],
  [503, 'UNAVAILABLE'],
  [504, 'TIMEOUT'],
] as const)('normalizes %i without exposing server text', async (status, code) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json({ code, error: 'private details' }, { status })
  );
  await expect(apiClient.getMe('id')).rejects.toMatchObject({
    status,
    code,
    message: expect.not.stringContaining('private'),
  });
});

it('handles non-JSON errors and network failures', async () => {
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('<html>', { status: 502 }))
    .mockRejectedValueOnce(new TypeError('connection lost'));
  await expect(apiClient.getMe('id')).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
  await expect(apiClient.getMe('id')).rejects.toMatchObject({ code: 'NETWORK' });
});

it('bounds stalled requests and aborts the transport', async () => {
  vi.useFakeTimers();
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
  const result = apiClient.getMe('id').catch((error) => error);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(await result).toMatchObject({ code: 'TIMEOUT' });
  expect(vi.getTimerCount()).toBe(0);
});

it('rejects malformed or incomplete success responses', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json({ user: { role: 'teacher' } })
  );
  const requests = [
    apiClient.demoLogin('teacher', 'hi'),
    apiClient.getMe('id'),
    apiClient.updateMe('id', { preferredLanguage: 'ta' }),
    apiClient.getTeacherAnalytics('id'),
    apiClient.solveDoubt('id', { chapterId: 'ch1', language: 'hi', questionText: 'Q' }),
    apiClient.getDoubtHistory('id'),
    apiClient.transcribeAudio('id', new Blob(), 'en'),
    apiClient.generateQuiz('id', { chapterId: 'ch1', language: 'ta' }),
    apiClient.submitQuiz('id', 'quiz1', [1, 1, 0]),
    apiClient.synthesizeSpeech('id', 'text', 'hinglish'),
  ];
  for (const response of await Promise.allSettled(requests)) {
    expect(response).toMatchObject({ status: 'rejected', reason: { code: 'INVALID_RESPONSE' } });
  }
});

it('rejects invalid JSON and nested type mismatches', async () => {
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('bad json'))
    .mockResolvedValueOnce(
      Response.json({
        totalQuestions: 0,
        topDoubts: [],
        recentQuestions: [{}],
        chapterDistribution: [],
        misunderstoodConcepts: [],
      })
    );
  await expect(apiClient.getMe('id')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  await expect(apiClient.getTeacherAnalytics('id')).rejects.toMatchObject({
    code: 'INVALID_RESPONSE',
  });
});

it('resolves a current bearer on each request and leaves multipart boundaries to the browser', async () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => Response.json({ transcript: 'Hello', language: 'en' }));
  let idToken = 'first';
  const token = async () => idToken;
  await apiClient.transcribeAudio(token, new Blob(), 'en');
  idToken = 'second';
  await apiClient.transcribeAudio(token, new Blob(), 'en');
  const headers = fetch.mock.calls.map(([, options]) => new Headers(options?.headers));
  expect(headers.map((h) => h.get('Authorization'))).toEqual(['Bearer first', 'Bearer second']);
  expect(headers[0].has('Content-Type')).toBe(false);
});

it('reports missing AI configuration only for its documented status and code', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json({ code: 'AI_NOT_CONFIGURED', error: 'private' }, { status: 503 })
  );
  await expect(apiClient.transcribeAudio('id', new Blob(), 'en')).rejects.toMatchObject({
    status: 503,
    code: 'AI_NOT_CONFIGURED',
  });
});
it('rejects a transcript returned for another language', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json({ transcript: 'What?', language: 'en' })
  );
  await expect(apiClient.transcribeAudio('id', new Blob(), 'ta')).rejects.toMatchObject({
    code: 'INVALID_RESPONSE',
  });
});

it('reports a silent microphone separately from recording permission', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    Response.json({ code: 'NO_AUDIO' }, { status: 422 })
  );
  await expect(apiClient.transcribeAudio('id', new Blob(), 'hi')).rejects.toMatchObject({
    code: 'NO_AUDIO',
  });
});
