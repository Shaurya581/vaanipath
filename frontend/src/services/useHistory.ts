import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiClient, ApiError } from './apiClient';
import type { QuestionRecord } from '../types';

export function failureKey(error: unknown) {
  return error instanceof ApiError ? 'errors.' + error.code : 'common.errorGeneric';
}
// Retain only the last solve in memory, scoped to the authenticated token supplier.
export const latestAnswer = new WeakMap<() => Promise<string>, QuestionRecord>();
export function useHistory(limit = 10, questionId?: string) {
  const { token, user } = useAuth();
  const latest = token && latestAnswer.get(token);
  const cached =
    latest && latest.userId === user?.userId && latest.questionId === questionId ? latest : null;
  const [questions, setQuestions] = useState<QuestionRecord[]>();
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (cached || !token || !user) return;
    let current = true;
    setError('');
    apiClient
      .getDoubtHistory(token, limit)
      .then(({ questions }) => {
        if (current) setQuestions(questions.filter((q) => q.userId === user.userId));
      })
      .catch((err) => {
        if (current) setError(failureKey(err));
      });
    return () => {
      current = false;
    };
  }, [token, user?.userId, attempt, limit, cached]);
  return { questions: cached ? [cached] : questions, error, retry: () => retry((v) => v + 1) };
}
