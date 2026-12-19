import { buildAnalytics, missedConcepts, type Summary } from './analytics.js';
import { evaluateQuiz, type Submission } from './quizScoring.js';
import { createDemoSessions } from './demoSessions.js';
import type { Firestore } from 'firebase-admin/firestore';
import type {
  ChapterRecord,
  QuestionRecord,
  QuizRecord,
  TeacherAnalytics,
  UserProfile,
} from '../types/api.js';
import type { DemoStore } from './demoStore.js';

export interface FirestoreService {
  sessions: ReturnType<typeof createDemoSessions>;
  getUser(userId: string, isDemo?: boolean): Promise<UserProfile | null>;
  upsertUser(profile: UserProfile): Promise<UserProfile>;
  updateUser(
    userId: string,
    updates: Partial<Pick<UserProfile, 'preferredLanguage' | 'name' | 'class'>>,
    isDemo?: boolean
  ): Promise<UserProfile | null>;
  getChapter(chapterId: string, isDemo?: boolean): Promise<ChapterRecord | null>;
  saveQuestion(question: QuestionRecord, isDemo?: boolean): Promise<QuestionRecord>;
  getQuestionById(questionId: string, isDemo?: boolean): Promise<QuestionRecord | null>;
  getUserQuestions(userId: string, limit?: number, isDemo?: boolean): Promise<QuestionRecord[]>;
  saveQuiz(quiz: QuizRecord, isDemo?: boolean): Promise<QuizRecord>;
  getQuiz(quizId: string, isDemo?: boolean): Promise<QuizRecord | null>;
  submitQuiz(
    quizId: string,
    userId: string,
    answers: number[],
    isDemo: boolean
  ): Promise<Submission>;
  getTeacherAnalytics(isDemo: boolean, classroomId?: string): Promise<TeacherAnalytics>;
}

export function createFirestoreService(
  db: Firestore | null,
  demoStore: DemoStore,
  { liveDemoAnalytics = false } = {}
): FirestoreService {
  function database(): Firestore {
    if (!db) throw new Error('Firebase storage unavailable');
    return db;
  }

  // Guest teachers see the labelled sample figures, or the real activity of guests once Gemini is
  // on. Only what the report needs is kept: no account, question, answer or typed chapter name.
  const guestQuestions: Summary[] = liveDemoAnalytics ? [] : [...demoStore.questions.values()];
  const guestMistakes: string[] = [];
  function remember<T>(list: T[], ...items: T[]) {
    if (!liveDemoAnalytics) return;
    list.push(...items);
    if (list.length > 1000) list.splice(0, list.length - 1000);
  }
  return {
    sessions: createDemoSessions(demoStore),
    async getUser(userId, isDemo = false) {
      if (!isDemo) {
        const snap = await database().collection('users').doc(userId).get();
        return snap.exists ? (snap.data() as UserProfile) : null;
      }
      return demoStore.users.get(userId) ?? null;
    },

    async upsertUser(profile) {
      if (!profile.isDemo) {
        await database().collection('users').doc(profile.userId).set(profile, { merge: true });
        return profile;
      }
      demoStore.users.set(profile.userId, profile);
      return profile;
    },

    async updateUser(userId, updates, isDemo = false) {
      const patch = {
        ...(updates.name !== undefined && { name: updates.name }),
        ...(updates.class !== undefined && { class: updates.class }),
        ...(updates.preferredLanguage !== undefined && {
          preferredLanguage: updates.preferredLanguage,
        }),
      };
      if (!isDemo) {
        if (Object.keys(patch).length)
          await database().collection('users').doc(userId).update(patch);
        return this.getUser(userId, false);
      }
      const existing = demoStore.users.get(userId);
      if (!existing) return null;
      const updated = { ...existing, ...patch };
      demoStore.users.set(userId, updated);
      return updated;
    },

    async getChapter(chapterId) {
      // The reviewed, versioned MVP text pins references for both auth modes.
      // An earlier Firestore seed used different section numbers.
      return demoStore.chapters.get(chapterId) ?? null;
    },

    async saveQuestion(question, isDemo = false) {
      if (!isDemo) {
        await database().collection('questions').doc(question.questionId).set(question);
        return question;
      }
      if (isDemo && !demoStore.users.has(question.userId)) throw new Error('Demo session ended');
      demoStore.questions.set(question.questionId, question);
      const { questionId, chapterId, language, createdAt, aiResponse } = question;
      remember(guestQuestions, {
        questionId,
        chapterId: demoStore.chapters.has(chapterId) ? chapterId : 'uploaded',
        language,
        createdAt,
        aiResponse: { importantConcepts: aiResponse.importantConcepts },
      });
      return question;
    },

    async getQuestionById(questionId, isDemo = false) {
      if (!isDemo) {
        const snap = await database().collection('questions').doc(questionId).get();
        return snap.exists ? (snap.data() as QuestionRecord) : null;
      }
      return demoStore.questions.get(questionId) ?? null;
    },

    async getUserQuestions(userId, limit = 10, isDemo = false) {
      if (!isDemo) {
        const snap = await database()
          .collection('questions')
          .where('userId', '==', userId)
          .orderBy('createdAt', 'desc')
          .limit(limit)
          .get();
        return snap.docs.map((d) => d.data() as QuestionRecord);
      }
      return [...demoStore.questions.values()]
        .filter((q) => q.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },

    async saveQuiz(quiz, isDemo = false) {
      if (!isDemo) {
        await database().collection('quizzes').doc(quiz.quizId).set(quiz);
        return quiz;
      }
      if (isDemo && !demoStore.users.has(quiz.userId)) throw new Error('Demo session ended');
      demoStore.quizzes.set(quiz.quizId, quiz);
      return quiz;
    },

    async getQuiz(quizId, isDemo = false) {
      if (!isDemo) {
        const snap = await database().collection('quizzes').doc(quizId).get();
        return snap.exists ? (snap.data() as QuizRecord) : null;
      }
      return demoStore.quizzes.get(quizId) ?? null;
    },

    async submitQuiz(quizId, userId, answers, isDemo) {
      if (!isDemo) {
        const ref = database().collection('quizzes').doc(quizId);
        return database().runTransaction(async (transaction) => {
          const snapshot = await transaction.get(ref);
          const quiz = snapshot.data() as QuizRecord | undefined;
          const result = evaluateQuiz(quiz, userId, answers);
          if (quiz && result.status === 200)
            transaction.update(ref, {
              score: result.score,
              missedConcepts: missedConcepts(quiz, answers),
            });
          return result;
        });
      }
      // No await between the read and write in this process-local store.
      const quiz = demoStore.quizzes.get(quizId);
      const result = evaluateQuiz(quiz, userId, answers);
      if (quiz && result.status === 200) {
        demoStore.quizzes.set(quizId, { ...quiz, score: result.score });
        remember(guestMistakes, ...missedConcepts(quiz, answers));
      }
      return result;
    },

    async getTeacherAnalytics(isDemo, classroomId) {
      if (isDemo) return buildAnalytics(guestQuestions, demoStore.chapters, guestMistakes);
      if (!db || !classroomId) throw new Error('Classroom assignment required');
      const [questions, quizzes] = await Promise.all([
        db
          .collection('questions')
          .where('classroomId', '==', classroomId)
          .select(
            'questionId',
            'chapterId',
            'createdAt',
            'language',
            'aiResponse.importantConcepts'
          )
          .get(),
        db
          .collection('quizzes')
          .where('classroomId', '==', classroomId)
          .select('missedConcepts')
          .get(),
      ]);
      return buildAnalytics(
        questions.docs.map((doc) => doc.data() as QuestionRecord),
        demoStore.chapters,
        quizzes.docs.flatMap((doc) => doc.get('missedConcepts') ?? [])
      );
    },
  };
}
