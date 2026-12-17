import type {
  LanguageCode,
  QuestionRecord,
  QuizEvaluationItem,
  QuizQuestionPublic,
  TeacherAnalytics,
  UserProfile,
  UserRole,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);

  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }
  if (!(rest.body instanceof FormData) && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      typeof data.error === 'string' && data.error
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new ApiError(res.status, msg);
  }

  return data as T;
}

export const apiClient = {
  demoLogin(role: UserRole, preferredLanguage: LanguageCode) {
    return requestJson<{ token: string; user: UserProfile }>('/api/auth/demo', {
      method: 'POST',
      body: JSON.stringify({ role, preferredLanguage }),
    });
  },

  getMe(token: string) {
    return requestJson<{ user: UserProfile }>('/api/auth/me', { token });
  },

  updateMe(
    token: string,
    updates: Partial<Pick<UserProfile, 'preferredLanguage' | 'name' | 'class'>>
  ) {
    return requestJson<{ user: UserProfile }>('/api/auth/me', {
      method: 'PATCH',
      token,
      body: JSON.stringify(updates),
    });
  },

  transcribeAudio(token: string, audioBlob: Blob, language: LanguageCode) {
    const form = new FormData();
    form.append('audio', audioBlob, 'recording.webm');
    form.append('language', language);
    return requestJson<{ transcript: string; language: LanguageCode }>(
      '/api/speech/transcribe',
      {
        method: 'POST',
        token,
        body: form,
      }
    );
  },

  solveDoubt(
    token: string,
    params: {
      questionText: string;
      language: LanguageCode;
      chapterId: string;
      image?: File | null;
    }
  ) {
    const form = new FormData();
    form.append('questionText', params.questionText);
    form.append('language', params.language);
    form.append('chapterId', params.chapterId);
    if (params.image) {
      form.append('image', params.image);
    }
    return requestJson<QuestionRecord>('/api/doubts/solve', {
      method: 'POST',
      token,
      body: form,
    });
  },

  getDoubtHistory(token: string, limit = 10) {
    return requestJson<{ questions: QuestionRecord[] }>(
      `/api/doubts/history?limit=${limit}`,
      { token }
    );
  },

  synthesizeSpeech(token: string, text: string, language: LanguageCode) {
    return requestJson<{
      audioBase64: string | null;
      mimeType: string | null;
      fallbackRecommended: boolean;
      reason?: string;
    }>('/api/tts', {
      method: 'POST',
      token,
      body: JSON.stringify({ text, language }),
    });
  },

  generateQuiz(
    token: string,
    params: { chapterId: string; questionId?: string; language: LanguageCode }
  ) {
    return requestJson<{
      quizId: string;
      chapterId: string;
      language: LanguageCode;
      questions: QuizQuestionPublic[];
    }>('/api/quizzes/generate', {
      method: 'POST',
      token,
      body: JSON.stringify(params),
    });
  },

  submitQuiz(token: string, quizId: string, answers: number[]) {
    return requestJson<{
      quizId: string;
      score: number;
      total: number;
      results: QuizEvaluationItem[];
    }>(`/api/quizzes/${quizId}/submit`, {
      method: 'POST',
      token,
      body: JSON.stringify({ answers }),
    });
  },

  getTeacherAnalytics(token: string) {
    return requestJson<TeacherAnalytics>('/api/teacher/analytics', { token });
  },
};
