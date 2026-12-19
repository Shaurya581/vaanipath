import { readFileSync } from 'node:fs';
import { bearer } from './sessionHelper.js';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../index.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createDemoStore } from '../services/demoStore.js';
import { createFirestoreService } from '../services/firestoreService.js';
import { pcmToWav } from '../services/geminiService.js';
import { validateTextbookReference } from '../services/referenceValidator.js';

describe('Task 3.5 Security & Stabilization Regression Tests', () => {
  const devConfig = loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' });

  it('rejects spoofed image MIME type (PDF bytes labeled image/png) with 400 before calling Gemini', async () => {
    const solveDoubt = vi.fn();
    const app = createApp(devConfig, {
      geminiService: {
        solveDoubt,
        transcribeAudio: vi.fn(),
        synthesizeSpeech: vi.fn(),
        generateQuiz: vi.fn(),
      },
    });

    const res = await request(app)
      .post('/api/doubts/solve')
      .set('Authorization', await bearer(app, 'student'))
      .field('questionText', 'What is photosynthesis?')
      .field('language', 'en')
      .field('chapterId', 'class7-science-ch1')
      .attach('image', Buffer.from('%PDF-1.4 fake png'), {
        filename: 'spoof.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/signature|image/i);
    expect(solveDoubt).not.toHaveBeenCalled();
  });

  it('accepts a decodable JPEG image', async () => {
    const solveDoubt = vi.fn(async () => ({
      directAnswer: 'Leaves make food.',
      stepByStepExplanation: ['Step 1'],
      importantConcepts: ['Photosynthesis'],
      textbookReference: 'Section 1.2: Photosynthesis',
      isAvailableInText: true,
    }));
    const app = createApp(devConfig, {
      geminiService: {
        solveDoubt,
        transcribeAudio: vi.fn(),
        synthesizeSpeech: vi.fn(),
        generateQuiz: vi.fn(),
      },
    });

    const jpegBytes = readFileSync(new URL('./fixtures/page.jpg', import.meta.url));
    const res = await request(app)
      .post('/api/doubts/solve')
      .set('Authorization', await bearer(app, 'student'))
      .field('questionText', 'What is photosynthesis?')
      .field('language', 'en')
      .field('chapterId', 'class7-science-ch1')
      .attach('image', jpegBytes, {
        filename: 'page.jpg',
        contentType: 'image/jpeg',
      });

    expect(res.status).toBe(200);
    expect(solveDoubt).toHaveBeenCalledTimes(1);
  });

  it('strips fabricated textbook references that do not exist in chapter text', () => {
    const chapterText =
      'Section 1.1 Mode of Nutrition in Plants: Plants are autotrophs.\nSection 1.2 Photosynthesis: Chlorophyll captures sunlight.';

    expect(validateTextbookReference('Section 9.9: Quantum Biology', chapterText, true)).toEqual({
      textbookReference: null,
      isAvailableInText: false,
    });

    expect(validateTextbookReference('Page 42, Paragraph 3', chapterText, true)).toEqual({
      textbookReference: null,
      isAvailableInText: false,
    });

    expect(validateTextbookReference('Section 1.2: Photosynthesis', chapterText, true)).toEqual({
      textbookReference: 'Section 1.2: Photosynthesis',
      isAvailableInText: true,
    });
  });

  it('completely isolates Demo storage from real Firebase Firestore queries', async () => {
    const demoStore = createDemoStore();
    // demoStore has 4 seeded demo questions
    expect(demoStore.questions.size).toBeGreaterThan(0);

    const mockRealGet = vi.fn(async () => ({
      docs: [],
    }));
    const mockDb = {
      collection: vi.fn(() => ({
        where: vi.fn(() => ({ select: vi.fn(() => ({ get: mockRealGet })) })),
      })),
    } as unknown as import('firebase-admin/firestore').Firestore;

    const service = createFirestoreService(mockDb, demoStore);

    // Real teacher must NOT see seeded demo questions
    const realAnalytics = await service.getTeacherAnalytics(false, 'assigned');
    expect(mockRealGet).toHaveBeenCalledTimes(2);
    expect(realAnalytics.totalQuestions).toBe(0);
    expect(realAnalytics.recentQuestions).toEqual([]);

    // Demo teacher must NOT query real Firestore
    const demoAnalytics = await service.getTeacherAnalytics(true);
    expect(mockRealGet).toHaveBeenCalledTimes(2); // unchanged
    expect(demoAnalytics.totalQuestions).toBe(demoStore.questions.size);
  });

  it('prevents role escalation via PATCH /api/auth/me', async () => {
    const app = createApp(devConfig);
    const login = await request(app)
      .post('/api/auth/demo')
      .send({ role: 'student', preferredLanguage: 'en' });
    const token = login.body.token as string;

    const patchRes = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'teacher', name: 'Hacker' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.role).toBe('student');
  });

  it('wraps raw PCM audio in a valid 44-byte RIFF/WAVE header', () => {
    const pcm = Buffer.from([0x01, 0x02, 0x03, 0x04]);
    const wav = pcmToWav(pcm, 24000, 1, 16);

    expect(wav.length).toBe(44 + pcm.length);
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.subarray(44)).toEqual(pcm);
  });

  it('catches async errors via asyncHandler and sanitizes unexpected 500 errors', async () => {
    const testApp = express();
    testApp.get(
      '/boom',
      asyncHandler(async () => {
        throw new Error('Secret internal DB connection string: postgres://user:pass@host');
      })
    );
    testApp.use(errorHandler);

    const res = await request(testApp).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error).toBe('Internal server error');
    expect(JSON.stringify(res.body)).not.toContain('postgres://');
  });
});

it('ignores stale cloud chapter numbering and never loads cloud content for demo users', async () => {
  const store = createDemoStore();
  const [chapter] = store.chapters.values();
  const get = vi.fn().mockResolvedValue({
    exists: true,
    data: () => ({ ...chapter, textbookInformation: 'Section 1.4 Soil: obsolete.' }),
  });
  const db = {
    collection: () => ({ doc: () => ({ get }) }),
  } as unknown as import('firebase-admin/firestore').Firestore;
  const service = createFirestoreService(db, store);
  expect(await service.getChapter(chapter.chapterId, true)).toEqual(chapter);
  expect(get).not.toHaveBeenCalled();
  expect(await service.getChapter(chapter.chapterId, false)).toEqual(chapter);
});
it('never writes a profile patch through an identity or storage flag taken from a legacy document', async () => {
  const store = createDemoStore();
  const original = {
    userId: 'wrong',
    role: 'teacher',
    isDemo: true,
    name: 'Old',
    class: 7,
    preferredLanguage: 'en',
    createdAt: new Date().toISOString(),
  };
  const update = vi.fn();
  const db = {
    collection: () => ({
      doc: (id: string) => ({
        id,
        get: async () => ({ exists: true, data: () => original }),
        update,
      }),
    }),
  } as unknown as import('firebase-admin/firestore').Firestore;
  const service = createFirestoreService(db, store);
  await service.updateUser('verified', { name: 'New' }, false);
  expect(update).toHaveBeenCalledWith({ name: 'New' });
  expect(store.users.size).toBe(0);
});
