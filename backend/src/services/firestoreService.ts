import type { Firestore } from 'firebase-admin/firestore';
import type {
  AnonymisedQuestion,
  ChapterRecord,
  ChapterStat,
  ConceptStat,
  DoubtCluster,
  QuestionRecord,
  QuizRecord,
  TeacherAnalytics,
  UserProfile,
} from '../types/api.js';
import type { DemoStore } from './demoStore.js';

export interface FirestoreService {
  getUser(userId: string, isDemo?: boolean): Promise<UserProfile | null>;
  upsertUser(profile: UserProfile): Promise<UserProfile>;
  updateUser(
    userId: string,
    updates: Partial<Pick<UserProfile, 'preferredLanguage' | 'name' | 'class'>>,
    isDemo?: boolean
  ): Promise<UserProfile | null>;
  getChapter(chapterId: string): Promise<ChapterRecord | null>;
  saveQuestion(question: QuestionRecord, isDemo?: boolean): Promise<QuestionRecord>;
  getQuestionById(questionId: string, isDemo?: boolean): Promise<QuestionRecord | null>;
  getUserQuestions(
    userId: string,
    limit?: number,
    isDemo?: boolean
  ): Promise<QuestionRecord[]>;
  saveQuiz(quiz: QuizRecord, isDemo?: boolean): Promise<QuizRecord>;
  getQuiz(quizId: string, isDemo?: boolean): Promise<QuizRecord | null>;
  updateQuizScore(quizId: string, score: number, isDemo?: boolean): Promise<void>;
  getTeacherAnalytics(isDemo?: boolean): Promise<TeacherAnalytics>;
}

function buildAnalytics(
  questions: QuestionRecord[],
  chapters: Map<string, ChapterRecord>
): TeacherAnalytics {
  const sorted = [...questions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const conceptCounts = new Map<string, number>();
  const chapterCounts = new Map<string, number>();
  const topicClusters = new Map<string, DoubtCluster>();

  for (const q of sorted) {
    chapterCounts.set(q.chapterId, (chapterCounts.get(q.chapterId) ?? 0) + 1);

    for (const concept of q.aiResponse.importantConcepts) {
      conceptCounts.set(concept, (conceptCounts.get(concept) ?? 0) + 1);
    }

    const primaryTopic = q.aiResponse.importantConcepts[0] ?? 'General Doubt';
    const existing = topicClusters.get(primaryTopic);
    if (existing) {
      existing.count += 1;
    } else {
      topicClusters.set(primaryTopic, {
        topic: primaryTopic,
        count: 1,
        sampleQuestion: q.questionText,
      });
    }
  }

  const topDoubts = [...topicClusters.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const chapterDistribution: ChapterStat[] = [...chapterCounts.entries()].map(
    ([chapterId, count]) => ({
      chapterId,
      chapterName: chapters.get(chapterId)?.chapterName ?? chapterId,
      count,
    })
  );

  const misunderstoodConcepts: ConceptStat[] = [...conceptCounts.entries()]
    .map(([concept, count]) => ({ concept, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const recentQuestions: AnonymisedQuestion[] = sorted.slice(0, 10).map((q) => ({
    questionId: q.questionId,
    chapterId: q.chapterId,
    questionText: q.questionText,
    language: q.language,
    createdAt: q.createdAt,
  }));

  return {
    totalQuestions: sorted.length,
    topDoubts,
    chapterDistribution,
    misunderstoodConcepts,
    recentQuestions,
  };
}

export function createFirestoreService(
  db: Firestore | null,
  demoStore: DemoStore
): FirestoreService {
  return {
    async getUser(userId, isDemo = false) {
      if (!isDemo && db) {
        const snap = await db.collection('users').doc(userId).get();
        return snap.exists ? (snap.data() as UserProfile) : null;
      }
      return demoStore.users.get(userId) ?? null;
    },

    async upsertUser(profile) {
      if (!profile.isDemo && db) {
        await db.collection('users').doc(profile.userId).set(profile, { merge: true });
        return profile;
      }
      demoStore.users.set(profile.userId, profile);
      return profile;
    },

    async updateUser(userId, updates, isDemo = false) {
      const existing = await this.getUser(userId, isDemo);
      if (!existing) return null;
      const updated: UserProfile = {
        ...existing,
        ...updates,
        // Never allow role or userId mutation here
        role: existing.role,
        userId: existing.userId,
      };
      return this.upsertUser(updated);
    },

    async getChapter(chapterId) {
      if (db) {
        const snap = await db.collection('chapters').doc(chapterId).get();
        if (snap.exists) return snap.data() as ChapterRecord;
      }
      return demoStore.chapters.get(chapterId) ?? null;
    },

    async saveQuestion(question, isDemo = false) {
      if (!isDemo && db) {
        await db.collection('questions').doc(question.questionId).set(question);
        return question;
      }
      demoStore.questions.set(question.questionId, question);
      return question;
    },

    async getQuestionById(questionId, isDemo = false) {
      if (!isDemo && db) {
        const snap = await db.collection('questions').doc(questionId).get();
        return snap.exists ? (snap.data() as QuestionRecord) : null;
      }
      return demoStore.questions.get(questionId) ?? null;
    },

    async getUserQuestions(userId, limit = 10, isDemo = false) {
      if (!isDemo && db) {
        const snap = await db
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
      if (!isDemo && db) {
        await db.collection('quizzes').doc(quiz.quizId).set(quiz);
        return quiz;
      }
      demoStore.quizzes.set(quiz.quizId, quiz);
      return quiz;
    },

    async getQuiz(quizId, isDemo = false) {
      if (!isDemo && db) {
        const snap = await db.collection('quizzes').doc(quizId).get();
        return snap.exists ? (snap.data() as QuizRecord) : null;
      }
      return demoStore.quizzes.get(quizId) ?? null;
    },

    async updateQuizScore(quizId, score, isDemo = false) {
      if (!isDemo && db) {
        await db.collection('quizzes').doc(quizId).update({ score });
        return;
      }
      const existing = demoStore.quizzes.get(quizId);
      if (existing) {
        demoStore.quizzes.set(quizId, { ...existing, score });
      }
    },

    async getTeacherAnalytics(isDemo = false) {
      if (!isDemo && db) {
        const snap = await db
          .collection('questions')
          .orderBy('createdAt', 'desc')
          .limit(100)
          .get();
        const realQuestions = snap.docs.map((doc) => doc.data() as QuestionRecord);
        return buildAnalytics(realQuestions, demoStore.chapters);
      }
      return buildAnalytics([...demoStore.questions.values()], demoStore.chapters);
    },
  };
}
