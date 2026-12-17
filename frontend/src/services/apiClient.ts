import { responses, type LanguageCode, type UserProfile, type UserRole } from '../types';
import { requestJson, type TokenSource } from './request';

export { ApiError } from './request';

export const apiClient = {
  health() {
    return requestJson(responses.health, '/api/health');
  },

  logout(token: TokenSource) {
    return requestJson(responses.logout, '/api/auth/logout', { method: 'POST', token });
  },

  demoLogin(role: UserRole, preferredLanguage: LanguageCode) {
    return requestJson(
      responses.demo.refine((data) => data.user.role === role),
      '/api/auth/demo',
      {
        method: 'POST',
        body: JSON.stringify({ role, preferredLanguage }),
      }
    );
  },

  getMe(token: TokenSource) {
    return requestJson(responses.profile, '/api/auth/me', { token });
  },

  updateMe(
    token: TokenSource,
    updates: Partial<Pick<UserProfile, 'preferredLanguage' | 'name' | 'class'>>
  ) {
    return requestJson(responses.profile, '/api/auth/me', {
      method: 'PATCH',
      token,
      body: JSON.stringify(updates),
    });
  },

  transcribeAudio(token: TokenSource, audioBlob: Blob, language: LanguageCode) {
    const form = new FormData();
    form.append('audio', audioBlob, 'recording.webm');
    form.append('language', language);
    return requestJson(responses.transcript, '/api/speech/transcribe', {
      method: 'POST',
      token,
      body: form,
    });
  },

  solveDoubt(
    token: TokenSource,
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
    return requestJson(responses.question, '/api/doubts/solve', {
      method: 'POST',
      token,
      body: form,
    });
  },

  getDoubtHistory(token: TokenSource, limit = 10) {
    return requestJson(responses.history, `/api/doubts/history?limit=${limit}`, { token });
  },

  synthesizeSpeech(token: TokenSource, text: string, language: LanguageCode) {
    return requestJson(responses.speech, '/api/tts', {
      method: 'POST',
      token,
      body: JSON.stringify({ text, language }),
    });
  },

  generateQuiz(
    token: TokenSource,
    params: { chapterId: string; questionId?: string; language: LanguageCode }
  ) {
    return requestJson(responses.quiz, '/api/quizzes/generate', {
      method: 'POST',
      token,
      body: JSON.stringify(params),
    });
  },

  submitQuiz(token: TokenSource, quizId: string, answers: number[]) {
    return requestJson(responses.result, `/api/quizzes/${encodeURIComponent(quizId)}/submit`, {
      method: 'POST',
      token,
      body: JSON.stringify({ answers }),
    });
  },

  getTeacherAnalytics(token: TokenSource) {
    return requestJson(responses.analytics, '/api/teacher/analytics', { token });
  },
};
