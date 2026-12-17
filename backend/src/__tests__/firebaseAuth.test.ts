import request from 'supertest';
import express from 'express';
import { expect, it, vi } from 'vitest';
import type { Auth } from 'firebase-admin/auth';
import {
  createAuthMiddleware,
  requireTeacher,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { loadEnv } from '../config/env.js';
import { createDemoStore } from '../services/demoStore.js';
import { createFirestoreService } from '../services/firestoreService.js';
import { errorHandler } from '../middleware/errorHandler.js';

function setup(
  claims: Record<string, string>,
  current: Record<string, string | undefined> = claims
) {
  const service = createFirestoreService(null, createDemoStore());
  vi.spyOn(service, 'upsertUser').mockImplementation(async (profile) => profile);
  vi.spyOn(service, 'getUser').mockResolvedValue({
    userId: 'legacy',
    role: 'teacher',
    name: 'User',
    class: 7,
    preferredLanguage: 'en',
    createdAt: new Date().toISOString(),
  });
  const verifyIdToken = vi.fn(async () => ({ uid: 'verified', ...claims }));
  const firebaseAuth = {
    verifyIdToken,
    getUser: async () => ({ customClaims: current }),
  } as unknown as Auth;
  const app = express();
  app.use(
    createAuthMiddleware({
      config: loadEnv({ NODE_ENV: 'test' }),
      firebaseAuth,
      firestoreService: service,
    })
  );
  app.get('/me', (req: AuthenticatedRequest, res) => res.json(req.user));
  app.get('/teacher', requireTeacher, (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  return {
    get: (path: string) => request(app).get(path).set('Authorization', 'Bearer test-fixture'),
    verifyIdToken,
    service,
  };
}
it('checks revocation and ignores legacy document identity and teacher role', async () => {
  const { get, verifyIdToken } = setup({ role: 'student' });
  const res = await get('/me').expect(200);
  expect.soft(res.body).toMatchObject({ userId: 'verified', role: 'student' });
  expect(verifyIdToken).toHaveBeenCalledWith('test-fixture', true);
});
it('rejects revoked tokens', async () => {
  const { get, verifyIdToken } = setup({ role: 'teacher' });
  verifyIdToken.mockRejectedValueOnce(
    Object.assign(new Error(), { code: 'auth/id-token-revoked' })
  );
  await get('/me').expect(401);
});
it('denies stale, unassigned or changed teacher claims', async () => {
  const assigned = { role: 'teacher', classroomId: 'a' };
  for (const claims of [
    { role: 'student' },
    { role: 'teacher' },
    { role: 'teacher', classroomId: 'b' },
  ]) {
    await setup(assigned, claims).get('/teacher').expect(403);
  }
  await setup(assigned).get('/teacher').expect(200);
});
it('does not invalidate credentials on a storage failure', async () => {
  const { get, service } = setup({ role: 'student' });
  vi.mocked(service.getUser).mockRejectedValueOnce(new Error('offline'));
  await get('/me').expect(503);
});

it('never authorizes a teacher view without a current matching classroom', async () => {
  const { get } = setup(
    { role: 'teacher', classroomId: 'old' },
    { role: 'teacher', classroomId: 'new' }
  );
  const profile = await get('/me').expect(200);
  expect(profile.body.role).toBe('student');
});

it('fails closed for Firebase reads and writes if the database is missing', async () => {
  const store = createDemoStore();
  const service = createFirestoreService(null, store);
  const { user } = service.sessions.issue('student', 'en');
  const seed = [...store.questions.values()][0];
  await expect(service.getUser(user.userId, false)).rejects.toThrow();
  await expect(service.getQuestionById(seed.questionId, false)).rejects.toThrow();
  await expect(service.saveQuestion(seed, false)).rejects.toThrow();
  await expect(service.getQuiz('quiz_id', false)).rejects.toThrow();
  await expect(service.submitQuiz('quiz_id', user.userId, [0, 0, 0], false)).rejects.toThrow();
});
