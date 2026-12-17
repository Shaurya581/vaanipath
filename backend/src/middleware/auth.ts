import { sendError } from '../middleware/errorHandler.js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { AppConfig } from '../config/env.js';
import type { FirestoreService } from '../services/firestoreService.js';
import type { UserProfile } from '../types/api.js';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  classroomId?: string;
}

interface AuthMiddlewareDeps {
  config: AppConfig;
  firestoreService: FirestoreService;
  firebaseAuth: Auth | null;
}

export function createAuthMiddleware({
  config,
  firestoreService,
  firebaseAuth,
}: AuthMiddlewareDeps): RequestHandler {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      sendError(res, 401, 'Missing or invalid Authorization header');
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();

    if (token.startsWith('demo:')) {
      if (!config.demoModeEnabled) {
        sendError(res, 401, 'Demo mode is disabled');
        return;
      }
      const profile = firestoreService.sessions.resolve(token);
      if (!profile) {
        sendError(res, 401, 'Invalid or expired demo session');
        return;
      }
      req.user = profile;
      next();
      return;
    }

    if (!firebaseAuth) {
      sendError(res, 401, 'Firebase authentication is not configured');
      return;
    }

    try {
      const decoded = await firebaseAuth.verifyIdToken(token, true);
      if (decoded.uid.startsWith('demo-') || decoded.uid.includes('/')) {
        sendError(res, 401, 'Invalid user identifier');
        return;
      }

      // Both the signed token and the current Admin record must authorize access.
      // This also closes the window between role removal and the next token refresh.
      const account = await firebaseAuth.getUser(decoded.uid);
      if (account.disabled) {
        sendError(res, 401, 'Account disabled');
        return;
      }
      const claims = account.customClaims ?? {};
      if (
        typeof decoded.classroomId === 'string' &&
        /^[A-Za-z0-9_-]{1,100}$/.test(decoded.classroomId) &&
        claims.classroomId === decoded.classroomId
      ) {
        req.classroomId = decoded.classroomId;
      }
      const role =
        req.classroomId && decoded.role === 'teacher' && claims.role === 'teacher'
          ? 'teacher'
          : 'student';
      const stored = await firestoreService.getUser(decoded.uid, false);
      const profile: UserProfile = {
        userId: decoded.uid,
        role,
        isDemo: false,
        name: stored?.name || decoded.name || (role === 'teacher' ? 'Teacher' : 'Student'),
        preferredLanguage: stored?.preferredLanguage ?? 'en',
        class: stored?.class ?? 7,
        createdAt: stored?.createdAt ?? new Date().toISOString(),
      };
      if (!stored || stored.role !== role || stored.userId !== decoded.uid || stored.isDemo) {
        await firestoreService.upsertUser(profile);
      }
      req.user = profile;
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      if (
        /^auth\/(argument-error|invalid-id-token|id-token-expired|id-token-revoked|user-disabled|user-not-found)$/.test(
          code
        )
      ) {
        sendError(res, 401, 'Invalid or expired authentication token');
      } else {
        sendError(res, 503, 'Authentication service unavailable');
      }
      return;
    }
    next();
  };
}

export function requireTeacher(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    sendError(res, 401, 'Authentication required');
    return;
  }
  if (req.user.role !== 'teacher' || (!req.user.isDemo && !req.classroomId)) {
    sendError(res, 403, 'Teacher role required');
    return;
  }
  next();
}
