import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Auth } from 'firebase-admin/auth';
import type { AppConfig } from '../config/env.js';
import type { FirestoreService } from '../services/firestoreService.js';
import type { UserProfile, UserRole } from '../types/api.js';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

interface AuthMiddlewareDeps {
  config: AppConfig;
  firestoreService: FirestoreService;
  firebaseAuth: Auth | null;
}

function parseDemoToken(token: string): { role: UserRole; userId: string } | null {
  const parts = token.split(':');
  if (parts.length !== 3 || parts[0] !== 'demo') return null;
  const [, role, userId] = parts;
  if ((role !== 'student' && role !== 'teacher') || !userId) return null;
  return { role, userId };
}

export function createAuthMiddleware({
  config,
  firestoreService,
  firebaseAuth,
}: AuthMiddlewareDeps): RequestHandler {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid Authorization header' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();

    if (token.startsWith('demo:')) {
      if (!config.demoModeEnabled) {
        res.status(401).json({ error: 'Demo mode is disabled' });
        return;
      }
      const parsed = parseDemoToken(token);
      if (!parsed) {
        res.status(401).json({ error: 'Invalid demo token' });
        return;
      }

      let profile = await firestoreService.getUser(parsed.userId, true);
      if (!profile) {
        profile = await firestoreService.upsertUser({
          userId: parsed.userId,
          name: parsed.role === 'teacher' ? 'Demo Teacher' : 'Demo Student',
          role: parsed.role,
          preferredLanguage: 'en',
          class: 7,
          createdAt: new Date().toISOString(),
          isDemo: true,
        });
      }
      req.user = { ...profile, isDemo: true };
      next();
      return;
    }

    if (!firebaseAuth) {
      res.status(401).json({ error: 'Firebase authentication is not configured' });
      return;
    }

    try {
      const decoded = await firebaseAuth.verifyIdToken(token);
      if (decoded.uid.startsWith('demo-')) {
        res.status(401).json({ error: 'Invalid user identifier' });
        return;
      }

      let profile = await firestoreService.getUser(decoded.uid, false);
      if (!profile) {
        const claimRole = decoded.role === 'teacher' ? 'teacher' : 'student';
        profile = await firestoreService.upsertUser({
          userId: decoded.uid,
          name: decoded.name ?? decoded.email ?? 'Student',
          role: claimRole,
          preferredLanguage: 'en',
          class: 7,
          createdAt: new Date().toISOString(),
          isDemo: false,
        });
      }
      req.user = { ...profile, isDemo: false };
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token' });
    }
  };
}

export function requireTeacher(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role !== 'teacher') {
    res.status(403).json({ error: 'Teacher role required' });
    return;
  }
  next();
}
