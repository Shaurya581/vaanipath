import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { createApp } from '../src/index.js';
import { loadEnv } from '../src/config/env.js';
import { unavailableAnswer } from '../src/services/referenceValidator.js';
import { apiClient } from '../../frontend/src/services/apiClient';

// Send the browser client's real requests over loopback. Only the AI boundary is replaced.
it('round-trips the student and teacher API contracts through Express', async () => {
  const app = createApp(loadEnv({ NODE_ENV: 'test' }), {
    geminiService: {
      solveDoubt: async ({ language }) => unavailableAnswer(language),
      transcribeAudio: async ({ language }) => ({ transcript: 'What are leaves?', language }),
      synthesizeSpeech: async () => ({
        audioBase64: null,
        mimeType: null,
        fallbackRecommended: true,
      }),
      generateQuiz: async () =>
        ['Leaves', 'Roots', 'Flowers'].map((part, i) => ({
          id: 'private' + i,
          question: 'What is the role of ' + part + '?',
          options: ['Food', 'Absorption', 'Reproduction', 'None'] as [
            string,
            string,
            string,
            string,
          ],
          correctIndex: i,
          explanation: 'Explanation for ' + part,
        })),
    },
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing loopback address');
    const base = 'http://127.0.0.1:' + address.port;
    const send = globalThis.fetch;
    vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
      const url = new URL(path, base);
      if (url.origin !== base) throw new Error('Unexpected external request');
      return send(url, { ...init, redirect: 'error' });
    });
    expect((await apiClient.health()).demoModeEnabled).toBe(true);
    const { token, user } = await apiClient.demoLogin('student', 'en');
    expect((await apiClient.getMe(token)).user).toEqual(user);
    expect(
      (await apiClient.updateMe(token, { preferredLanguage: 'ta' })).user.preferredLanguage
    ).toBe('ta');
    const fixture = (name: string) =>
      readFileSync(new URL('../src/__tests__/fixtures/' + name, import.meta.url));
    const audio = new Blob([fixture('tone.webm')], { type: 'audio/webm;codecs=opus' });
    const image = new File([fixture('page.png')], 'page.png', { type: 'image/png' });
    const { transcript } = await apiClient.transcribeAudio(token, audio, 'en');
    const chapterId = 'class7-science-ch1';
    const question = await apiClient.solveDoubt(token, {
      chapterId,
      questionText: transcript,
      language: 'en',
      image,
    });
    expect((await apiClient.getDoubtHistory(token)).questions).toEqual([question]);
    expect((await apiClient.synthesizeSpeech(token, transcript, 'en')).fallbackRecommended).toBe(
      true
    );
    const quiz = await apiClient.generateQuiz(token, {
      chapterId,
      questionId: question.questionId,
      language: 'en',
    });
    expect((await apiClient.submitQuiz(token, quiz.quizId, [0, 1, 2])).score).toBe(3);
    await expect(apiClient.submitQuiz(token, quiz.quizId, [1, 2, 3])).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(apiClient.getTeacherAnalytics(token)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const teacher = await apiClient.demoLogin('teacher', 'hi');
    const analytics = await apiClient.getTeacherAnalytics(teacher.token);
    expect(analytics.totalQuestions).toBeGreaterThan(0);
    expect(JSON.stringify(analytics)).not.toContain(transcript);
    await apiClient.logout(token);
    await expect(apiClient.getMe(token)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  } finally {
    vi.unstubAllGlobals();
    server.close();
  }
}, 15000);
