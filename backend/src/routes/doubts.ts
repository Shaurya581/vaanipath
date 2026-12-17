import { sendError, providerFailure } from '../middleware/errorHandler.js';
import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { imageUpload, validateImage } from '../middleware/upload.js';
import type { FirestoreService } from '../services/firestoreService.js';
import type { GeminiService } from '../services/geminiService.js';

const SolveDoubtBodySchema = z.object({
  questionText: z.string().trim().min(1, 'Question text is required').max(1000),
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
  chapterId: z.literal('class7-science-ch1').default('class7-science-ch1'),
});

interface DoubtsRouterDeps {
  requireAuth: RequestHandler;
  requireAi: RequestHandler;
  geminiService: GeminiService;
  firestoreService: FirestoreService;
}

export function createDoubtsRouter({
  requireAuth,
  requireAi,
  geminiService,
  firestoreService,
}: DoubtsRouterDeps): Router {
  const router = Router();

  router.post(
    '/solve',
    requireAi,
    imageUpload.single('image'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const verifiedImageMime = req.file ? await validateImage(req.file) : undefined;
      const parsed = SolveDoubtBodySchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(res, 400, 'Invalid doubt request payload');
        return;
      }

      const { questionText, language, chapterId } = parsed.data;
      const chapter = await firestoreService.getChapter(chapterId, Boolean(req.user!.isDemo));
      if (!chapter) {
        sendError(res, 404, `Chapter not found: ${chapterId}`);
        return;
      }

      try {
        const aiResponse = await geminiService.solveDoubt({
          questionText,
          language,
          chapterName: chapter.chapterName,
          chapterText: chapter.textbookInformation,
          imageBuffer: req.file?.buffer,
          imageMimeType: verifiedImageMime,
        });

        const record = await firestoreService.saveQuestion(
          {
            questionId: `q_${randomUUID()}`,
            userId: req.user!.userId,
            ...(req.classroomId && req.user!.role === 'student'
              ? { classroomId: req.classroomId }
              : {}),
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
      } catch (error) {
        providerFailure(res, error);
      }
    })
  );

  router.get(
    '/history',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const rawLimit = Number(req.query.limit ?? 10);
      if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 50) {
        sendError(res, 400, 'Invalid history limit');
        return;
      }
      const limit = rawLimit;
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
