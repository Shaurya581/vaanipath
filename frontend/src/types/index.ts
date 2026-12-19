import { z } from 'zod';

const text = z.string().trim().min(1);
const count = z.number().int().nonnegative();
const index = count.max(3);
const language = z.enum(['en', 'hi', 'hinglish', 'ta']);
const role = z.enum(['student', 'teacher']);
const timestamp = z.string().datetime({ offset: true });

const user = z.object({
  userId: text,
  name: text,
  role,
  preferredLanguage: language,
  class: z.number().int().min(6).max(10),
  createdAt: timestamp,
  isDemo: z.boolean().optional(),
});

export const demoSession = z.object({
  token: z.string().regex(/^demo:[A-Za-z0-9_-]+$/),
  expiresAt: timestamp.refine((value) => Date.parse(value) > Date.now()),
});

const answer = z.object({
  directAnswer: text,
  stepByStepExplanation: z.array(text),
  importantConcepts: z.array(text),
  textbookReference: text.nullable(),
  isAvailableInText: z.boolean(),
  evidenceStatus: z.enum(['supported', 'not_found', 'unclear']).optional(),
  outsideMaterialExplanation: text.nullable().optional(),
  needsClearerUpload: z.boolean().optional(),
});

const studyContext = z.object({
  classLevel: z.string().max(40).optional(),
  subject: z.string().max(80).optional(),
  board: z.string().max(80).optional(),
  chapter: z.string().max(120).optional(),
});
const studyResource = z.object({
  resourceId: text,
  displayName: text,
  mimeType: text,
  sizeBytes: count,
  pageCount: count.nullable(),
  status: z.literal('ready'),
  createdAt: timestamp,
});

const summary = z.object({
  questionId: text,
  chapterId: text,
  questionText: text,
  language,
  createdAt: timestamp,
});
const question = summary.extend({
  userId: text,
  textbookReference: text.nullable(),
  aiResponse: answer,
  studyContext: studyContext.optional(),
  resourceReferences: z.array(z.object({ displayName: text, mimeType: text })).optional(),
});
const quizQuestion = z.object({
  id: text,
  question: text,
  options: z.tuple([text, text, text, text]),
});
const evaluation = z.object({
  id: text,
  selectedIndex: index,
  correctIndex: index,
  isCorrect: z.boolean(),
  explanation: text,
});

export const responses = {
  health: z.object({
    ok: z.literal(true),
    demoModeEnabled: z.boolean(),
    firebaseConfigured: z.boolean(),
    geminiConfigured: z.boolean(),
    sampleAnswers: z.boolean().optional(),
  }),
  demo: demoSession.extend({ user: user.extend({ isDemo: z.literal(true) }) }),
  profile: z.object({ user }),
  logout: z.object({ ok: z.literal(true) }),
  question,
  studySession: z.object({
    sessionId: text,
    context: studyContext,
    resources: z.array(studyResource),
    createdAt: timestamp,
  }),
  studyResource: z.object({ resource: studyResource }),
  studySummary: z.object({ summary: text.max(900), subject: z.string().max(100), topic: z.string().max(120) }),
  history: z.object({ questions: z.array(question) }),
  reading: z.object({
    text: z.string().max(20000),
    original: z.string().max(20000).optional(),
    provider: z.enum(['mac', 'gemini']),
  }),
  transcript: z.object({ transcript: text, language }),
  speech: z.discriminatedUnion('fallbackRecommended', [
    z.object({
      fallbackRecommended: z.literal(true),
      audioBase64: z.null(),
      mimeType: z.null(),
      reason: text.optional(),
    }),
    z.object({
      fallbackRecommended: z.literal(false),
      audioBase64: text,
      mimeType: text.startsWith('audio/'),
      reason: text.optional(),
    }),
  ]),
  quiz: z.object({
    quizId: text,
    chapterId: text,
    language,
    questions: z.array(quizQuestion).length(3),
  }),
  result: z.object({
    quizId: text,
    score: count.max(3),
    total: z.literal(3),
    results: z.array(evaluation).length(3),
  }),
  analytics: z.object({
    totalQuestions: count,
    topDoubts: z.array(z.object({ topic: text, count, sampleQuestion: text })),
    chapterDistribution: z.array(z.object({ chapterId: text, chapterName: text, count })),
    misunderstoodConcepts: z.array(z.object({ concept: text, count })),
    recentQuestions: z.array(summary),
  }),
};

export type LanguageCode = z.infer<typeof language>;
export type UserRole = z.infer<typeof role>;
export type UserProfile = z.infer<typeof user>;
export type DemoSession = z.infer<typeof demoSession>;
export type DoubtAnswer = z.infer<typeof answer>;
export type QuestionRecord = z.infer<typeof question>;
export type QuizQuestionPublic = z.infer<typeof quizQuestion>;
export type QuizEvaluationItem = z.infer<typeof evaluation>;
export type TeacherAnalytics = z.infer<typeof responses.analytics>;
