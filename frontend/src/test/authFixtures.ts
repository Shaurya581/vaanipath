import type { UserProfile, UserRole } from '../types';

export const health = {
  ok: true,
  demoModeEnabled: true,
  geminiConfigured: false,
  firebaseConfigured: false,
};

export function demo(role: UserRole) {
  const user: UserProfile = {
    userId: 'demo-id',
    name: 'Demo',
    role,
    preferredLanguage: 'en',
    class: 7,
    createdAt: '2026-01-01T00:00:00.000Z',
    isDemo: true,
  };
  return {
    token: 'demo:randomTokenForTestsOnly',
    expiresAt: new Date(Date.now() + 60000).toISOString(),
    user,
  };
}

export function pendingResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}
