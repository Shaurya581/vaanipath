import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { audioUpload, isValidAudioSignature } from '../middleware/upload.js';
import type { GeminiService } from '../services/geminiService.js';

const TranscribeBodySchema = z.object({
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
});

interface SpeechRouterDeps {
  requireAuth: RequestHandler;
  geminiService: GeminiService;
}

export function createSpeechRouter({
  requireAuth,
  geminiService,
}: SpeechRouterDeps): Router {
  const router = Router();

  router.post(
    '/transcribe',
    requireAuth,
    audioUpload.single('audio'),
    asyncHandler(async (req, res) => {
      const parsed = TranscribeBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Unsupported or missing language' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'Audio file is required' });
        return;
      }

      if (!isValidAudioSignature(req.file.buffer)) {
        res.status(400).json({ error: 'Invalid audio file signature.' });
        return;
      }

      try {
        const result = await geminiService.transcribeAudio({
          audioBuffer: req.file.buffer,
          mimeType: req.file.mimetype,
          language: parsed.data.language,
        });
        res.status(200).json(result);
      } catch {
        res.status(502).json({
          error: 'Unable to transcribe audio right now. Please try again.',
        });
      }
    })
  );

  return router;
}
