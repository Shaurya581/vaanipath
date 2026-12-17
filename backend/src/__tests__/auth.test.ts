import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../index.js';
import { createAuthMiddleware, requireTeacher } from '../middleware/auth.js';
import { createDemoStore } from '../services/demoStore.js';
import { createFirestoreService } from '../services/firestoreService.js';

describe('Auth routes, role permissions & Demo Mode', () => {
  it('POST /api/auth/demo issues a demo student token when demo mode is enabled', async () => {
    const app = createApp(loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' }));
    const res = await request(app)
      .post('/api/auth/demo')
      .send({ role: 'student', preferredLanguage: 'hi' });

    expect(res.status).toBe(200);
    expect(res.body.token).toMatch(/^demo:[\w-]{43}$/);
    expect(res.body.user).toMatchObject({
      role: 'student',
      preferredLanguage: 'hi',
      isDemo: true,
    });
  });

  it('POST /api/auth/demo returns 403 when demo mode is disabled', async () => {
    const app = createApp(loadEnv({ NODE_ENV: 'production' }));
    const res = await request(app).post('/api/auth/demo').send({ role: 'student' });

    expect(res.status).toBe(403);
    expect(res.body.error).toBeTruthy();
  });

  it('rejects demo tokens on protected routes when demo mode is disabled', async () => {
    const app = createApp(loadEnv({ NODE_ENV: 'production' }));
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer demo:teacher:demo-teacher-1');

    expect(res.status).toBe(401);
  });

  it('GET /api/auth/me returns 401 without Authorization header', async () => {
    const app = createApp(loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' }));
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
  });

  it('PATCH /api/auth/me updates preferredLanguage to Tamil and persists it', async () => {
    const app = createApp(loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' }));
    const loginRes = await request(app)
      .post('/api/auth/demo')
      .send({ role: 'student', preferredLanguage: 'en' });
    const token = loginRes.body.token as string;

    const patchRes = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferredLanguage: 'ta', name: 'Aarav' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.preferredLanguage).toBe('ta');
    expect(patchRes.body.user.name).toBe('Aarav');

    const meRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user.preferredLanguage).toBe('ta');
    expect(meRes.body.user.name).toBe('Aarav');
  });

  it('requireTeacher blocks students with 403 and allows teachers with 200', async () => {
    const config = loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' });
    const store = createDemoStore();
    const firestoreService = createFirestoreService(null, store);
    const requireAuth = createAuthMiddleware({ config, firestoreService, firebaseAuth: null });

    const testApp = express();
    testApp.get('/teacher-only', requireAuth, requireTeacher, (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const studentRes = await request(testApp)
      .get('/teacher-only')
      .set('Authorization', 'Bearer ' + firestoreService.sessions.issue('student', 'en').token);
    expect(studentRes.status).toBe(403);

    const teacherRes = await request(testApp)
      .get('/teacher-only')
      .set('Authorization', 'Bearer ' + firestoreService.sessions.issue('teacher', 'en').token);
    expect(teacherRes.status).toBe(200);
  });
});

describe('FirestoreService (explicit demoStore persistence)', () => {
  it('loads seeded NCERT Class 7 Science Chapter 1 and persists questions & quizzes', async () => {
    const store = createDemoStore();
    const service = createFirestoreService(null, store);

    const chapter = await service.getChapter('class7-science-ch1');
    expect(chapter).not.toBeNull();
    expect(chapter?.chapterName).toContain('Nutrition in Plants');

    const { user } = service.sessions.issue('student', 'hinglish');
    const savedQ = await service.saveQuestion(
      {
        questionId: 'q-test-1',
        userId: user.userId,
        chapterId: 'class7-science-ch1',
        questionText: 'Photosynthesis kya hota hai?',
        language: 'hinglish',
        textbookReference: 'Section 1.2',
        aiResponse: {
          directAnswer: 'Plants apna khana khud banate hain.',
          stepByStepExplanation: ['Step 1'],
          importantConcepts: ['Photosynthesis', 'Chlorophyll'],
          textbookReference: 'Section 1.2',
          isAvailableInText: true,
        },
        createdAt: new Date().toISOString(),
      },
      true
    );
    expect(savedQ.questionId).toBe('q-test-1');

    const history = await service.getUserQuestions(user.userId, 10, true);
    expect(history.some((q) => q.questionId === 'q-test-1')).toBe(true);

    const analytics = await service.getTeacherAnalytics(true);
    expect(analytics.totalQuestions).toBeGreaterThanOrEqual(1);
    expect(analytics.recentQuestions.some((q) => q.questionId === 'q-test-1')).toBe(false);
  });
});
