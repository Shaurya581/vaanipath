import { randomUUID } from 'node:crypto';
import { HttpError } from '../middleware/upload.js';

export const STUDY_SESSION_TTL_MS = 30 * 60 * 1000;
export const MAX_SESSION_RESOURCES = 5;
export const MAX_SESSION_BYTES = 20 * 1024 * 1024;
export const MAX_ACTIVE_STUDY_SESSIONS = 50;
export const MAX_STUDY_SESSION_BYTES = 128 * 1024 * 1024;

export interface StudyContext {
  classLevel?: string;
  subject?: string;
  board?: string;
  chapter?: string;
}

export interface StudyResourceInput {
  displayName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number | null;
  buffer: Buffer;
  text?: string;
  pageTexts?: string[];
}

export interface StudyResource extends StudyResourceInput {
  resourceId: string;
  status: 'ready';
  createdAt: string;
}

export type PublicStudyResource = Omit<StudyResource, 'buffer' | 'text'>;

export interface StudySession {
  sessionId: string;
  userId: string;
  context: StudyContext;
  resources: StudyResource[];
  createdAt: string;
  lastActivity: number;
}

function publicResource({ buffer: _buffer, text: _text, pageTexts: _pageTexts, ...resource }: StudyResource) {
  return resource;
}

export function createStudySessionStore(now: () => number = Date.now) {
  const sessions = new Map<string, StudySession>();

  function pruneExpired() {
    const threshold = now() - STUDY_SESSION_TTL_MS;
    for (const [id, session] of sessions) {
      if (session.lastActivity <= threshold) sessions.delete(id);
    }
  }

  function ownedSession(sessionId: string, userId: string): StudySession {
    pruneExpired();
    const session = sessions.get(sessionId);
    if (!session || session.userId !== userId) throw new HttpError(404, 'Study session not found.');
    session.lastActivity = now();
    return session;
  }

  const cleanupTimer = setInterval(pruneExpired, 5 * 60 * 1000);
  cleanupTimer.unref();

  return {
    create(userId: string, context: StudyContext = {}) {
      pruneExpired();
      if (sessions.size >= MAX_ACTIVE_STUDY_SESSIONS) {
        throw new HttpError(429, 'Study sessions are temporarily full. Try again shortly.');
      }
      const currentUserSessions = [...sessions.values()].filter((session) => session.userId === userId);
      if (currentUserSessions.length >= 3) {
        throw new HttpError(429, 'Close an existing study session before starting another.');
      }
      const timestamp = now();
      const session: StudySession = {
        sessionId: randomUUID(),
        userId,
        context,
        resources: [],
        createdAt: new Date(timestamp).toISOString(),
        lastActivity: timestamp,
      };
      sessions.set(session.sessionId, session);
      return this.get(session.sessionId, userId);
    },

    get(sessionId: string, userId: string) {
      const session = ownedSession(sessionId, userId);
      return {
        sessionId: session.sessionId,
        context: session.context,
        resources: session.resources.map(publicResource),
        createdAt: session.createdAt,
      };
    },

    getForSolve(sessionId: string, userId: string) {
      return ownedSession(sessionId, userId);
    },

    updateContext(sessionId: string, userId: string, context: StudyContext) {
      const session = ownedSession(sessionId, userId);
      session.context = context;
      session.lastActivity = now();
    },

    addResource(sessionId: string, userId: string, input: StudyResourceInput) {
      const session = ownedSession(sessionId, userId);
      const bytes = session.resources.reduce((sum, resource) => sum + resource.sizeBytes, 0);
      if (session.resources.length >= MAX_SESSION_RESOURCES) {
        throw new HttpError(413, 'A study session can contain at most five resources.');
      }
      if (bytes + input.sizeBytes > MAX_SESSION_BYTES) {
        throw new HttpError(413, 'The study session resource limit is 20 MB. Remove a resource to continue.');
      }
      const allBytes = [...sessions.values()].reduce(
        (total, active) => total + active.resources.reduce((sum, resource) => sum + resource.sizeBytes, 0),
        0
      );
      if (allBytes + input.sizeBytes > MAX_STUDY_SESSION_BYTES) {
        throw new HttpError(429, 'Study resources are temporarily full. Try again shortly.');
      }
      const resource: StudyResource = {
        ...input,
        resourceId: randomUUID(),
        status: 'ready',
        createdAt: new Date(now()).toISOString(),
      };
      session.resources.push(resource);
      session.lastActivity = now();
      return publicResource(resource);
    },

    removeResource(sessionId: string, userId: string, resourceId: string) {
      const session = ownedSession(sessionId, userId);
      const index = session.resources.findIndex((resource) => resource.resourceId === resourceId);
      if (index < 0) throw new HttpError(404, 'Study resource not found.');
      session.resources.splice(index, 1);
      session.lastActivity = now();
    },

    close(sessionId: string, userId: string) {
      ownedSession(sessionId, userId);
      sessions.delete(sessionId);
    },

    clear() {
      sessions.clear();
    },
    dispose() {
      clearInterval(cleanupTimer);
      sessions.clear();
    },
  };
}
