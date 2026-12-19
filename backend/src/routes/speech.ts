import { sendError, providerFailure } from '../middleware/errorHandler.js';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { audioUpload, validateAudio } from '../middleware/upload.js';
import type { GeminiService } from '../services/geminiService.js';

const TranscribeBodySchema = z.object({
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
});

interface SpeechRouterDeps {
  requireAuth: RequestHandler;
  geminiService: GeminiService;
}

export function createSpeechRouter({ requireAuth, geminiService }: SpeechRouterDeps): Router {
  const router = Router();

  router.post(
    '/transcribe',
    requireAuth,
    audioUpload.single('audio'),
    asyncHandler(async (req, res) => {
      const parsed = TranscribeBodySchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(res, 400, 'Unsupported or missing language');
        return;
      }

      if (!req.file) {
        sendError(res, 400, 'Audio file is required');
        return;
      }

      const recording = await validateAudio(req.file);
      // validateAudio returns our canonical 44-byte WAV header followed by mono PCM16.
      // Reject only digital silence. Quiet speech must not be removed by a volume threshold.
      if (!recording.audioBuffer.subarray(44).some((byte) => byte !== 0)) {
        return sendError(res, 422, 'No audio signal');
      }
      try {
        const result = await geminiService.transcribeAudio({
          ...recording,
          language: parsed.data.language,
        });
        res.status(200).json(result);
      } catch (error) {
        providerFailure(res, error);
      }
    })
  );

  return router;
}
