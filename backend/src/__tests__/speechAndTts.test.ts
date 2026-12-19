import { readFileSync } from 'node:fs';
import { bearer } from './sessionHelper.js';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../index.js';
import type { GeminiService } from '../services/geminiService.js';

describe('POST /api/speech/transcribe & POST /api/tts', () => {
  const config = loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' });

  it('transcribes Hinglish in Roman script and Tamil in Tamil script', async () => {
    const geminiService: GeminiService = {
      solveDoubt: vi.fn(),
      transcribeAudio: vi.fn(async ({ language }) => ({
        transcript:
          language === 'ta'
            ? 'இலைகளில் உள்ள பச்சையம் என்ன செய்கிறது?'
            : 'Leaves mein chlorophyll kya kaam karta hai?',
        language,
      })),
      synthesizeSpeech: vi.fn(),
      generateQuiz: vi.fn(),
    };

    const app = createApp(config, { geminiService });

    const validWebm = readFileSync(new URL('./fixtures/tone.webm', import.meta.url));
    const hinglishRes = await request(app)
      .post('/api/speech/transcribe')
      .set('Authorization', await bearer(app, 'student'))
      .field('language', 'hinglish')
      .attach('audio', validWebm, {
        filename: 'voice.webm',
        contentType: 'audio/webm',
      });

    expect(hinglishRes.status).toBe(200);
    expect(hinglishRes.body.language).toBe('hinglish');
    expect(hinglishRes.body.transcript).toMatch(/^[A-Za-z0-9\s.,?!'-]+$/);

    const tamilRes = await request(app)
      .post('/api/speech/transcribe')
      .set('Authorization', await bearer(app, 'student'))
      .field('language', 'ta')
      .attach('audio', validWebm, {
        filename: 'voice.webm',
        contentType: 'audio/webm',
      });

    expect(tamilRes.status).toBe(200);
    expect(tamilRes.body.language).toBe('ta');
    expect(tamilRes.body.transcript).toMatch(/[\u0B80-\u0BFF]/);
  });

  it('rejects /api/speech/transcribe with invalid audio file signature', async () => {
    const app = createApp(config);
    const res = await request(app)
      .post('/api/speech/transcribe')
      .set('Authorization', await bearer(app, 'student'))
      .field('language', 'en')
      .attach('audio', Buffer.from('not-real-audio'), {
        filename: 'voice.webm',
        contentType: 'audio/webm',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/signature/i);
  });

  it('rejects /api/speech/transcribe with unsupported language', async () => {
    const app = createApp(config);
    const res = await request(app)
      .post('/api/speech/transcribe')
      .set('Authorization', await bearer(app, 'student'))
      .field('language', 'es')
      .attach('audio', Buffer.from('fake-audio'), {
        filename: 'voice.webm',
        contentType: 'audio/webm',
      });

    expect(res.status).toBe(400);
  });

  it('POST /api/tts returns audioBase64 when available and fallbackRecommended when unavailable', async () => {
    const geminiOk: GeminiService = {
      solveDoubt: vi.fn(),
      transcribeAudio: vi.fn(),
      synthesizeSpeech: vi.fn(async () => ({
        audioBase64: 'YXVkaW8tZGF0YQ==',
        mimeType: 'audio/mp3',
        fallbackRecommended: false,
      })),
      generateQuiz: vi.fn(),
    };

    const appOk = createApp(config, { geminiService: geminiOk });
    const resOk = await request(appOk)
      .post('/api/tts')
      .set('Authorization', await bearer(appOk, 'student'))
      .send({ text: 'Plants make food using sunlight.', language: 'en' });

    expect(resOk.status).toBe(200);
    expect(resOk.body).toEqual({
      audioBase64: 'YXVkaW8tZGF0YQ==',
      mimeType: 'audio/mp3',
      fallbackRecommended: false,
    });

    const geminiFallback: GeminiService = {
      solveDoubt: vi.fn(),
      transcribeAudio: vi.fn(),
      synthesizeSpeech: vi.fn(async () => ({
        audioBase64: null,
        mimeType: null,
        fallbackRecommended: true,
        reason: 'GEMINI_API_KEY not configured',
      })),
      generateQuiz: vi.fn(),
    };

    const appFallback = createApp(config, { geminiService: geminiFallback });
    const resFallback = await request(appFallback)
      .post('/api/tts')
      .set('Authorization', await bearer(appFallback, 'student'))
      .send({ text: 'Plants apna khana banate hain.', language: 'hinglish' });

    expect(resFallback.status).toBe(200);
    expect(resFallback.body.fallbackRecommended).toBe(true);
    expect(resFallback.body.audioBase64).toBeNull();
  });
});

it('distinguishes missing AI configuration from corrupt recordings across student services', async () => {
  const app = createApp(loadEnv({ NODE_ENV: 'test' }));
  const auth = await bearer(app);
  const lang = 'en';
  const requests = [
    request(app)
      .post('/api/speech/transcribe')
      .set('Authorization', auth)
      .field('language', lang)
      .attach('audio', readFileSync(new URL('./fixtures/tone.webm', import.meta.url)), 'clip.webm'),
    request(app)
      .post('/api/doubts/solve')
      .set('Authorization', auth)
      .field('language', lang)
      .field('questionText', 'How do leaves make food?')
      .field('chapterId', 'class7-science-ch1')
      .attach('image', readFileSync(new URL('./fixtures/page.jpg', import.meta.url)), 'page.jpg'),
    request(app)
      .post('/api/quizzes/generate')
      .set('Authorization', auth)
      .send({ chapterId: 'class7-science-ch1', language: lang }),
  ];
  for (const result of await Promise.all(requests)) {
    expect(result.status).toBe(503);
    expect(result.body.code).toBe('AI_NOT_CONFIGURED');
    expect(JSON.stringify(result.body)).not.toContain('GEMINI_API_KEY');
  }
});

it('distinguishes a silent microphone from a provider outage without uploading silence', async () => {
  const { pcmToWav } = await import('../services/pcmToWav.js');
  const transcribeAudio = vi.fn();
  const app = createApp(loadEnv({ NODE_ENV: 'test' }), {
    geminiService: {
      transcribeAudio,
      generateQuiz: vi.fn(),
      synthesizeSpeech: vi.fn(),
      solveDoubt: vi.fn(),
    },
  });
  const response = await request(app)
    .post('/api/speech/transcribe')
    .set('Authorization', await bearer(app))
    .field('language', 'en')
    .attach('audio', pcmToWav(Buffer.alloc(32000), 16000), 'silent.wav');
  expect(response.status).toBe(422);
  expect(response.body.code).toBe('NO_AUDIO');
  expect(transcribeAudio).not.toHaveBeenCalled();
});
