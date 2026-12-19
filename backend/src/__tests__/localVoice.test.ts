import { afterEach, expect, it, vi } from 'vitest';
import { createLocalVoice, type LocalVoice } from '../services/localVoice.js';
import type { GeminiService } from '../services/geminiService.js';
import { createSampleAi, withNaturalVoice, withPreparedSpeech } from '../services/sampleAi.js';
import type { StudyQuestionSolver } from '../services/studyQuestionSolver.js';

// Stands in for the real helper. Each sentence becomes one sample holding the request number.
const HELPER = `
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, sentences } = JSON.parse(line);
  if (sentences.includes('Crash.')) process.exit(1);
  const pcm = Buffer.alloc(2); pcm.writeInt16LE(id);
  const reply = sentences.includes('Bad.') ? { id, error: 'ValueError' } : { id, audio: sentences.map(() => pcm.toString('base64')) };
  console.log(JSON.stringify(reply));
});`;
let voice: LocalVoice;
const start = () => (voice = createLocalVoice({ file: process.execPath, args: ['-e', HELPER] }));
afterEach(() => voice?.close());

const samples = (wav: Buffer) => {
  expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
  expect(wav.readUInt32LE(24)).toBe(24_000);
  const all = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length));
  return { spoken: [...all].filter(Boolean), seconds: all.length / 24_000 };
};

it('joins every sentence into one recording with a pause between sentences', async () => {
  const { spoken, seconds } = samples(await start().speak('One. Two!\nतीन। 2.5 cm four', 'en'));
  expect(spoken).toHaveLength(4);
  expect(seconds).toBeGreaterThan(0.9);
  expect(seconds).toBeLessThan(2);
});

it('prepares audio ahead of time and never makes the same sentence twice', async () => {
  start().prepare('One. Two.', 'en');
  expect(samples(await voice.speak('One. Two.', 'en')).spoken).toEqual([1, 1]);
  expect(samples(await voice.speak('Two. Three.', 'en')).spoken).toEqual([1, 2]);
  // The same letters in another language are a different recording.
  expect(samples(await voice.speak('Two.', 'hi')).spoken).toEqual([3]);
});

it('reports a failed sentence, recovers after a crash and does not remember failures', async () => {
  start();
  await expect(voice.speak('Bad.', 'en')).rejects.toThrow();
  await expect(voice.speak('Crash.', 'en')).rejects.toThrow();
  expect(samples(await voice.speak('Fine.', 'en')).spoken).toHaveLength(1);
});

it('rejects when the helper cannot start', async () => {
  voice = createLocalVoice({ file: '/nonexistent/python', args: [] });
  await expect(voice.speak('One.', 'en')).rejects.toThrow();
});

it('serves the natural voice in demo mode and falls back to the device voice when it fails', async () => {
  const { geminiService } = createSampleAi(async () => null, start());
  const good = await geminiService.synthesizeSpeech({ text: 'One. Two.', language: 'ta' });
  expect(good).toMatchObject({ mimeType: 'audio/wav', fallbackRecommended: false });
  expect(samples(Buffer.from(good.audioBase64!, 'base64')).spoken).toHaveLength(2);
  expect(await geminiService.synthesizeSpeech({ text: 'Bad.', language: 'ta' })).toMatchObject({
    audioBase64: null,
    fallbackRecommended: true,
  });
});

it('stops the helper when it is idle, to give the memory back, and starts it again on demand', async () => {
  const reportsItsProcess = `
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const pcm = Buffer.alloc(2); pcm.writeInt16LE((process.pid % 30000) + 1);
  console.log(JSON.stringify({ id: JSON.parse(line).id, audio: [pcm.toString('base64')] }));
});`;
  voice = createLocalVoice({ file: process.execPath, args: ['-e', reportsItsProcess] }, 40);
  const [first] = samples(await voice.speak('One.', 'en')).spoken;
  await new Promise((resolve) => setTimeout(resolve, 250));
  const [second] = samples(await voice.speak('Two.', 'en')).spoken;
  expect(second).not.toBe(first);
});

it('does not send a new request to a helper that is still shutting down', async () => {
  const slowToExit = `
const lines = require('readline').createInterface({ input: process.stdin });
process.on('SIGTERM', () => { lines.removeAllListeners('line'); setTimeout(() => process.exit(), 600); });
lines.on('line', (line) => console.log(JSON.stringify({ id: JSON.parse(line).id, audio: ['AQA='] })));`;
  voice = createLocalVoice({ file: process.execPath, args: ['-e', slowToExit] }, 40);
  await voice.speak('One.', 'hi');
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(samples(await voice.speak('Two.', 'hi')).spoken).toEqual([1]);
});

it('starts the live voice only for material that has no recording', async () => {
  const live = { prepare: vi.fn(), speak: vi.fn(async () => Buffer.from('live')), close: vi.fn() };
  const ai = createSampleAi(async () => null, live);
  const study = (questionText: string, text: string) => ({
    questionText,
    language: 'en' as const,
    context: {},
    resources: [{ mimeType: 'text/plain', displayName: 'n.txt', text, buffer: Buffer.alloc(0) } as never],
  });
  const recorded = study(
    'Why does rain fall?',
    'The water cycle\nClouds form when many tiny droplets gather around specks of dust.\nRain falls when the droplets join together and become too heavy to float.'
  );
  await ai.studyQuestionSolver.summarize(recorded);
  const answer = await ai.studyQuestionSolver.solve(recorded);
  const spoken = [answer.directAnswer, ...answer.stepByStepExplanation].join(' \n');
  const played = await ai.geminiService.synthesizeSpeech({ text: spoken, language: 'en' });
  expect(played.fallbackRecommended).toBe(false);
  expect(live.prepare).not.toHaveBeenCalled();
  expect(live.speak).not.toHaveBeenCalled();

  const own = study('What is chlorophyll?', 'Plants\nChlorophyll is the green substance in leaves.\nRoots pull up water.');
  await ai.studyQuestionSolver.summarize(own);
  expect(live.prepare).toHaveBeenCalledTimes(1);
  await ai.studyQuestionSolver.solve(own);
  expect(live.prepare).toHaveBeenLastCalledWith(expect.stringContaining('Chlorophyll is the green'), 'en');
});

it('gives the helper Hinglish in the script it can pronounce', async () => {
  const onlyDevanagari = `
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, sentences } = JSON.parse(line);
  console.log(JSON.stringify(sentences[0].includes('पानी') ? { id, audio: ['AQA='] } : { id, error: 'Roman' }));
});`;
  voice = createLocalVoice({ file: process.execPath, args: ['-e', onlyDevanagari] });
  expect(samples(await voice.speak('Yeh paani hai.', 'hinglish')).spoken).toEqual([1]);
});

it('keeps the natural voice when Gemini answers, and uses Gemini speech only if that voice fails', async () => {
  const gemini = {
    synthesizeSpeech: vi.fn(async () => ({ audioBase64: 'R0VN', mimeType: 'audio/wav', fallbackRecommended: false })),
  } as unknown as GeminiService;
  const service = withNaturalVoice(gemini, start());
  const natural = await service.synthesizeSpeech({ text: 'One.', language: 'hi' });
  expect(samples(Buffer.from(natural.audioBase64!, 'base64')).spoken).toHaveLength(1);
  expect(gemini.synthesizeSpeech).not.toHaveBeenCalled();
  expect((await service.synthesizeSpeech({ text: 'Bad.', language: 'hi' })).audioBase64).toBe('R0VN');
});

it('gets the voice ready while Gemini works, so speech is there when the student presses Play', async () => {
  const live = { prepare: vi.fn(), speak: vi.fn(), close: vi.fn() };
  const answer = { directAnswer: 'One.', stepByStepExplanation: ['Two.', 'Three.'] };
  const summary = { summary: 'S', subject: '', topic: '' };
  const solve = vi.fn(async () => answer);
  const solver = withPreparedSpeech(
    { summarize: async () => summary, solve } as unknown as StudyQuestionSolver,
    live
  );
  const input = { language: 'hi', questionText: 'Q', context: {}, resources: [] } as const;
  expect(await solver.summarize({ language: 'hi', resources: [] })).toBe(summary);
  expect(live.prepare).toHaveBeenLastCalledWith('', 'hi');
  expect(await solver.solve({ ...input, resources: [] })).toBe(answer);
  // The same text the answer page sends, so nothing is made twice.
  expect(live.prepare).toHaveBeenLastCalledWith('One. \nTwo. \nThree.', 'hi');

  live.prepare.mockClear();
  solve.mockRejectedValueOnce(new Error('provider'));
  await expect(solver.solve({ ...input, resources: [] })).rejects.toThrow('provider');
  expect(live.prepare).not.toHaveBeenCalled();
});
