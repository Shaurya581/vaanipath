import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { FirestoreService } from '../services/firestoreService.js';

const DemoLoginSchema = z.object({
  role: z.enum(['student', 'teacher']),
  preferredLanguage: z.enum(['en', 'hi', 'hinglish', 'ta']).optional().default('en'),
});

const UpdateMeSchema = z.object({
  preferredLanguage: z.enum(['en', 'hi', 'hinglish', 'ta']).optional(),
  name: z.string().trim().min(1).max(80).optional(),
  class: z.number().int().min(6).max(10).optional(),
});

interface AuthRouterDeps {
  config: AppConfig;
  firestoreService: FirestoreService;
  requireAuth: RequestHandler;
}

export function createAuthRouter({
  config,
  firestoreService,
  requireAuth,
}: AuthRouterDeps): Router {
  const router = Router();

  router.post('/demo', asyncHandler(async (req, res) => {
    if (!config.demoModeEnabled) {
      res.status(403).json({ error: 'Demo mode is disabled in this environment' });
      return;
    }

    const parsed = DemoLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid demo login payload' });
      return;
    }

    const { role, preferredLanguage } = parsed.data;
    const userId = `demo-${role}-1`;
    const token = `demo:${role}:${userId}`;

    const existing = await firestoreService.getUser(userId, true);
    const user = await firestoreService.upsertUser({
      userId,
      name: existing?.name ?? (role === 'teacher' ? 'Demo Teacher' : 'Demo Student'),
      role,
      preferredLanguage,
      class: existing?.class ?? 7,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      isDemo: true,
    });

    res.status(200).json({ token, user });
  }));

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.status(200).json({ user: req.user });
  });

  router.patch('/me', requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = UpdateMeSchema.safeParse(req.body);
    if (!parsed.success || !req.user) {
      res.status(400).json({ error: 'Invalid profile update payload' });
      return;
    }

    const updated = await firestoreService.updateUser(
      req.user.userId,
      parsed.data,
      Boolean(req.user.isDemo)
    );
    if (!updated) {
      res.status(404).json({ error: 'User profile not found' });
      return;
    }

    res.status(200).json({ user: updated });
  }));

  return router;
}
