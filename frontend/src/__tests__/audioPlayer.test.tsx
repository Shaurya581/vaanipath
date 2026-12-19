import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { LanguageCode } from '../types';
import { AudioPlayer } from '../components/common/AudioPlayer';

const mocks = vi.hoisted(() => ({ synthesizeSpeech: vi.fn() }));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ token: async () => 'session-token' }),
}));
vi.mock('../context/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));
vi.mock('../services/apiClient', () => ({ apiClient: { synthesizeSpeech: mocks.synthesizeSpeech } }));

class AudioMock {
  static instances: AudioMock[] = [];
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = vi.fn(async () => undefined);
  pause = vi.fn();
  constructor(readonly src: string) {
    AudioMock.instances.push(this);
  }
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  AudioMock.instances = [];
});

it('requests long text in the selected language, plays to its ended event, and drops stale language audio', async () => {
  const answers = {
    en: 'Here is the complete answer, including its final detail. '.repeat(120),
    hi: 'यह पूरा उत्तर अपने अंतिम विवरण तक चलता है। '.repeat(120),
    hinglish: 'Yeh poora answer apne final detail tak chalta hai. '.repeat(120),
    ta: 'இறுதி விவரம் வரை இந்த முழுமையான பதில் தொடர்கிறது. '.repeat(120),
  } as const;
  mocks.synthesizeSpeech.mockResolvedValue({
    audioBase64: 'UklGRg==',
    mimeType: 'audio/wav',
    fallbackRecommended: false,
  });
  vi.stubGlobal('Audio', AudioMock);
  const languages: LanguageCode[] = ['en', 'hi', 'hinglish', 'ta'];
  const rendered = render(<AudioPlayer text={answers.en} language="en" />);

  for (const [index, language] of languages.entries()) {
    if (index > 0) rendered.rerender(<AudioPlayer text={answers[language]} language={language} />);
    fireEvent.click(screen.getByRole('button', { name: 'answer.play' }));
    await waitFor(() =>
      expect(mocks.synthesizeSpeech).toHaveBeenCalledWith(
        expect.anything(),
        answers[language],
        language,
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'answer.pause' })).toBeInTheDocument(),
    );
    const audio = AudioMock.instances[index];
    expect(audio.src).toContain('data:audio/wav;base64,');
    act(() => audio.onended?.());
    expect(screen.getByRole('button', { name: 'answer.play' })).toBeInTheDocument();
  }
  expect(mocks.synthesizeSpeech).toHaveBeenCalledTimes(languages.length);
});

it('reuses only the cached audio for the same answer and language', async () => {
  mocks.synthesizeSpeech.mockResolvedValue({
    audioBase64: 'UklGRg==',
    mimeType: 'audio/wav',
    fallbackRecommended: false,
  });
  vi.stubGlobal('Audio', AudioMock);
  const rendered = render(<AudioPlayer text="A short answer." language="en" />);

  fireEvent.click(screen.getByRole('button', { name: 'answer.play' }));
  await waitFor(() => expect(AudioMock.instances).toHaveLength(1));
  act(() => AudioMock.instances[0].onended?.());
  fireEvent.click(screen.getByRole('button', { name: 'answer.play' }));
  await waitFor(() => expect(AudioMock.instances).toHaveLength(2));
  expect(mocks.synthesizeSpeech).toHaveBeenCalledTimes(1);
  expect(AudioMock.instances[1].src).toBe(AudioMock.instances[0].src);

  rendered.rerender(<AudioPlayer text="A short answer." language="hi" />);
  fireEvent.click(screen.getByRole('button', { name: 'answer.play' }));
  await waitFor(() => expect(mocks.synthesizeSpeech).toHaveBeenCalledTimes(2));
  expect(mocks.synthesizeSpeech).toHaveBeenLastCalledWith(expect.anything(), 'A short answer.', 'hi');
});
