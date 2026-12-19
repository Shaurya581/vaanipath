import { readFileSync } from 'node:fs';
import { bearer } from './sessionHelper.js';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createApp } from '../index.js';
import type { GeminiService } from '../services/geminiService.js';
import type { DoubtAnswer, LanguageCode } from '../types/api.js';

function createMockGeminiService(overrides: Partial<GeminiService> = {}): GeminiService {
  return {
    solveDoubt: vi.fn(
      async ({ language, questionText }: { language: LanguageCode; questionText: string }) => {
        const byLang: Record<LanguageCode, DoubtAnswer> = {
          en: {
            directAnswer: 'Chlorophyll captures sunlight for photosynthesis.',
            stepByStepExplanation: ['Leaves contain chlorophyll.', 'It absorbs sunlight energy.'],
            importantConcepts: ['Chlorophyll', 'Photosynthesis'],
            textbookReference: 'Section 1.2: Photosynthesis',
            isAvailableInText: true,
          },
          hi: {
            directAnswer: 'क्लोरोफिल प्रकाश संश्लेषण के लिए सूर्य का प्रकाश अवशोषित करता है।',
            stepByStepExplanation: ['पत्तियों में क्लोरोफिल होता है।'],
            importantConcepts: ['क्लोरोफिल', 'प्रकाश संश्लेषण'],
            textbookReference: 'Section 1.2: Photosynthesis',
            isAvailableInText: true,
          },
          hinglish: {
            directAnswer: 'Chlorophyll sunlight capture karta hai photosynthesis ke liye.',
            stepByStepExplanation: [
              'Leaves mein chlorophyll hota hai jo sunlight absorb karta hai.',
            ],
            importantConcepts: ['Chlorophyll', 'Photosynthesis'],
            textbookReference: 'Section 1.2: Photosynthesis',
            isAvailableInText: true,
          },
          ta: {
            directAnswer: 'குளோரோபில் ஒளிச்சேர்க்கைக்கு சூரிய ஒளியை ஈர்க்கிறது.',
            stepByStepExplanation: ['இலைகளில் குளோரோபில் உள்ளது.'],
            importantConcepts: ['குளோரோபில்', 'ஒளிச்சேர்க்கை'],
            textbookReference: 'Section 1.2: Photosynthesis',
            isAvailableInText: true,
          },
        };
        if (questionText.toLowerCase().includes('cricket')) {
          return {
            directAnswer: 'This topic is not in the uploaded textbook chapter.',
            stepByStepExplanation: [],
            importantConcepts: [],
            textbookReference: null,
            isAvailableInText: false,
          };
        }
        return byLang[language];
      }
    ),
    transcribeAudio: vi.fn(async ({ language }) => ({
      transcript: language === 'ta' ? 'ஒளிச்சேர்க்கை என்றால் என்ன?' : 'Photosynthesis kya hai?',
      language,
    })),
    synthesizeSpeech: vi.fn(async () => ({
      audioBase64: 'ZmFrZS1hdWRpbw==',
      mimeType: 'audio/mp3',
      fallbackRecommended: false,
    })),
    generateQuiz: vi.fn(),
    ...overrides,
  };
}

describe('POST /api/doubts/solve & GET /api/doubts/history', () => {
  const config = loadEnv({ NODE_ENV: 'development', ENABLE_DEMO_MODE: 'true' });

  it('rejects non-image MIME types (application/pdf) with 400 before calling Gemini', async () => {
    const geminiService = createMockGeminiService();
    const app = createApp(config, { geminiService });

    const res = await request(app)
      .post('/api/doubts/solve')
      .set('Authorization', await bearer(app, 'student'))
      .field('questionText', 'What is photosynthesis?')
      .field('language', 'en')
      .field('chapterId', 'class7-science-ch1')
      .attach('image', Buffer.from('%PDF-1.4'), {
        filename: 'chapter.pdf',
        contentType: 'application/pdf',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBeTruthy();
    expect(geminiService.solveDoubt).not.toHaveBeenCalled();
  });

  it('rejects oversized images (> 8 MB) with 413 before calling Gemini', async () => {
    const geminiService = createMockGeminiService();
    const app = createApp(config, { geminiService });
    const oversized = Buffer.alloc(8 * 1024 * 1024 + 1024, 0xff);

    const res = await request(app)
      .post('/api/doubts/solve')
      .set('Authorization', await bearer(app, 'student'))
      .field('questionText', 'Explain this diagram')
      .field('language', 'en')
      .field('chapterId', 'class7-science-ch1')
      .attach('image', oversized, {
        filename: 'huge.png',
        contentType: 'image/png',
      });

    expect(res.status).toBe(413);
    expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
    expect(geminiService.solveDoubt).not.toHaveBeenCalled();
  });

  it('rejects unsupported language codes with 400', async () => {
    const geminiService = createMockGeminiService();
    const app = createApp(config, { geminiService });

    const res = await request(app)
      .post('/api/doubts/solve')
      .set('Authorization', await bearer(app, 'student'))
      .field('questionText', 'Bonjour')
      .field('language', 'fr')
      .field('chapterId', 'class7-science-ch1');

    expect(res.status).toBe(400);
    expect(geminiService.solveDoubt).not.toHaveBeenCalled();
  });

  it('does not silently use the seeded Class 7 sample for an unscoped question', async () => {
    const geminiService = createMockGeminiService();
    const app = createApp(config, { geminiService });
    const response = await request(app)
      .post('/api/doubts/solve')
      .set('Authorization', await bearer(app, 'student'))
      .field('questionText', 'What is photosynthesis?')
      .field('language', 'en');
    expect(response.status).toBe(400);
    expect(geminiService.solveDoubt).not.toHaveBeenCalled();
  });

  it.each<LanguageCode>(['en', 'hi', 'hinglish', 'ta'])(
    'solves textbook doubt in %s and persists to history',
    async (language) => {
      const geminiService = createMockGeminiService();
      const app = createApp(config, { geminiService });

      const owner = await bearer(app);
      const solveRes = await request(app)
        .post('/api/doubts/solve')
        .set('Authorization', owner)
        .field('questionText', 'What does chlorophyll do?')
        .field('language', language)
        .field('chapterId', 'class7-science-ch1')
        .attach('image', readFileSync(new URL('./fixtures/page.png', import.meta.url)), {
          filename: 'page.png',
          contentType: 'image/png',
        });

      expect(solveRes.status).toBe(200);
      expect(solveRes.body.language).toBe(language);
      expect(solveRes.body.aiResponse.isAvailableInText).toBe(true);
      expect(solveRes.body.aiResponse.textbookReference).toBeTruthy();

      const historyRes = await request(app).get('/api/doubts/history').set('Authorization', owner);
      expect(historyRes.status).toBe(200);
      expect(
        historyRes.body.questions.some(
          (q: { questionId: string }) => q.questionId === solveRes.body.questionId
        )
      ).toBe(true);
    }
  );

  it('returns isAvailableInText: false and textbookReference: null when off-topic', async () => {
    const geminiService = createMockGeminiService();
    const app = createApp(config, { geminiService });

    const res = await request(app)
      .post('/api/doubts/solve')
      .set('Authorization', await bearer(app, 'student'))
      .field('questionText', 'Who won the cricket match?')
      .field('language', 'en')
      .field('chapterId', 'class7-science-ch1');

    expect(res.status).toBe(200);
    expect(res.body.aiResponse.isAvailableInText).toBe(false);
    expect(res.body.aiResponse.textbookReference).toBeNull();
  });

  it('handles Gemini API failures gracefully with 502', async () => {
    const geminiService = createMockGeminiService({
      solveDoubt: vi.fn(async () => {
        throw new Error('Gemini upstream error');
      }),
    });
    const app = createApp(config, { geminiService });

    const res = await request(app)
      .post('/api/doubts/solve')
      .set('Authorization', await bearer(app, 'student'))
      .field('questionText', 'What is stomata?')
      .field('language', 'en')
      .field('chapterId', 'class7-science-ch1');

    expect(res.status).toBe(502);
    expect(res.body.error).toBeTruthy();
  });
});
