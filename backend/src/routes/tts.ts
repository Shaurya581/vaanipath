import { sendError } from '../middleware/errorHandler.js';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import type { GeminiService } from '../services/geminiService.js';

const TtsBodySchema = z.object({
  text: z.string().trim().min(1).max(8_000),
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
});

interface TtsRouterDeps {
  requireAuth: RequestHandler;
  geminiService: GeminiService;
}

export function createTtsRouter({ requireAuth, geminiService }: TtsRouterDeps): Router {
  const router = Router();

  router.post(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const parsed = TtsBodySchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(res, 400, 'Invalid TTS request payload');
        return;
      }

      const result = await geminiService.synthesizeSpeech(parsed.data);
      res.status(200).json(result);
    })
  );

  return router;
}
