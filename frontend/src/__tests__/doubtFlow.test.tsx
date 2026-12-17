import { act, fireEvent, screen, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../App';
import { demo, health } from '../test/authFixtures';
import { apiClient } from '../services/apiClient';

const student = demo('student');
const question = {
  questionId: 'q_1',
  userId: student.user.userId,
  chapterId: 'class7-science-ch1',
  language: 'en' as const,
  createdAt: student.user.createdAt,
  questionText: 'What makes leaves green?',
  textbookReference: 'Section 1.2',
  aiResponse: {
    directAnswer: 'A green pigment.',
    stepByStepExplanation: ['Leaves absorb light.'],
    importantConcepts: ['Chlorophyll'],
    textbookReference: 'Section 1.2',
    isAvailableInText: true,
  },
};
function openPage(path: string) {
  sessionStorage.setItem('vaanipath_session', JSON.stringify(student));
  vi.spyOn(apiClient, 'health').mockResolvedValue({ ...health, ok: true });
  vi.spyOn(apiClient, 'getMe').mockResolvedValue(student);
  vi.spyOn(apiClient, 'getDoubtHistory').mockResolvedValue({ questions: [question] });
  window.history.replaceState(null, '', path);
  render(<App />);
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});
it('rejects invalid or oversized uploads and previews removable images', async () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL() {
        return 'blob:preview';
      }
      static revokeObjectURL() {}
    }
  );
  openPage('/solve');
  await screen.findByRole('textbox');
  const input = document.querySelector('input[type=file]')!;
  for (const file of [
    new File(['bad'], 'bad.pdf', { type: 'application/pdf' }),
    new File([new Uint8Array(8388609)], 'big.png', { type: 'image/png' }),
  ]) {
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('8 MB');
  }
  fireEvent.change(input, {
    target: { files: [new File(['image'], 'leaf.png', { type: 'image/png' })] },
  });
  expect(await screen.findByRole('img')).toHaveAttribute('src', 'blob:preview');
  await userEvent.click(screen.getByText('Remove Photo'));
  expect(screen.queryByRole('img')).toBeNull();
});
it('preserves typed text, lets students edit a transcript and submits only on confirmation', async () => {
  const stop = vi.fn();
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) },
  });
  vi.stubGlobal(
    'MediaRecorder',
    class {
      mimeType = 'audio/webm';
      state = 'inactive';
      onstop = () => {};
      ondataavailable = (_e: { data: Blob }) => {};
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable({ data: new Blob(['voice']) });
        this.onstop();
      }
    }
  );
  vi.spyOn(apiClient, 'transcribeAudio').mockResolvedValue({
    transcript: 'leaves',
    language: 'en',
  });
  const solve = vi.spyOn(apiClient, 'solveDoubt').mockResolvedValue(question);
  openPage('/solve');
  const box = await screen.findByRole('textbox');
  vi.mocked(apiClient.getDoubtHistory).mockRejectedValue(new Error('history unavailable'));
  await userEvent.type(box, 'Green');
  await userEvent.click(screen.getByText('Tap to Speak'));
  await userEvent.click(await screen.findByText('Stop Recording'));
  await waitFor(() => expect(box).toHaveValue('Green leaves'));
  expect(stop).toHaveBeenCalled();
  expect(solve).not.toHaveBeenCalled();
  await userEvent.type(box, '?');
  await userEvent.click(screen.getByText('Get Textbook Answer'));
  await screen.findByText('A green pigment.');
  expect(solve).toHaveBeenCalledWith(
    expect.any(Function),
    expect.objectContaining({ questionText: 'Green leaves?', language: 'en' })
  );
});
it('opens history and speaks the explanation on device when Gemini recommends fallback', async () => {
  const speak = vi.fn();
  vi.stubGlobal('speechSynthesis', {
    speak,
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    getVoices: () => [],
  });
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      constructor(public text: string) {}
    }
  );
  vi.spyOn(apiClient, 'synthesizeSpeech').mockResolvedValue({
    fallbackRecommended: true,
    mimeType: null,
    audioBase64: null,
  });
  openPage('/dashboard');
  await userEvent.click(await screen.findByText(question.questionText));
  for (const text of ['A green pigment.', 'Leaves absorb light.', 'Chlorophyll', 'Section 1.2'])
    expect(await screen.findByText(text)).toBeInTheDocument();
  await userEvent.click(screen.getByText('Play'));
  await waitFor(() =>
    expect(speak).toHaveBeenCalledWith(
      expect.objectContaining({
        lang: 'en-IN',
        text: expect.stringContaining('Leaves absorb light.'),
      })
    )
  );
  expect(screen.getByText(/built-in voice/)).toBeInTheDocument();
  await userEvent.click(screen.getByText('Pause'));
  Object.assign(speechSynthesis, { paused: true });
  await userEvent.click(screen.getByText('Replay'));
  expect(speechSynthesis.resume).toHaveBeenCalled();
});

it('allows typed input after microphone permission is declined', async () => {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async () => {
        throw new Error('denied');
      },
    },
  });
  openPage('/solve');
  await userEvent.click(await screen.findByText('Tap to Speak'));
  expect(await screen.findByRole('alert')).toHaveTextContent('microphone');
  await userEvent.type(screen.getByRole('textbox'), 'Leaves?');
  expect(screen.getByText('Get Textbook Answer').closest('button')).toBeEnabled();
});
it('plays, pauses, resumes and replays cached provider audio', async () => {
  const play = vi.fn().mockResolvedValue(undefined),
    pause = vi.fn();
  vi.stubGlobal(
    'Audio',
    class {
      play = play;
      pause = pause;
    }
  );
  const tts = vi
    .spyOn(apiClient, 'synthesizeSpeech')
    .mockResolvedValue({ fallbackRecommended: false, audioBase64: 'YWJj', mimeType: 'audio/wav' });
  openPage('/answer/q_1');
  await userEvent.click(await screen.findByText('Play'));
  await userEvent.click(await screen.findByText('Pause'));
  expect(pause).toHaveBeenCalled();
  await userEvent.click(screen.getByText('Play'));
  await userEvent.click(screen.getByText('Replay'));
  expect(play).toHaveBeenCalledTimes(3);
  expect(tts).toHaveBeenCalledTimes(1);
});
it('keeps another user’s history out of the answer page', async () => {
  openPage('/answer/other');
  vi.mocked(apiClient.getDoubtHistory).mockResolvedValue({
    questions: [{ ...question, questionId: 'other', userId: 'another' }],
  });
  expect(await screen.findByText('We could not find this item.')).toBeVisible();
  expect(screen.queryByText('A green pigment.')).toBeNull();
});
it('does not navigate away from the dashboard when a previous solve finishes late', async () => {
  let resolve!: (q: typeof question) => void;
  vi.spyOn(apiClient, 'solveDoubt').mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      })
  );
  openPage('/solve');
  await userEvent.type(await screen.findByRole('textbox'), 'Leaves?');
  await userEvent.click(screen.getByText('Get Textbook Answer'));
  await userEvent.click(document.querySelector('header a[href="/dashboard"]')!);
  await screen.findByText(question.questionText);
  await act(async () => resolve(question));
  expect(location.pathname).toBe('/dashboard');
});
