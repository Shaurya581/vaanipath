import type { Auth, User } from 'firebase/auth';
import { demoSession, type DemoSession, type UserProfile } from '../types';
import { apiClient, ApiError } from './apiClient';

const SESSION_KEY = 'vaanipath_session';

export function rememberDemo(session: DemoSession | null) {
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(demoSession.parse(session)));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage is optional. Authentication still works in memory.
  }
}

export function readDemo(): DemoSession | null {
  try {
    localStorage.removeItem(SESSION_KEY);
    return demoSession.parse(JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null'));
  } catch {
    rememberDemo(null);
    return null;
  }
}

export interface Session {
  user: UserProfile;
  getToken: () => Promise<string>;
  demo?: DemoSession;
}

export async function verifyDemo(demo: DemoSession): Promise<Session> {
  const { user } = await apiClient.getMe(demo.token);
  if (!user.isDemo || !demoSession.safeParse(demo).success) throw new ApiError(401, 'UNAUTHORIZED');
  return { user, getToken: async () => demo.token, demo };
}

export async function verifyFirebase(auth: Auth, account: User): Promise<Session> {
  const getToken = async () => {
    const current = auth.currentUser;
    if (current?.uid !== account.uid) throw new ApiError(401, 'UNAUTHORIZED');
    try {
      return await current.getIdToken();
    } catch (cause) {
      const code = (cause as { code?: string })?.code ?? '';
      if (
        /^auth\/(user-disabled|user-not-found|invalid-user-token|user-token-expired|id-token-revoked)$/.test(
          code
        )
      ) {
        throw new ApiError(401, 'UNAUTHORIZED');
      }
      throw cause;
    }
  };
  const { user } = await apiClient.getMe(getToken);
  if (user.userId !== account.uid || user.isDemo || auth.currentUser?.uid !== account.uid) {
    throw new ApiError(401, 'UNAUTHORIZED');
  }
  return { user, getToken };
}
