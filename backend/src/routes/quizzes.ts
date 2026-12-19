import { sendError, providerFailure } from '../middleware/errorHandler.js';
import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { FirestoreService } from '../services/firestoreService.js';
import type { GeminiService } from '../services/geminiService.js';
import { InvalidQuizContent } from '../services/providerError.js';
import type { QuizQuestionFull, QuizQuestionPublic } from '../types/api.js';

const GenerateQuizSchema = z.object({
  chapterId: z.literal('class7-science-ch1').optional(),
  questionId: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,100}$/)
    .optional(),
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
});

const SubmitQuizSchema = z.object({
  answers: z.array(z.number().int().min(0).max(3)).length(3),
});

interface QuizzesRouterDeps {
  requireAuth: RequestHandler;
  requireAi: RequestHandler;
  geminiService: GeminiService;
  firestoreService: FirestoreService;
}

function normalizeQuizQuestions(raw: QuizQuestionFull[]): QuizQuestionFull[] {
  if (raw.length !== 3) {
    throw new InvalidQuizContent('count');
  }

  const key = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const seenQuestions = new Set<string>();
  return raw.map((q, idx) => {
    const question = key(q.question);
    if (!question || seenQuestions.has(question) || !q.explanation.trim()) {
      throw new InvalidQuizContent('duplicate-or-blank');
    }
    seenQuestions.add(question);
    const trimmedOptions = q.options.map((o) => o.trim());
    if (
      trimmedOptions.length !== 4 ||
      new Set(trimmedOptions.map(key)).size !== 4 ||
      trimmedOptions.some((o) => !o)
    ) {
      throw new InvalidQuizContent('options');
    }

    // Never expose a provider-generated identifier that may encode an answer.
    const id = `q_${idx + 1}`;

    return {
      id,
      question: q.question.trim(),
      options: trimmedOptions as [string, string, string, string],
      correctIndex: q.correctIndex,
      explanation: q.explanation.trim(),
    };
  });
}

function toPublicQuestions(questions: QuizQuestionFull[]): QuizQuestionPublic[] {
  return questions.map(({ id, question, options }) => ({
    id,
    question,
    options,
  }));
}

// Two drafts of at most 25 seconds each fit the 60-second client deadline.
const MAX_DRAFTS = 2;

async function draftQuiz(
  geminiService: GeminiService,
  input: Parameters<GeminiService['generateQuiz']>[0]
): Promise<QuizQuestionFull[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      return normalizeQuizQuestions(await geminiService.generateQuiz(input));
    } catch (error) {
      // Provider failures (quota, outage, timeout) are reported at once, never repeated.
      if (!(error instanceof InvalidQuizContent)) throw error;
      console.error('[quiz] rejected draft', { attempt, rule: error.rule });
      if (attempt >= MAX_DRAFTS) throw error;
    }
  }
}

export function createQuizzesRouter({
  requireAuth,
  requireAi,
  geminiService,
  firestoreService,
}: QuizzesRouterDeps): Router {
  const router = Router();

  router.post(
    '/generate',
    requireAi,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = GenerateQuizSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(res, 400, 'Invalid quiz generation payload');
        return;
      }

      const { chapterId: requestedChapterId, questionId, language } = parsed.data;
      const isDemo = Boolean(req.user!.isDemo);
      let chapterId: string;
      let chapterName: string;
      let chapterText: string;
      let doubtContext: string | undefined;
      if (questionId) {
        const question = await firestoreService.getQuestionById(questionId, isDemo);
        if (!question || question.userId !== req.user!.userId) {
          sendError(res, 404, 'Grounded question not found.');
          return;
        }
        if (!question.aiResponse.isAvailableInText) {
          sendError(res, 400, 'A quiz needs a verified answer from study material.');
          return;
        }
        chapterId = question.chapterId;
        chapterName = question.studyContext?.chapter || question.studyContext?.subject || 'Uploaded study material';
        // Concept labels are too short to quote as evidence, and the model tends to quote them.
        chapterText = [
          question.aiResponse.directAnswer,
          ...question.aiResponse.stepByStepExplanation,
        ].join('\n');
        doubtContext = question.questionText;
      } else if (requestedChapterId === 'class7-science-ch1' && isDemo) {
        const sample = await firestoreService.getChapter(requestedChapterId, isDemo);
        if (!sample) {
          sendError(res, 404, 'Sample chapter not found.');
          return;
        }
        chapterId = sample.chapterId;
        chapterName = sample.chapterName;
        chapterText = sample.textbookInformation;
      } else if (requestedChapterId === 'class7-science-ch1') {
        sendError(res, 403, 'The sample chapter is available in demo mode only.');
        return;
      } else {
        sendError(res, 400, 'Ask a question from study material before creating a quiz.');
        return;
      }

      try {
        const normalized = await draftQuiz(geminiService, {
          language,
          chapterName,
          chapterText,
          doubtContext,
        });
        const quizId = `quiz_${randomUUID()}`;

        await firestoreService.saveQuiz(
          {
            quizId,
            chapterId,
            userId: req.user!.userId,
            ...(req.classroomId && req.user!.role === 'student'
              ? { classroomId: req.classroomId }
              : {}),
            language,
            questions: normalized,
            score: null,
            createdAt: new Date().toISOString(),
          },
          isDemo
        );

        res.status(200).json({
          quizId,
          chapterId,
          language,
          questions: toPublicQuestions(normalized),
        });
      } catch (error) {
        providerFailure(res, error);
      }
    })
  );

  router.post(
    '/:quizId/submit',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = SubmitQuizSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(res, 400, 'Answers must be an array of 3 valid option indices (0-3).');
        return;
      }

      const quizId = String(req.params.quizId ?? '');
      const isDemo = Boolean(req.user!.isDemo);
      if (!/^quiz_[a-zA-Z0-9_-]{1,80}$/.test(quizId)) {
        sendError(res, 400, 'Invalid quiz ID');
        return;
      }
      const result = await firestoreService.submitQuiz(
        quizId,
        req.user!.userId,
        parsed.data.answers,
        isDemo
      );
      if (result.status !== 200) {
        sendError(res, result.status, result.error);
        return;
      }
      res.json({
        quizId,
        score: result.score,
        total: result.results.length,
        results: result.results,
      });
    })
  );

  return router;
}
