// The local demo: real routes, deterministic answers, and no request to any AI provider.
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { createConfiguredApp } from '../src/index.js';
import { createSampleAi } from '../src/services/sampleAi.js';
import type { StudyResource } from '../src/services/studySessionStore.js';

const notes = (language: string): string =>
  JSON.parse(
    readFileSync(new URL(`../../frontend/src/i18n/${language}.json`, import.meta.url), 'utf8')
  ).doubtSolver.sampleNotesText;

const provider = vi.fn(async () => {
  throw new Error('The demo must not contact a provider');
});
beforeEach(() => {
  vi.stubGlobal('fetch', provider);
});
afterEach(() => {
  expect(provider).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

// A configured key must not be enough to switch Gemini on.
const demoApp = () => createConfiguredApp(loadEnv({ NODE_ENV: 'test', GEMINI_API_KEY: 'test-only' }));

async function student(app: ReturnType<typeof demoApp>, text: string, language: string) {
  const login = await request(app).post('/api/auth/demo').send({ role: 'student' }).expect(200);
  const auth = 'Bearer ' + login.body.token;
  const post = (path: string, body: object) =>
    request(app).post(path).set('Authorization', auth).send(body);
  const session = await post('/api/study-sessions', {}).expect(201);
  const base = '/api/study-sessions/' + session.body.sessionId;
  const upload = await request(app)
    .post(base + '/resources')
    .set('Authorization', auth)
    .attach('resource', Buffer.from(text), { filename: 'sample-notes.txt', contentType: 'text/plain' })
    .expect(201);
  const selectedResourceIds = [upload.body.resource.resourceId];
  return {
    post,
    summary: () => post(base + '/summary', { language, selectedResourceIds }),
    ask: (questionText: string) =>
      post(base + '/questions', { questionText, language, selectedResourceIds }),
  };
}

it('uses sample answers by default and Gemini only when it is chosen explicitly', async () => {
  const health = (app: ReturnType<typeof demoApp>) => request(app).get('/api/health');
  expect((await health(demoApp())).body).toMatchObject({
    sampleAnswers: true,
    geminiConfigured: false,
  });
  const live = createConfiguredApp(
    loadEnv({ NODE_ENV: 'test', GEMINI_API_KEY: 'test-only', AI_MODE: 'gemini' })
  );
  expect((await health(live)).body).toMatchObject({ sampleAnswers: false, geminiConfigured: true });
});

it.each([
  ['en', 'How do clouds form?', 'Clouds form when'],
  ['hi', 'बादल कैसे बनते हैं?', 'बादल बनते हैं'],
  ['hinglish', 'Baadal kaise bante hain?', 'baadal bante hain'],
  ['ta', 'மேகங்கள் எப்படி உருவாகின்றன?', 'மேகங்கள் உருவாகின்றன'],
])('completes notes, summary, answer, quiz and score in %s', async (language, question, expected) => {
  const demo = await student(demoApp(), notes(language), language);
  const lines = notes(language).split('\n');

  const summary = await demo.summary().expect(200);
  expect(summary.body.topic).toBe(lines[0]);
  expect(summary.body.summary).toContain(lines[1]);

  const answer = await demo.ask(question).expect(200);
  const ai = answer.body.aiResponse;
  expect(ai.directAnswer).toContain(expected);
  expect(ai.isAvailableInText).toBe(true);
  expect(ai.textbookReference).toBe('sample-notes.txt · Line 6');
  // Nothing is invented: each line shown is a line of the notes.
  for (const line of [ai.directAnswer, ...ai.stepByStepExplanation]) expect(lines).toContain(line);
  expect(ai.stepByStepExplanation.length).toBeGreaterThan(1);

  const quiz = await demo
    .post('/api/quizzes/generate', { questionId: answer.body.questionId, language })
    .expect(200);
  expect(quiz.body.questions).toHaveLength(3);
  for (const item of quiz.body.questions) expect(item.question).toContain('_____');
  const result = await demo
    .post(`/api/quizzes/${quiz.body.quizId}/submit`, { answers: [0, 0, 0] })
    .expect(200);
  for (const [i, item] of result.body.results.entries()) {
    const word = quiz.body.questions[i].options[item.correctIndex];
    expect(quiz.body.questions[i].question.split(': ').slice(1).join(': ').replaceAll('_____', word)).toBe(
      item.explanation
    );
    expect(lines).toContain(item.explanation);
  }
  expect(result.body.score).toBe(
    result.body.results.filter((r: { correctIndex: number }) => r.correctIndex === 0).length
  );
  expect(result.body.score).toBeLessThan(3);
});

it('gives the same answer every time and an overview for a general request', async () => {
  const demo = await student(demoApp(), notes('en'), 'en');
  const [first, second] = [await demo.ask('Why does rain fall?'), await demo.ask('Why does rain fall?')];
  expect(first.body.aiResponse).toEqual(second.body.aiResponse);
  expect(first.body.aiResponse.directAnswer).toMatch(/^Rain falls when/);
  const overview = await demo.ask('Can you explain this page?').expect(200);
  expect(overview.body.aiResponse.directAnswer).toBe(notes('en').split('\n')[1]);
});

it('shows topic words, not filler, as key concepts and quiz options', async () => {
  const demo = await student(demoApp(), notes('en'), 'en');
  const answer = (await demo.ask('How do clouds form?').expect(200)).body;
  expect(answer.aiResponse.importantConcepts).toEqual(['clouds', 'water', 'droplets', 'Rainwater']);
  const quiz = await demo
    .post('/api/quizzes/generate', { questionId: answer.questionId, language: 'en' })
    .expect(200);
  for (const { options } of quiz.body.questions)
    for (const filler of ['form', 'tiny', 'join']) expect(options).not.toContain(filler);
});

it('says so when the notes do not cover the question', async () => {
  const demo = await student(demoApp(), notes('en'), 'en');
  const { aiResponse } = (await demo.ask('Who invented the telephone?').expect(200)).body;
  expect(aiResponse).toMatchObject({ isAvailableInText: false, textbookReference: null });
  expect(aiResponse.stepByStepExplanation).toEqual([]);
});

it('never invents a transcript and leaves speech to the device', async () => {
  const ai = createSampleAi(async () => null);
  await expect(
    ai.geminiService.transcribeAudio({ audioBuffer: Buffer.alloc(1), mimeType: 'audio/wav', language: 'en' })
  ).rejects.toThrow();
  expect(await ai.geminiService.synthesizeSpeech({ text: 'Hi', language: 'en' })).toMatchObject({
    fallbackRecommended: true,
    audioBase64: null,
  });
});

const resource = (fields: Partial<StudyResource>): StudyResource => ({
  resourceId: 'r1',
  displayName: 'page',
  mimeType: 'image/png',
  sizeBytes: 1,
  pageCount: null,
  buffer: Buffer.alloc(1),
  status: 'ready',
  createdAt: '2026-01-01T00:00:00.000Z',
  ...fields,
});

it('cites the PDF page that holds the matching sentence', async () => {
  const { studyQuestionSolver } = createSampleAi(async () => null);
  const answer = await studyQuestionSolver.solve({
    questionText: 'What is a market?',
    language: 'en',
    context: {},
    resources: [
      resource({
        displayName: 'markets.pdf',
        mimeType: 'application/pdf',
        pageCount: 2,
        pageTexts: ['Prices rise when demand rises quickly.', 'A market is a place where buyers meet sellers.'],
      }),
    ],
  });
  expect(answer.textbookReference).toBe('markets.pdf · Page 2');
  expect(answer.directAnswer).toBe('A market is a place where buyers meet sellers.');
});

it('reads image text locally, once, and admits when it cannot', async () => {
  const read = vi.fn(async () => ({
    text: 'Speed notes\nSpeed is distance\ndivided by time. A car covers sixty kilometres each hour.',
    provider: 'mac',
  }));
  const photo = resource({ displayName: 'speed.png' });
  const input = { questionText: 'What is speed?', language: 'en' as const, context: {}, resources: [photo] };
  const readable = createSampleAi(read).studyQuestionSolver;
  expect((await readable.summarize(input)).topic).toBe('Speed notes');
  expect(await readable.solve(input)).toMatchObject({
    directAnswer: 'Speed is distance divided by time.',
    textbookReference: 'speed.png · Image',
  });
  expect(read).toHaveBeenCalledOnce();

  const blocked = createSampleAi(async () => null).studyQuestionSolver;
  expect((await blocked.solve(input)).isAvailableInText).toBe(false);
  expect((await blocked.summarize(input)).summary).toMatch(/cannot read/i);
});

it.each([
  ['en', 'How do clouds form?', 'Why does rain fall?', 'What is evaporation?', 'Explain this page'],
  ['hi', 'बादल कैसे बनते हैं?', 'बारिश कब होती है?', 'वाष्पीकरण क्या है?'],
  ['hinglish', 'Baadal kaise bante hain?', 'Baarish kab hoti hai?', 'Evaporation kya hai?'],
  ['ta', 'மேகங்கள் எப்படி உருவாகின்றன?', 'மழை எப்படி பெய்கிறது?', 'ஆவியாதல் என்றால் என்ன?'],
])('plays natural recordings for the sample answers in %s', async (language, ...questions) => {
  const demo = await student(demoApp(), notes(language), language);
  for (const question of questions) {
    const { aiResponse } = (await demo.ask(question).expect(200)).body;
    const text = [aiResponse.directAnswer, ...aiResponse.stepByStepExplanation].join(' \n');
    const speech = (await demo.post('/api/tts', { text, language }).expect(200)).body;
    expect(speech).toMatchObject({ mimeType: 'audio/wav', fallbackRecommended: false });
    const wav = Buffer.from(speech.audioBase64, 'base64');
    expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
    // Four whole sentences, in a believable time.
    expect((wav.length - 44) / 48_000).toBeGreaterThan(14);
    expect((wav.length - 44) / 48_000).toBeLessThan(32);
  }
});

it('never mixes a recording with text it does not match', async () => {
  const demo = await student(demoApp(), notes('en'), 'en');
  const recorded = notes('en').split('\n')[5];
  for (const [text, language] of [
    [`${recorded} \nThis line was never recorded.`, 'en'],
    [recorded, 'hi'],
    [' \n ', 'en'],
  ]) {
    const speech = await demo.post('/api/tts', { text, language });
    if (text.trim()) expect(speech.body).toMatchObject({ audioBase64: null, fallbackRecommended: true });
    else expect(speech.status).toBe(400);
  }
});

it.each([
  ['hi', 'बादल कैसे बनते हैं?', 'en'],
  ['hinglish', 'Baadal kaise bante hain?', 'en'],
  ['hinglish', 'How do clouds form?', 'en'],
  ['ta', 'மேகங்கள் எப்படி உருவாகின்றன?', 'en'],
  ['en', 'How do clouds form?', 'ta'],
])('answers and speaks in %s (%s) when the sample notes were loaded in %s', async (language, question, loaded) => {
  const demo = await student(demoApp(), notes(loaded), language);
  const lines = notes(language).split('\n');
  const summary = (await demo.summary().expect(200)).body;
  expect(summary.topic).toBe(lines[0]);
  expect(summary.summary).toContain(lines[1]);

  const answer = (await demo.ask(question).expect(200)).body;
  const { directAnswer, stepByStepExplanation, textbookReference } = answer.aiResponse;
  expect(directAnswer).toBe(lines[5]);
  for (const line of stepByStepExplanation) expect(lines).toContain(line);
  expect(textbookReference).toBe('sample-notes.txt · Line 6');

  const text = [directAnswer, ...stepByStepExplanation].join(' \n');
  const speech = (await demo.post('/api/tts', { text, language }).expect(200)).body;
  expect(speech).toMatchObject({ mimeType: 'audio/wav', fallbackRecommended: false });

  const quiz = await demo
    .post('/api/quizzes/generate', { questionId: answer.questionId, language })
    .expect(200);
  expect(quiz.body.questions).toHaveLength(3);
});

it.each(['en', 'hi', 'hinglish', 'ta'])('has a recording for "not found" in %s', async (language) => {
  const demo = await student(demoApp(), notes(language), language);
  const { aiResponse } = (await demo.ask('zebra telephone guitar?').expect(200)).body;
  expect(aiResponse.isAvailableInText).toBe(false);
  const speech = await demo.post('/api/tts', { text: aiResponse.directAnswer, language }).expect(200);
  expect(speech.body).toMatchObject({ mimeType: 'audio/wav', fallbackRecommended: false });
});
