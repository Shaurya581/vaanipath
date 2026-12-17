import { sendError } from '../middleware/errorHandler.js';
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

  router.post(
    '/demo',
    asyncHandler(async (req, res) => {
      if (!config.demoModeEnabled) {
        sendError(res, 403, 'Demo mode is disabled in this environment');
        return;
      }

      const parsed = DemoLoginSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(res, 400, 'Invalid demo login payload');
        return;
      }

      const { role, preferredLanguage } = parsed.data;
      res
        .set('Cache-Control', 'no-store')
        .json(firestoreService.sessions.issue(role, preferredLanguage));
    })
  );

  router.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.user?.isDemo)
      firestoreService.sessions.revoke(req.headers.authorization!.slice(7).trim());
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.status(200).json({ user: req.user });
  });

  router.patch(
    '/me',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = UpdateMeSchema.safeParse(req.body);
      if (!parsed.success || !req.user) {
        sendError(res, 400, 'Invalid profile update payload');
        return;
      }

      const updated = await firestoreService.updateUser(
        req.user.userId,
        parsed.data,
        Boolean(req.user.isDemo)
      );
      if (!updated) {
        sendError(res, 404, 'User profile not found');
        return;
      }

      res.status(200).json({ user: { ...req.user, ...parsed.data } });
    })
  );

  return router;
}
