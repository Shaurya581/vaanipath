import { Router, type RequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthenticatedRequest } from './auth.js';
import { sendError } from './errorHandler.js';

const common = {
  windowMs: 60_000,
  standardHeaders: 'draft-8' as const,
  legacyHeaders: false,
  handler: (_req: AuthenticatedRequest, res: Response) => sendError(res, 429, 'Please retry later'),
};

// Per-process limits. Only trust addresses provided by the connected peer.
export const requestLimit = () => rateLimit({ ...common, limit: 120 });
export const sessionLimit = () => rateLimit({ ...common, limit: 10 });

export function aiGuard(auth: RequestHandler) {
  const guard = Router();
  guard.use(auth);
  guard.use(
    rateLimit({
      ...common,
      keyGenerator: (req: AuthenticatedRequest) => req.user!.userId,
      limit: (req: AuthenticatedRequest) => (req.user!.isDemo ? 12 : 30),
    })
  );
  let active = 0;
  guard.use((_req, res, next) => {
    if (active >= 6) {
      sendError(res, 503, 'Too many requests in progress');
      return;
    }
    active++;
    res.once('close', () => {
      active--;
    });
    next();
  });
  return guard;
}
