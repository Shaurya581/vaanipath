import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { providerFailure } from '../middleware/errorHandler.js';
import { resourceUpload, validateResource } from '../middleware/upload.js';
import type { FirestoreService } from '../services/firestoreService.js';
import type { StudyQuestionSolver } from '../services/studyQuestionSolver.js';
import type { createStudySessionStore } from '../services/studySessionStore.js';
import type { LanguageCode, QuestionRecord } from '../types/api.js';

const ContextSchema = z.object({
  classLevel: z.string().trim().max(40).optional(),
  subject: z.string().trim().max(80).optional(),
  board: z.string().trim().max(80).optional(),
  chapter: z.string().trim().max(120).optional(),
});
const CreateSessionSchema = z.object({ context: ContextSchema.optional() }).strict();
const QuestionSchema = z.object({
  questionText: z.string().trim().min(1).max(1000),
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
  selectedResourceIds: z.array(z.string().uuid()).min(1).max(5),
  context: ContextSchema.optional(),
  focus: z.string().trim().max(200).optional(),
}).strict();
const SummarySchema = z.object({
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
  selectedResourceIds: z.array(z.string().uuid()).min(1).max(5),
}).strict();

function studentOnly(req: AuthenticatedRequest, res: Parameters<RequestHandler>[1], next: Parameters<RequestHandler>[2]) {
  if (req.user?.role !== 'student') {
    res.status(403).json({ error: 'Student access required' });
    return;
  }
  next();
}

function safeDisplayName(original: string) {
  const name = original.split(/[\\/]/u).pop()?.replace(/[\u0000-\u001f\u007f]/gu, '').trim();
  return (name || 'Study resource').slice(0, 120);
}

interface StudySessionsRouterDeps {
  requireAuth: RequestHandler;
  requireAi: RequestHandler;
  store: ReturnType<typeof createStudySessionStore>;
  studyQuestionSolver: StudyQuestionSolver;
  firestoreService: FirestoreService;
}

export function createStudySessionsRouter({
  requireAuth,
  requireAi,
  store,
  studyQuestionSolver,
  firestoreService,
}: StudySessionsRouterDeps) {
  const router = Router();

  router.post(
    '/',
    requireAuth,
    studentOnly,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = CreateSessionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid study context.' });
        return;
      }
      res.status(201).json(store.create(req.user!.userId, parsed.data.context));
    })
  );

  router.get(
    '/:sessionId',
    requireAuth,
    studentOnly,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      res.json(store.get(req.params.sessionId, req.user!.userId));
    })
  );

  router.post(
    '/:sessionId/summary',
    requireAi,
    studentOnly,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = SummarySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Select study resources to summarize.' });
        return;
      }
      const session = store.getForSolve(req.params.sessionId, req.user!.userId);
      const resourceMap = new Map(session.resources.map((resource) => [resource.resourceId, resource]));
      const selected = parsed.data.selectedResourceIds.map((id) => resourceMap.get(id));
      if (selected.some((resource) => !resource) || new Set(parsed.data.selectedResourceIds).size !== selected.length) {
        res.status(400).json({ error: 'Select resources that belong to this study session.' });
        return;
      }
      try {
        res.json(await studyQuestionSolver.summarize({
          language: parsed.data.language as LanguageCode,
          resources: selected as NonNullable<(typeof selected)[number]>[],
        }));
      } catch (error) {
        providerFailure(res, error);
      }
    })
  );

  router.post(
    '/:sessionId/resources',
    requireAuth,
    studentOnly,
    resourceUpload.single('resource'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Add a JPG, PNG, PDF, or plain-text resource.' });
        return;
      }
      const validated = await validateResource(req.file);
      const resource = store.addResource(req.params.sessionId, req.user!.userId, {
        displayName: safeDisplayName(req.file.originalname),
        mimeType: validated.mimeType,
        sizeBytes: req.file.size,
        pageCount: validated.pageCount,
        buffer: req.file.buffer,
        ...(validated.text === undefined ? {} : { text: validated.text }),
        ...(validated.pageTexts === undefined ? {} : { pageTexts: validated.pageTexts }),
      });
      res.status(201).json({ resource });
    })
  );

  router.delete(
    '/:sessionId/resources/:resourceId',
    requireAuth,
    studentOnly,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      store.removeResource(req.params.sessionId, req.user!.userId, req.params.resourceId);
      res.json({ ok: true });
    })
  );

  router.post(
    '/:sessionId/questions',
    requireAi,
    studentOnly,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = QuestionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid study question.' });
        return;
      }
      const session = store.getForSolve(req.params.sessionId, req.user!.userId);
      const resourceMap = new Map(session.resources.map((resource) => [resource.resourceId, resource]));
      const selected = parsed.data.selectedResourceIds.map((id) => resourceMap.get(id));
      if (selected.some((resource) => !resource) || new Set(parsed.data.selectedResourceIds).size !== selected.length) {
        res.status(400).json({ error: 'Select resources that belong to this study session.' });
        return;
      }

      try {
        const language = parsed.data.language as LanguageCode;
        const context = parsed.data.context ?? session.context;
        store.updateContext(req.params.sessionId, req.user!.userId, context);
        const answer = await studyQuestionSolver.solve({
          questionText: parsed.data.questionText,
          language,
          context,
          focus: parsed.data.focus,
          resources: selected as NonNullable<(typeof selected)[number]>[],
        });
        const record: QuestionRecord = {
          questionId: `q_${randomUUID()}`,
          userId: req.user!.userId,
          ...(req.classroomId && req.user!.role === 'student' ? { classroomId: req.classroomId } : {}),
          chapterId: context.chapter || `study-session-${session.sessionId}`,
          studyContext: context,
          resourceReferences: selected.map((resource) => ({
            displayName: resource!.displayName,
            mimeType: resource!.mimeType,
          })),
          questionText: parsed.data.questionText,
          language,
          textbookReference: answer.textbookReference,
          aiResponse: answer,
          createdAt: new Date().toISOString(),
        };
        const saved = await firestoreService.saveQuestion(record, Boolean(req.user!.isDemo));
        res.status(200).json(saved);
      } catch (error) {
        providerFailure(res, error);
      }
    })
  );

  router.delete(
    '/:sessionId',
    requireAuth,
    studentOnly,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      store.close(req.params.sessionId, req.user!.userId);
      res.json({ ok: true });
    })
  );

  return router;
}
