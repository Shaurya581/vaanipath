import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, it, expect, vi } from 'vitest';
import { App } from '../App';
import { demo, health } from '../test/authFixtures';
import { apiClient, ApiError } from '../services/apiClient';
import { LANGUAGES, translate } from '../i18n';
import type { LanguageCode, TeacherAnalytics } from '../types';

const chapterId = 'class7-science-ch1';
const questions = [0, 1, 2].map((i) => ({
  id: 'q_' + i,
  question: 'Prompt ' + i,
  options: ['Leaf', 'Root', 'Stem', 'Flower'] as [string, string, string, string],
}));
const groundedQuestion = {
  questionId: 'grounded-q',
  userId: demo('student').user.userId,
  chapterId,
  language: 'en' as const,
  createdAt: new Date().toISOString(),
  questionText: 'What does the uploaded material explain?',
  textbookReference: 'notes.txt · Line 1',
  aiResponse: {
    directAnswer: 'The material explains the study topic.',
    stepByStepExplanation: ['The cited line states this.'],
    importantConcepts: ['Study topic'],
    textbookReference: 'notes.txt · Line 1',
    isAvailableInText: true,
  },
};
const report: TeacherAnalytics = {
  totalQuestions: 27,
  chapterDistribution: [{ chapterId, chapterName: 'Science', count: 27 }],
  topDoubts: [{ topic: 'Photosynthesis', sampleQuestion: 'private@example.com', count: 8 }],
  misunderstoodConcepts: [{ concept: 'Chlorophyll', count: 3 }],
  recentQuestions: ['Stomata', 'private@example.com'].map((questionText, i) => ({
    questionText,
    questionId: 'id' + i,
    language: 'en',
    chapterId,
    createdAt: new Date().toISOString(),
  })),
};
function start(role: 'teacher' | 'student', path: string, language: LanguageCode = 'en') {
  const session = demo(role);
  session.user.preferredLanguage = language;
  localStorage.setItem('vaanipath_language', language);
  sessionStorage.setItem('vaanipath_session', JSON.stringify(session));
  vi.spyOn(apiClient, 'health').mockResolvedValue({ ...health, ok: true });
  vi.spyOn(apiClient, 'getMe').mockResolvedValue(session);
  vi.spyOn(apiClient, 'getDoubtHistory').mockResolvedValue({ questions: [groundedQuestion] });
  vi.spyOn(apiClient, 'generateQuiz').mockResolvedValue({
    quizId: 'quiz_a',
    chapterId,
    language,
    questions,
  });
  vi.spyOn(apiClient, 'submitQuiz').mockResolvedValue({
    quizId: 'quiz_a',
    score: 2,
    total: 3,
    results: questions.map(({ id }, i) => ({
      id,
      selectedIndex: 0,
      correctIndex: i === 2 ? 1 : 0,
      isCorrect: i !== 2,
      explanation: 'Reason ' + i,
    })),
  });
  window.history.replaceState(null, '', path);
  return render(<App />);
}
afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});
for (const { code } of LANGUAGES) {
  const t = (key: string) => translate(code, key);
  it('submits exactly once and shows server results in ' + code, async () => {
    start('student', '/dashboard', code);
    await userEvent.click(await screen.findByText(t('dashboard.takeQuiz')));
    const options = await screen.findAllByRole('radio');
    expect(options).toHaveLength(12);
    expect(apiClient.generateQuiz).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ language: code, questionId: groundedQuestion.questionId })
    );
    expect(screen.queryByText('Reason 0')).toBeNull();
    const submit = screen.getByRole('button', { name: t('quiz.submitBtn') });
    expect(submit).toBeDisabled();
    for (const i of [0, 4, 8]) await userEvent.click(options[i]);
    fireEvent.click(submit);
    fireEvent.click(submit);
    await screen.findByText(t('quiz.scoreTitle'));
    expect(apiClient.submitQuiz).toHaveBeenCalledTimes(1);
    expect(apiClient.submitQuiz).toHaveBeenCalledWith(expect.any(Function), 'quiz_a', [0, 0, 0]);
    expect(screen.getByText('2 / 3')).toBeVisible();
    for (let i = 0; i < 3; i++) expect(screen.getByText('Reason ' + i)).toBeVisible();
    expect(screen.getByText(t('quiz.incorrect'))).toBeVisible();
    // The score page must lead somewhere useful, never to a button that cannot be pressed.
    expect(screen.getByRole('link', { name: t('answer.askAnother') })).toHaveAttribute('href', '/solve');
    expect(screen.queryByText(t('quiz.askFirst'))).toBeNull();
    expect(JSON.stringify([sessionStorage, localStorage, history.state])).not.toMatch(
      /correctIndex|Reason 0/
    );
  });
  it('renders private teacher summaries in ' + code, async () => {
    vi.spyOn(apiClient, 'getTeacherAnalytics').mockResolvedValue(report);
    start('teacher', '/teacher', code);
    await screen.findByText(t('teacher.totalQuestions'));
    for (const key of ['topDoubts', 'chapterDist', 'misunderstood', 'recentQuestions'])
      expect(screen.getByText(t('teacher.' + key))).toBeVisible();
    expect(screen.getByText(t('teacher.sampleChapter'))).toBeVisible();
    for (const key of ['Photosynthesis', 'Chlorophyll', 'Stomata'])
      expect(screen.getByText(t('topics.' + key))).toBeVisible();
    expect(screen.getAllByText('27').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('private@example.com');
  });
}
it('redirects students without fetching analytics', async () => {
  const read = vi.spyOn(apiClient, 'getTeacherAnalytics');
  start('student', '/teacher');
  await screen.findByText('Ask a New Doubt');
  expect(read).not.toHaveBeenCalled();
});
it('redirects teachers away from student quizzes', async () => {
  vi.spyOn(apiClient, 'getTeacherAnalytics').mockResolvedValue(report);
  start('teacher', '/quiz/quiz_a');
  await screen.findByText('Teacher Analytics Dashboard');
  expect(location.pathname).toBe('/teacher');
  expect(apiClient.generateQuiz).not.toHaveBeenCalled();
});
it('recovers safely from a missing attempt', async () => {
  start('student', '/quiz/quiz_missing');
  expect(await screen.findByText(translate('en', 'quiz.askFirst'))).toBeVisible();
  expect(screen.getByText(translate('en', 'quiz.askFirst')).closest('button')).toBeDisabled();
  expect(apiClient.generateQuiz).not.toHaveBeenCalled();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(apiClient.submitQuiz).not.toHaveBeenCalled();
});
it('shows loading, error, retry and empty analytics', async () => {
  let fail!: (e: unknown) => void;
  vi.spyOn(apiClient, 'getTeacherAnalytics')
    .mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        })
    )
    .mockResolvedValue({
      totalQuestions: 0,
      chapterDistribution: [],
      topDoubts: [],
      recentQuestions: [],
      misunderstoodConcepts: [],
    });
  start('teacher', '/teacher');
  await screen.findByText('Loading analytics...');
  fail(new ApiError(503, 'UNAVAILABLE'));
  await userEvent.click(await screen.findByText('Retry'));
  expect(await screen.findByText('No student doubts recorded yet.')).toBeVisible();
});
it('locks an already graded attempt after conflict', async () => {
  start('student', '/dashboard');
  vi.mocked(apiClient.submitQuiz).mockRejectedValue(new ApiError(409, 'CONFLICT'));
  await userEvent.click(await screen.findByText('Take Quick Quiz'));
  const options = await screen.findAllByRole('radio');
  for (const i of [0, 4, 8]) fireEvent.click(options[i]);
  await userEvent.click(screen.getByText('Submit Answers'));
  await screen.findByRole('alert');
  expect(screen.queryByText('Submit Answers')).toBeNull();
  expect(screen.queryByText('Reason 0')).toBeNull();
});

it('preserves selections on network failure and retries only on request', async () => {
  start('student', '/dashboard');
  vi.mocked(apiClient.submitQuiz).mockRejectedValueOnce(new ApiError(0, 'NETWORK'));
  await userEvent.click(await screen.findByText('Take Quick Quiz'));
  const options = await screen.findAllByRole('radio');
  for (const i of [0, 4, 8]) fireEvent.click(options[i]);
  await userEvent.click(screen.getByText('Submit Answers'));
  await screen.findByRole('alert');
  expect(apiClient.submitQuiz).toHaveBeenCalledTimes(1);
  expect(options[4]).toBeChecked();
  await userEvent.click(screen.getByText('Submit Answers'));
  expect(await screen.findByText('2 / 3')).toBeVisible();
});

it('never displays or resubmits a mismatched grading response', async () => {
  start('student', '/dashboard');
  vi.mocked(apiClient.submitQuiz).mockResolvedValueOnce({
    quizId: 'quiz_OTHER',
    total: 3,
    score: 3,
    results: questions.map(({ id }) => ({
      id,
      explanation: 'Private solution',
      correctIndex: 0,
      selectedIndex: 0,
      isCorrect: true,
    })),
  });
  await userEvent.click(await screen.findByText('Take Quick Quiz'));
  const options = await screen.findAllByRole('radio');
  for (const i of [0, 4, 8]) fireEvent.click(options[i]);
  await userEvent.click(screen.getByText('Submit Answers'));
  await screen.findByRole('alert');
  expect(screen.queryByText('Private solution')).toBeNull();
  expect(screen.queryByText('Submit Answers')).toBeNull();
});
it('hides classroom metrics if teacher authorization is revoked', async () => {
  vi.spyOn(apiClient, 'getTeacherAnalytics').mockRejectedValue(new ApiError(403, 'FORBIDDEN'));
  start('teacher', '/teacher');
  expect(await screen.findByRole('alert')).toHaveTextContent(translate('en', 'errors.FORBIDDEN'));
  expect(screen.queryByText('Total Doubts Asked')).toBeNull();
});
