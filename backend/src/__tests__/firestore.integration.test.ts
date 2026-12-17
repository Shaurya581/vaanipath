import { Firestore } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createFirestoreService } from '../services/firestoreService.js';
import { createDemoStore } from '../services/demoStore.js';

const emulator = it.skipIf(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? ''));
emulator(
  'uses an atomic Firestore score and scoped, private analytics beyond 100 records',
  async () => {
    const db = new Firestore({ projectId: 'demo-vaanipath' });
    try {
      const store = createDemoStore();
      const service = createFirestoreService(db, store);
      const classroomId = randomUUID();
      const quizId = 'quiz_' + randomUUID();
      const userId = randomUUID();
      const quiz = {
        quizId,
        userId,
        classroomId,
        chapterId: 'class7-science-ch1',
        language: 'en' as const,
        score: null,
        createdAt: new Date().toISOString(),
        questions: [0, 1, 2].map((i) => ({
          id: String(i),
          question: 'Question ' + i,
          correctIndex: 0,
          options: ['Chlorophyll', 'a', 'b', 'c'] as [string, string, string, string],
          explanation: 'Chlorophyll',
        })),
      };
      await service.saveQuiz(quiz);
      const results = await Promise.all(
        [0, 1].map((i) => service.submitQuiz(quizId, userId, [i, i, 1], false))
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const winner = results.find((r) => r.status === 200)!;
      expect((await service.getQuiz(quizId))?.score).toBe(winner.score);
      const batch = db.batch();
      const sample = [...store.questions.values()][0];
      for (let i = 0; i < 102; i++) {
        const ref = db.collection('questions').doc();
        batch.set(ref, {
          ...sample,
          questionId: ref.id,
          classroomId: i === 101 ? 'another' : classroomId,
          questionText: 'private@example.test',
          aiResponse: {
            ...sample.aiResponse,
            importantConcepts: [i % 2 ? 'Chlorophyll' : 'குளோரோபில்', 'private@example.test'],
          },
        });
      }
      await batch.commit();
      const report = await service.getTeacherAnalytics(false, classroomId);
      expect.soft(report.totalQuestions).toBe(101);
      expect.soft(report.topDoubts[0]).toMatchObject({ topic: 'Chlorophyll', count: 101 });
      expect.soft(JSON.stringify(report)).not.toContain('private@example.test');
      expect(report.misunderstoodConcepts).toEqual([
        { concept: 'Chlorophyll', count: 3 - winner.score },
      ]);
    } finally {
      await db.terminate();
    }
  },
  30000
);
