import { responses, type LanguageCode, type UserProfile, type UserRole } from '../types';
import { requestJson, uploadFormWithProgress, type TokenSource } from './request';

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
    const extension = audioBlob.type.includes('mp4')
      ? 'mp4'
      : audioBlob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
    form.append('audio', audioBlob, 'recording.' + extension);
    form.append('language', language);
    return requestJson(
      responses.transcript.refine((data) => data.language === language),
      '/api/speech/transcribe',
      {
        method: 'POST',
        token,
        body: form,
      }
    );
  },

  readNotes(token: TokenSource, file: File) {
    const form = new FormData();
    form.append('image', file, 'scan');
    return requestJson(responses.reading, '/api/doubts/read', {
      method: 'POST',
      token,
      body: form,
    });
  },

  createStudySession(
    token: TokenSource,
    context: { classLevel?: string; subject?: string; board?: string; chapter?: string }
  ) {
    return requestJson(responses.studySession, '/api/study-sessions', {
      method: 'POST',
      token,
      body: JSON.stringify({ context }),
    });
  },

  getStudySession(token: TokenSource, sessionId: string) {
    return requestJson(responses.studySession, `/api/study-sessions/${encodeURIComponent(sessionId)}`, { token });
  },

  summarizeStudyResources(token: TokenSource, sessionId: string, language: LanguageCode, selectedResourceIds: string[]) {
    return requestJson(responses.studySummary, `/api/study-sessions/${encodeURIComponent(sessionId)}/summary`, {
      method: 'POST',
      token,
      body: JSON.stringify({ language, selectedResourceIds }),
    });
  },

  uploadStudyResource(
    token: TokenSource,
    sessionId: string,
    file: File,
    onProgress: (percent: number) => void
  ) {
    const form = new FormData();
    form.append('resource', file, file.name);
    return uploadFormWithProgress(
      responses.studyResource,
      `/api/study-sessions/${encodeURIComponent(sessionId)}/resources`,
      token,
      form,
      onProgress
    );
  },

  removeStudyResource(token: TokenSource, sessionId: string, resourceId: string) {
    return requestJson(responses.logout,
      `/api/study-sessions/${encodeURIComponent(sessionId)}/resources/${encodeURIComponent(resourceId)}`,
      { method: 'DELETE', token }
    );
  },

  closeStudySession(token: TokenSource, sessionId: string) {
    return requestJson(responses.logout, `/api/study-sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      token,
    });
  },

  solveStudyQuestion(
    token: TokenSource,
    sessionId: string,
    params: {
      questionText: string;
      language: LanguageCode;
      selectedResourceIds: string[];
      focus?: string;
      context?: { classLevel?: string; subject?: string; board?: string; chapter?: string };
    }
  ) {
    return requestJson(responses.question, `/api/study-sessions/${encodeURIComponent(sessionId)}/questions`, {
      method: 'POST',
      token,
      body: JSON.stringify(params),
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
    params: { chapterId?: string; questionId?: string; language: LanguageCode }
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
