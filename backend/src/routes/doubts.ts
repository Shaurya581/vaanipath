import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { imageUpload, isValidImageSignature } from '../middleware/upload.js';
import type { FirestoreService } from '../services/firestoreService.js';
import type { GeminiService } from '../services/geminiService.js';
import { validateTextbookReference } from '../services/referenceValidator.js';

const SolveDoubtBodySchema = z.object({
  questionText: z.string().trim().min(1, 'Question text is required').max(1000),
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
  chapterId: z.string().trim().min(1).default('class7-science-ch1'),
});

interface DoubtsRouterDeps {
  requireAuth: RequestHandler;
  geminiService: GeminiService;
  firestoreService: FirestoreService;
}

export function createDoubtsRouter({
  requireAuth,
  geminiService,
  firestoreService,
}: DoubtsRouterDeps): Router {
  const router = Router();

  router.post(
    '/solve',
    requireAuth,
    imageUpload.single('image'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      let verifiedImageMime: string | undefined;
      if (req.file) {
        const detectedMime = isValidImageSignature(req.file.buffer);
        if (!detectedMime) {
          res.status(400).json({
            error: 'Invalid image file signature. Only valid JPG, JPEG, and PNG files are allowed.',
          });
          return;
        }
        verifiedImageMime = detectedMime;
      }

      const parsed = SolveDoubtBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid doubt request payload',
        });
        return;
      }

      const { questionText, language, chapterId } = parsed.data;
      const chapter = await firestoreService.getChapter(chapterId);
      if (!chapter) {
        res.status(404).json({ error: `Chapter not found: ${chapterId}` });
        return;
      }

      try {
        const rawAiResponse = await geminiService.solveDoubt({
          questionText,
          language,
          chapterName: chapter.chapterName,
          chapterText: chapter.textbookInformation,
          imageBuffer: req.file?.buffer,
          imageMimeType: verifiedImageMime,
        });

        const refCheck = validateTextbookReference(
          rawAiResponse.textbookReference,
          chapter.textbookInformation,
          rawAiResponse.isAvailableInText
        );

        const aiResponse = {
          ...rawAiResponse,
          textbookReference: refCheck.textbookReference,
          isAvailableInText: refCheck.isAvailableInText,
        };

        const record = await firestoreService.saveQuestion(
          {
            questionId: `q_${randomUUID()}`,
            userId: req.user!.userId,
            chapterId,
            questionText,
            language,
            textbookReference: aiResponse.textbookReference,
            aiResponse,
            createdAt: new Date().toISOString(),
          },
          Boolean(req.user!.isDemo)
        );

        res.status(200).json(record);
      } catch {
        res.status(502).json({
          error: 'Unable to process your doubt right now. Please try again.',
        });
      }
    })
  );

  router.get(
    '/history',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const rawLimit = Number(req.query.limit ?? 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 10;
      const questions = await firestoreService.getUserQuestions(
        req.user!.userId,
        limit,
        Boolean(req.user!.isDemo)
      );
      res.status(200).json({ questions });
    })
  );

  return router;
}
