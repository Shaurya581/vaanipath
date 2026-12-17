import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { FirestoreService } from '../services/firestoreService.js';
import type { GeminiService } from '../services/geminiService.js';
import type {
  QuizEvaluationItem,
  QuizQuestionFull,
  QuizQuestionPublic,
} from '../types/api.js';

const GenerateQuizSchema = z.object({
  chapterId: z.string().trim().min(1).default('class7-science-ch1'),
  questionId: z.string().trim().min(1).optional(),
  language: z.enum(['en', 'hi', 'hinglish', 'ta']),
});

const SubmitQuizSchema = z.object({
  answers: z.array(z.number().int().min(0).max(3)).length(3),
});

interface QuizzesRouterDeps {
  requireAuth: RequestHandler;
  geminiService: GeminiService;
  firestoreService: FirestoreService;
}

function normalizeQuizQuestions(raw: QuizQuestionFull[]): QuizQuestionFull[] {
  if (raw.length !== 3) {
    throw new Error('Quiz must contain exactly 3 questions');
  }

  const seenIds = new Set<string>();
  return raw.map((q, idx) => {
    const trimmedOptions = q.options.map((o) => o.trim());
    if (trimmedOptions.length !== 4 || trimmedOptions.some((o) => !o)) {
      throw new Error('Each quiz question must have 4 non-empty options');
    }

    let id = q.id.trim();
    if (!id || seenIds.has(id)) {
      id = `q_${idx + 1}`;
    }
    while (seenIds.has(id)) {
      id = `${id}_${idx + 1}`;
    }
    seenIds.add(id);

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

export function createQuizzesRouter({
  requireAuth,
  geminiService,
  firestoreService,
}: QuizzesRouterDeps): Router {
  const router = Router();

  router.post(
    '/generate',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = GenerateQuizSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid quiz generation payload' });
        return;
      }

      const { chapterId, questionId, language } = parsed.data;
      const isDemo = Boolean(req.user!.isDemo);

      const chapter = await firestoreService.getChapter(chapterId);
      if (!chapter) {
        res.status(404).json({ error: `Chapter not found: ${chapterId}` });
        return;
      }

      let doubtContext: string | undefined;
      if (questionId) {
        const question = await firestoreService.getQuestionById(questionId, isDemo);
        if (question && question.userId === req.user!.userId) {
          doubtContext = question.questionText;
        }
      }

      try {
        const generated = await geminiService.generateQuiz({
          language,
          chapterName: chapter.chapterName,
          chapterText: chapter.textbookInformation,
          doubtContext,
        });

        const normalized = normalizeQuizQuestions(generated);
        const quizId = `quiz_${randomUUID()}`;

        await firestoreService.saveQuiz(
          {
            quizId,
            chapterId,
            userId: req.user!.userId,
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
      } catch {
        res.status(502).json({
          error: 'Unable to generate quiz right now. Please try again.',
        });
      }
    })
  );

  router.post(
    '/:quizId/submit',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = SubmitQuizSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Answers must be an array of 3 valid option indices (0-3).' });
        return;
      }

      const quizId = String(req.params.quizId ?? '');
      const isDemo = Boolean(req.user!.isDemo);
      const quiz = await firestoreService.getQuiz(quizId, isDemo);

      if (!quiz) {
        res.status(404).json({ error: 'Quiz not found' });
        return;
      }

      if (quiz.userId !== req.user!.userId) {
        res.status(403).json({ error: 'You do not have permission to submit this quiz' });
        return;
      }

      if (quiz.score !== null) {
        res.status(409).json({ error: 'Quiz has already been submitted' });
        return;
      }

      const results: QuizEvaluationItem[] = quiz.questions.map((q, idx) => {
        const selectedIndex = parsed.data.answers[idx];
        const isCorrect = selectedIndex === q.correctIndex;
        return {
          id: q.id,
          selectedIndex,
          correctIndex: q.correctIndex,
          isCorrect,
          explanation: q.explanation,
        };
      });

      const score = results.filter((r) => r.isCorrect).length;
      await firestoreService.updateQuizScore(quizId, score, isDemo);

      res.status(200).json({
        quizId,
        score,
        total: quiz.questions.length,
        results,
      });
    })
  );

  return router;
}
