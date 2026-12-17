import { Router, type RequestHandler } from 'express';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { type AuthenticatedRequest, requireTeacher } from '../middleware/auth.js';
import type { FirestoreService } from '../services/firestoreService.js';

interface TeacherRouterDeps {
  requireAuth: RequestHandler;
  firestoreService: FirestoreService;
}

export function createTeacherRouter({ requireAuth, firestoreService }: TeacherRouterDeps): Router {
  const router = Router();

  router.get(
    '/analytics',
    requireAuth,
    requireTeacher,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const analytics = await firestoreService.getTeacherAnalytics(
        Boolean(req.user!.isDemo),
        req.classroomId
      );
      res.status(200).json(analytics);
    })
  );

  return router;
}
