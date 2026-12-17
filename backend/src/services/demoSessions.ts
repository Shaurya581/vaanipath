import { randomBytes, randomUUID } from 'node:crypto';
import type { LanguageCode, UserProfile, UserRole } from '../types/api.js';
import type { DemoStore } from './demoStore.js';

const lifetimeMs = 60 * 60 * 1000;

export function createDemoSessions(store: DemoStore) {
  const sessions = new Map<string, { userId: string; expiry: number; timer: NodeJS.Timeout }>();

  function revoke(token: string) {
    const session = sessions.get(token);
    if (!session) return;
    sessions.delete(token);
    clearTimeout(session.timer);
    store.users.delete(session.userId);
    for (const [id, question] of store.questions) {
      if (question.userId === session.userId) store.questions.delete(id);
    }
    for (const [id, quiz] of store.quizzes) {
      if (quiz.userId === session.userId) store.quizzes.delete(id);
    }
  }

  return {
    issue(role: UserRole, preferredLanguage: LanguageCode) {
      const token = 'demo:' + randomBytes(32).toString('base64url');
      const user: UserProfile = {
        userId: 'demo-' + randomUUID(),
        name: role === 'teacher' ? 'Demo Teacher' : 'Demo Student',
        role,
        preferredLanguage,
        class: 7,
        createdAt: new Date().toISOString(),
        isDemo: true,
      };
      const expiry = Date.now() + lifetimeMs;
      const timer = setTimeout(() => revoke(token), lifetimeMs).unref();
      sessions.set(token, { userId: user.userId, expiry, timer });
      store.users.set(user.userId, user);
      return { token, user, expiresAt: new Date(expiry).toISOString() };
    },
    resolve(token: string) {
      const session = sessions.get(token);
      if (!session) return;
      if (Date.now() >= session.expiry) return revoke(token);
      return store.users.get(session.userId);
    },
    revoke,
  };
}
