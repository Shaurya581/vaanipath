import type { QuizRecord, QuizEvaluationItem } from '../types/api.js';

export type Submission =
  | { status: 403 | 404 | 409; error: string }
  | { status: 200; score: number; results: QuizEvaluationItem[] };

// Pure: a Firestore transaction can retry the entire callback.
export function evaluateQuiz(
  quiz: QuizRecord | undefined,
  userId: string,
  answers: number[]
): Submission {
  if (!quiz) return { status: 404, error: 'Quiz not found' };
  if (quiz.userId !== userId) return { status: 403, error: 'Quiz belongs to a different student' };
  if (quiz.score !== null) return { status: 409, error: 'Quiz has already been submitted' };
  const results = quiz.questions.map(({ id, correctIndex, explanation }, index) => ({
    id,
    correctIndex,
    explanation,
    selectedIndex: answers[index],
    isCorrect: answers[index] === correctIndex,
  }));
  return { status: 200, score: results.filter((item) => item.isCorrect).length, results };
}
