import { act, cleanup, fireEvent, screen, render, waitFor } from '@testing-library/react';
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
const studySession = {
  sessionId: 'study-session-1',
  context: {},
  resources: [],
  createdAt: student.user.createdAt,
};
function mockStudySession() {
  vi.spyOn(apiClient, 'createStudySession').mockResolvedValue(studySession);
  vi.spyOn(apiClient, 'summarizeStudyResources').mockResolvedValue({ summary: 'The material explains photosynthesis.', subject: 'Biology', topic: 'Photosynthesis' });
  vi.spyOn(apiClient, 'removeStudyResource').mockResolvedValue({ ok: true });
  const resources: Array<{
    resourceId: string;
    displayName: string;
    mimeType: string;
    sizeBytes: number;
    pageCount: number | null;
    status: 'ready';
    createdAt: string;
  }> = [];
  vi.spyOn(apiClient, 'getStudySession').mockImplementation(async () => ({ ...studySession, resources }));
  let nextId = 0;
  const upload = vi.spyOn(apiClient, 'uploadStudyResource').mockImplementation(async (_token, _id, file, progress) => {
    progress(100);
    nextId += 1;
    const resource = {
      resourceId: `resource-${nextId}`,
      displayName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      pageCount: file.type === 'application/pdf' ? 2 : null,
      status: 'ready' as const,
      createdAt: student.user.createdAt,
    };
    resources.push(resource);
    return {
      resource,
    };
  });
  return { upload, resources };
}
async function addImage(file = new File(['image'], 'leaf.png', { type: 'image/png' })) {
  await userEvent.click(await screen.findByRole('button', { name: /Add files/ }));
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } });
  await screen.findByText(file.name);
}
function readTextButton() {
  return screen.getAllByText('Read text').find((element) => element.closest('button'))!.closest('button')!;
}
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
it('rejects unsupported or oversized uploads and previews removable images', async () => {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL() {
        return 'blob:preview';
      }
      static revokeObjectURL() {}
    }
  );
  mockStudySession();
  openPage('/solve');
  await screen.findByLabelText('Your Question (edit before submitting)');
  const input = document.querySelector('input[type=file]')!;
  for (const file of [
    new File(['bad'], 'bad.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
    new File([new Uint8Array(8388609)], 'big.png', { type: 'image/png' }),
  ]) {
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('8 MB');
  }
  fireEvent.change(input, { target: { files: [new File(['image'], 'leaf.png', { type: 'image/png' })] } });
  expect(await screen.findByRole('img')).toHaveAttribute('src', 'blob:preview');
  await userEvent.click(screen.getByRole('button', { name: 'Remove material: leaf.png' }));
  await waitFor(() => expect(screen.queryByRole('img')).toBeNull());
});
it('shows intermediate upload progress and the processing-to-ready transition', async () => {
  const { upload } = mockStudySession();
  let finish!: (value: Awaited<ReturnType<typeof apiClient.uploadStudyResource>>) => void;
  upload.mockImplementation(async (_token, _sessionId, _file, progress) => {
    progress(45);
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  openPage('/solve');
  await screen.findByLabelText('Your Question (edit before submitting)');
  await userEvent.click(screen.getByRole('button', { name: /Add files/ }));
  const file = new File(['image'], 'progress.png', { type: 'image/png' });
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } });
  const progress = await screen.findByRole('progressbar', { name: 'Upload progress' });
  expect(progress).toHaveAttribute('value', '45');
  expect(screen.getByText('Uploading')).toBeVisible();
  await act(async () =>
    finish({
      resource: {
        resourceId: 'resource-progress',
        displayName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        pageCount: null,
        status: 'ready',
        createdAt: student.user.createdAt,
      },
    })
  );
  expect(await screen.findByText('Ready to use')).toBeVisible();
  expect(await screen.findByText('The material explains photosynthesis.')).toBeVisible();
  expect(apiClient.summarizeStudyResources).toHaveBeenCalledWith(
    expect.any(Function), 'study-session-1', 'en', ['resource-progress']
  );
});
it('lets students switch the selected material before asking', async () => {
  mockStudySession();
  const solve = vi.spyOn(apiClient, 'solveStudyQuestion').mockResolvedValue(question);
  openPage('/solve');
  await screen.findByLabelText('Your Question (edit before submitting)');
  await addImage(new File(['one'], 'first.png', { type: 'image/png' }));
  await addImage(new File(['two'], 'second.png', { type: 'image/png' }));
  await waitFor(() => expect(screen.getAllByText('Ready to use')).toHaveLength(2));
  const selections = screen.getAllByRole('checkbox');
  await userEvent.click(selections[0]);
  await userEvent.type(screen.getByLabelText('Your Question (edit before submitting)'), 'What does this show?');
  await userEvent.click(screen.getByText('Ask about these materials'));
  await screen.findByText('A green pigment.');
  expect(solve).toHaveBeenCalledWith(
    expect.any(Function),
    'study-session-1',
    expect.objectContaining({ selectedResourceIds: ['resource-2'] })
  );
});
it('preserves typed text, lets students edit a transcript and submits only on confirmation', async () => {
  const stop = vi.fn();
  mockPreviewURL();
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
  mockStudySession();
  const solve = vi.spyOn(apiClient, 'solveStudyQuestion').mockResolvedValue(question);
  openPage('/solve');
  const box = await screen.findByLabelText('Your Question (edit before submitting)');
  await addImage();
  await userEvent.type(screen.getByLabelText('Class or level'), 'Grade 10');
  await userEvent.type(screen.getByLabelText('Subject'), 'Biology');
  await userEvent.type(screen.getByLabelText('Focus on a page, paragraph, diagram or equation (optional)'), 'labelled diagram');
  vi.mocked(apiClient.getDoubtHistory).mockRejectedValue(new Error('history unavailable'));
  await userEvent.type(box, 'Green');
  await userEvent.click(screen.getByText('Tap to Speak'));
  await userEvent.click(await screen.findByText('Stop Recording'));
  expect(apiClient.transcribeAudio).not.toHaveBeenCalled();
  expect(await screen.findByLabelText('Recording preview')).toHaveAttribute('src','blob:mic');
  await userEvent.click(screen.getByText('Transcribe recording'));
  await waitFor(() => expect(box).toHaveValue('Green leaves'));
  expect(stop).toHaveBeenCalled();
  expect(solve).not.toHaveBeenCalled();
  await userEvent.type(box, '?');
  await userEvent.click(screen.getByText('Ask about these materials'));
  await screen.findByText('A green pigment.');
  expect(solve).toHaveBeenCalledWith(
    expect.any(Function),
    'study-session-1',
    expect.objectContaining({
      questionText: 'Green leaves?',
      language: 'en',
      selectedResourceIds: ['resource-1'],
      context: { classLevel: 'Grade 10', subject: 'Biology' },
      focus: 'labelled diagram',
    })
  );
});

it('submits by keyboard and prevents duplicate asks while the answer is loading', async () => {
  mockStudySession();
  let finish!: (record: typeof question) => void;
  const solve = vi.spyOn(apiClient, 'solveStudyQuestion').mockImplementation(
    () => new Promise((resolve) => { finish = resolve; })
  );
  openPage('/solve');
  await screen.findByLabelText('Your Question (edit before submitting)');
  await addImage();
  const box = screen.getByLabelText('Your Question (edit before submitting)');
  await userEvent.type(box, 'What makes leaves green?');
  const ask = screen.getByRole('button', { name: 'Ask about these materials' });
  ask.focus();
  await userEvent.keyboard('{Enter}');
  await waitFor(() => expect(solve).toHaveBeenCalledOnce());
  expect(screen.getByText('Checking the selected material…')).toBeVisible();
  expect(ask).toBeDisabled();
  await userEvent.click(ask);
  expect(solve).toHaveBeenCalledOnce();
  finish(question);
  await screen.findByText('A green pigment.');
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
 vi.stubGlobal('MediaRecorder',class {});
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async () => {
        throw new Error('denied');
      },
    },
  });
  mockStudySession();
  openPage('/solve');
  await addImage();
  await userEvent.click(await screen.findByText('Tap to Speak'));
  expect(await screen.findByRole('alert')).toHaveTextContent('microphone');
  await userEvent.type(screen.getByLabelText('Your Question (edit before submitting)'), 'Leaves?');
  expect(screen.getByText('Ask about these materials').closest('button')).toBeEnabled();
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
  mockStudySession();
  vi.spyOn(apiClient, 'solveStudyQuestion').mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      })
  );
  openPage('/solve');
  await addImage();
  await userEvent.type(await screen.findByLabelText('Your Question (edit before submitting)'), 'Leaves?');
  await userEvent.click(screen.getByText('Ask about these materials'));
  await userEvent.click(document.querySelector('header a[href="/dashboard"]')!);
  await screen.findByText(question.questionText);
  await act(async () => resolve(question));
  expect(location.pathname).toBe('/dashboard');
});

async function uploadNote() {
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL() {
        return 'blob:preview';
      }
      static revokeObjectURL() {}
    }
  );
  mockStudySession();
  openPage('/solve');
  const box = await screen.findByLabelText('Your Question (edit before submitting)');
  await addImage(new File(['photo'], 'note.png', { type: 'image/png' }));
  await screen.findByRole('img');
  return box;
}
it('reviews OCR separately and adds corrected text as another session resource', async () => {
  const read = vi
    .spyOn(apiClient, 'readNotes')
    .mockResolvedValue({ provider: 'mac', text: 'food?' });
  const solve = vi.spyOn(apiClient, 'solveStudyQuestion').mockResolvedValue(question);
  const box = await uploadNote();
  await userEvent.type(box, 'Explain');
  expect(read).not.toHaveBeenCalled();
  await userEvent.click(screen.getAllByRole('button', { name: 'Read text' }).at(-1)!);
  const review = await screen.findByLabelText('Extracted text');
  expect(review).toHaveValue('food?');
  fireEvent.change(review, { target: { value: 'photosynthesis?' } });
  expect(box).toHaveValue('Explain');
  const notes = screen.getByLabelText('Type or paste notes');
  await userEvent.click(screen.getByText('Add to question'));
  expect(notes).toHaveValue('photosynthesis?');
  await userEvent.click(screen.getByText('Add notes to session'));
  expect(solve).not.toHaveBeenCalled();
  await userEvent.click(screen.getByText('Ask about these materials'));
  await waitFor(() =>
    expect(solve).toHaveBeenCalledWith(
      expect.any(Function),
      'study-session-1',
      expect.objectContaining({ questionText: 'Explain', selectedResourceIds: ['resource-1', 'resource-2'] })
    )
  );
});
it('handles no text, allows retry and never truncates long notes', async () => {
  vi.spyOn(apiClient, 'readNotes')
    .mockResolvedValueOnce({ provider: 'mac', text: '' })
    .mockResolvedValue({ provider: 'gemini', text: 'A'.repeat(1001) });
  await uploadNote();
  await userEvent.click(screen.getAllByRole('button', { name: 'Read text' }).at(-1)!);
  await screen.findByText(/No readable text/);
  await userEvent.click(readTextButton());
  const review = (await screen.findByLabelText('Extracted text')) as HTMLTextAreaElement;
  fireEvent.change(review, { target: { value: 'A'.repeat(1001) } });
  await userEvent.click(screen.getByText('Add to question'));
  await screen.findByText('Added to your question.');
  expect(screen.getByLabelText('Type or paste notes')).toHaveValue('A'.repeat(1001));
  await userEvent.click(screen.getByRole('button', { name: 'Remove material: note.png' }));
  expect(screen.queryByLabelText('Extracted text')).toBeNull();
});

it('shows an alternative raw reading without replacing student edits', async () => {
  vi.spyOn(apiClient, 'readNotes').mockResolvedValue({
    provider: 'mac',
    text: 'some notes',
    original: 'some noles',
  });
  await uploadNote();
  await userEvent.click(readTextButton());
  const review = await screen.findByLabelText('Extracted text');
  fireEvent.change(review, { target: { value: 'my notes' } });
  const compare = screen.getByText('Compare without spelling correction');
  await userEvent.click(compare);
  expect(compare.closest('details')).toHaveAttribute('open');
  expect(screen.getByText('some noles')).toBeInTheDocument();
  expect(review).toHaveValue('my notes');
});

it('retries failed transcription without reopening the microphone or losing typed text', async () => {
  const stop = vi.fn();
  mockPreviewURL();
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.stubGlobal(
    'MediaRecorder',
    class {
      state = 'inactive';
      mimeType = 'audio/mp4';
      onstop = () => {};
      ondataavailable = (_event: { data: Blob }) => {};
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable({ data: new Blob(['voice'], { type: this.mimeType }) });
        this.onstop();
      }
    }
  );
  const transcribe = vi
    .spyOn(apiClient, 'transcribeAudio')
    .mockRejectedValueOnce(new Error())
    .mockResolvedValue({ language: 'en', transcript: 'leaves' });
  mockStudySession();
  openPage('/solve');
  const box = await screen.findByLabelText('Your Question (edit before submitting)');
  await addImage();
  await userEvent.type(box, 'Green');
  await userEvent.click(screen.getByText('Tap to Speak'));
  await userEvent.click(await screen.findByText('Stop Recording'));
  expect(apiClient.transcribeAudio).not.toHaveBeenCalled();
  expect(await screen.findByLabelText('Recording preview')).toHaveAttribute('src','blob:mic');
  await userEvent.click(screen.getByText('Transcribe recording'));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(stop).toHaveBeenCalledOnce();
  expect(box).toHaveValue('Green');
  await userEvent.click(screen.getByText('Retry'));
  await waitFor(() => expect(box).toHaveValue('Green leaves'));
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(transcribe.mock.calls[1][1]).toBe(transcribe.mock.calls[0][1]);
  expect(screen.queryByRole('alert')).toBeNull();
});

function mockPreviewURL(){
 vi.stubGlobal('URL',class extends URL{
  static createObjectURL(){return 'blob:mic'}
  static revokeObjectURL=vi.fn()
 });
}
it('selects the requested microphone, ignores empty chunks and discards locally',async()=>{
 mockPreviewURL();
 const log=vi.spyOn(console,'debug').mockImplementation(()=>{});
 const stop=vi.fn();
 const track={label:'Private microphone',readyState:'live',muted:false,stop};
 const getUserMedia=vi.fn(async()=>({getTracks:()=>[track],getAudioTracks:()=>[track]}));
 Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia,enumerateDevices:async()=>[{kind:'audioinput',deviceId:'secret-id',label:track.label}]}});
 vi.stubGlobal('MediaRecorder',class{
  state='inactive';mimeType='audio/webm';
  onstop=()=>{};
  ondataavailable=(_e:{data:Blob})=>{};
  start(){this.state='recording'}
  stop(){this.state='inactive';for(const content of ['','abc','def'])this.ondataavailable({data:new Blob([content])});this.onstop()}
 });
 const send=vi.spyOn(apiClient,'transcribeAudio');
 openPage('/solve');
 await screen.findByRole('option',{name:'Private microphone'});
 await userEvent.selectOptions(screen.getByLabelText('Microphone'),'secret-id');
 await userEvent.click(screen.getByText('Tap to Speak'));
 await userEvent.click(await screen.findByText('Stop Recording'));
 expect(getUserMedia).toHaveBeenCalledWith({audio:{deviceId:{exact:'secret-id'}}});
 expect(stop).toHaveBeenCalledOnce();
 expect(await screen.findByLabelText('Recording preview')).toBeInTheDocument();
 expect(JSON.stringify(log.mock.calls)).toContain('"bytes":6');
 expect(JSON.stringify(log.mock.calls)).toContain('"chunks":2');
 expect(JSON.stringify(log.mock.calls)).not.toMatch(/Private microphone|secret-id|abc/);
 await userEvent.click(screen.getByText('Discard recording'));
 expect(send).not.toHaveBeenCalled();
 expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mic');
});

it.each([['NotFoundError',/input device/i],['NotReadableError',/another app/i],['NotAllowedError',/Chrome and macOS/i]])('diagnoses %s',async(name,message)=>{
 vi.stubGlobal('MediaRecorder',class {});
 Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{throw new DOMException('private device name',name)}}});
 openPage('/solve');
 await userEvent.click(await screen.findByText('Tap to Speak'));
 expect(await screen.findByRole('alert')).toHaveTextContent(message);
 expect(screen.getByRole('alert')).not.toHaveTextContent('private device');
});

it('labels sample mode and starts a session from the built-in sample notes', async () => {
  const { upload } = mockStudySession();
  openPage('/solve');
  vi.mocked(apiClient.health).mockResolvedValue({ ...health, ok: true, sampleAnswers: true });
  cleanup();
  render(<App />);
  expect(await screen.findByText(/^Demo mode: .* without AI\.$/)).toBeVisible();
  await userEvent.click(await screen.findByRole('button', { name: 'Use sample notes' }));
  expect(await screen.findByText('sample-notes.txt')).toBeVisible();
  const file = upload.mock.calls[0][2];
  expect(file.type).toBe('text/plain');
  expect(file.size).toBeGreaterThan(300);
  expect(await screen.findByText('The material explains photosynthesis.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Use sample notes' })).toBeDisabled();
  // Demo mode cannot transcribe speech, so say so before the student records anything.
  expect(screen.getByRole('button', { name: 'Tap to Speak' })).toBeDisabled();
  expect(screen.getByText(/Voice questions need Gemini/)).toBeVisible();
});
it('does not offer sample notes or the sample label when real answers are on', async () => {
  mockStudySession();
  openPage('/solve');
  await screen.findByRole('button', { name: /Add files/ });
  expect(screen.queryByRole('button', { name: 'Use sample notes' })).toBeNull();
  expect(screen.queryByText(/^Demo mode:/)).toBeNull();
});
