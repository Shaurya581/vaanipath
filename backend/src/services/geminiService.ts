import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import { createGeminiClient } from '../config/gemini.js';
import {
  buildDoubtSolverPrompt,
  DOUBT_RESPONSE_SCHEMA,
} from '../prompts/doubtSolver.js';
import { buildQuizPrompt, QUIZ_RESPONSE_SCHEMA } from '../prompts/quizGenerator.js';
import { buildSpeechToTextPrompt } from '../prompts/speechToText.js';
import type { DoubtAnswer, LanguageCode, QuizQuestionFull } from '../types/api.js';
import { validateTextbookReference } from './referenceValidator.js';

const DoubtAnswerSchema = z.object({
  directAnswer: z.string().min(1),
  stepByStepExplanation: z.array(z.string()),
  importantConcepts: z.array(z.string()),
  textbookReference: z.string().nullable(),
  isAvailableInText: z.boolean(),
});

const QuizSchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().min(1),
        question: z.string().min(1),
        options: z.tuple([z.string(), z.string(), z.string(), z.string()]),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().min(1),
      })
    )
    .length(3),
});

export interface SolveDoubtInput {
  questionText: string;
  language: LanguageCode;
  chapterName: string;
  chapterText: string;
  imageBuffer?: Buffer;
  imageMimeType?: string;
}

export interface TranscribeInput {
  audioBuffer: Buffer;
  mimeType: string;
  language: LanguageCode;
}

export interface TtsResult {
  audioBase64: string | null;
  mimeType: string | null;
  fallbackRecommended: boolean;
  reason?: string;
}

export interface GeminiService {
  solveDoubt(input: SolveDoubtInput): Promise<DoubtAnswer>;
  transcribeAudio(input: TranscribeInput): Promise<{ transcript: string; language: LanguageCode }>;
  synthesizeSpeech(input: { text: string; language: LanguageCode }): Promise<TtsResult>;
  generateQuiz(input: {
    language: LanguageCode;
    chapterName: string;
    chapterText: string;
    doubtContext?: string;
  }): Promise<QuizQuestionFull[]>;
}

/**
 * Wraps raw signed 16-bit little-endian PCM audio in a standard 44-byte RIFF/WAV header
 * so browsers can play Gemini TTS output natively in <audio> elements.
 */
export function pcmToWav(
  pcmBuffer: Buffer,
  sampleRate = 24000,
  channels = 1,
  bitDepth = 16
): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitDepth) / 8;
  const blockAlign = (channels * bitDepth) / 8;

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function normalizeTextForTts(text: string, language: LanguageCode): string {
  const cleaned = text.replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim();
  if (language === 'hinglish') {
    return cleaned;
  }
  return cleaned;
}

function sanitizeTranscript(raw: string, language: LanguageCode): string {
  const trimmed = raw.replace(/^["'`]+|["'`]+$/g, '').trim();
  if (language === 'hinglish') {
    // Strip any accidental Devanagari characters if model slipped
    return trimmed.replace(/[\u0900-\u097F]+/g, '').replace(/\s+/g, ' ').trim();
  }
  return trimmed;
}

export function createGeminiService(config: AppConfig): GeminiService {
  const ai = createGeminiClient(config);

  return {
    async solveDoubt(input) {
      if (!ai) {
        throw new Error('GEMINI_API_KEY is not configured on the backend');
      }

      const prompt = buildDoubtSolverPrompt({
        questionText: input.questionText,
        language: input.language,
        chapterName: input.chapterName,
        chapterText: input.chapterText,
      });

      const contents: Array<string | { inlineData: { data: string; mimeType: string } }> = [
        prompt,
      ];
      if (input.imageBuffer && input.imageMimeType) {
        contents.push({
          inlineData: {
            data: input.imageBuffer.toString('base64'),
            mimeType: input.imageMimeType,
          },
        });
      }

      const response = await ai.models.generateContent({
        model: config.geminiModel,
        contents,
        config: {
          responseMimeType: 'application/json',
          responseSchema: DOUBT_RESPONSE_SCHEMA,
        },
      });

      const rawText = response.text;
      if (!rawText) {
        throw new Error('Empty response from Gemini');
      }

      const parsedJson: unknown = JSON.parse(rawText);
      const validated = DoubtAnswerSchema.safeParse(parsedJson);
      if (!validated.success) {
        throw new Error('Malformed structured response from Gemini');
      }

      const refCheck = validateTextbookReference(
        validated.data.textbookReference,
        input.chapterText,
        validated.data.isAvailableInText
      );

      return {
        ...validated.data,
        textbookReference: refCheck.textbookReference,
        isAvailableInText: refCheck.isAvailableInText,
      };
    },

    async transcribeAudio(input) {
      if (!ai) {
        throw new Error('GEMINI_API_KEY is not configured on the backend');
      }

      const baseMime = input.mimeType.split(';')[0].trim();
      const response = await ai.models.generateContent({
        model: config.geminiModel,
        contents: [
          buildSpeechToTextPrompt(input.language),
          {
            inlineData: {
              data: input.audioBuffer.toString('base64'),
              mimeType: baseMime,
            },
          },
        ],
      });

      const transcript = sanitizeTranscript(response.text ?? '', input.language);
      if (!transcript || transcript.length > 2000) {
        throw new Error('Could not transcribe audio');
      }

      return { transcript, language: input.language };
    },

    async synthesizeSpeech({ text, language }) {
      if (!ai) {
        return {
          audioBase64: null,
          mimeType: null,
          fallbackRecommended: true,
          reason: 'TTS service unavailable; using browser TTS fallback.',
        };
      }

      try {
        const cleanText = normalizeTextForTts(text, language);
        const response = await ai.models.generateContent({
          model: config.geminiTtsModel,
          contents: [cleanText],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Kore',
                },
              },
            },
          },
        });

        const part = response.candidates?.[0]?.content?.parts?.[0];
        const inlineData = part && 'inlineData' in part ? part.inlineData : undefined;
        if (!inlineData?.data) {
          return {
            audioBase64: null,
            mimeType: null,
            fallbackRecommended: true,
            reason: 'Gemini TTS returned no audio; using browser TTS fallback.',
          };
        }

        const rawMime = (inlineData.mimeType ?? 'audio/l16').toLowerCase();
        if (rawMime.includes('pcm') || rawMime.includes('l16')) {
          const wavBuffer = pcmToWav(Buffer.from(inlineData.data, 'base64'));
          return {
            audioBase64: wavBuffer.toString('base64'),
            mimeType: 'audio/wav',
            fallbackRecommended: false,
          };
        }

        return {
          audioBase64: inlineData.data,
          mimeType: inlineData.mimeType ?? 'audio/wav',
          fallbackRecommended: false,
        };
      } catch {
        return {
          audioBase64: null,
          mimeType: null,
          fallbackRecommended: true,
          reason: 'TTS service unavailable; using browser TTS fallback.',
        };
      }
    },

    async generateQuiz(input) {
      if (!ai) {
        throw new Error('GEMINI_API_KEY is not configured on the backend');
      }

      const prompt = buildQuizPrompt(input);
      const response = await ai.models.generateContent({
        model: config.geminiModel,
        contents: [prompt],
        config: {
          responseMimeType: 'application/json',
          responseSchema: QUIZ_RESPONSE_SCHEMA,
        },
      });

      const rawText = response.text;
      if (!rawText) {
        throw new Error('Empty quiz response from Gemini');
      }

      const parsedJson: unknown = JSON.parse(rawText);
      const validated = QuizSchema.safeParse(parsedJson);
      if (!validated.success) {
        throw new Error('Malformed quiz JSON from Gemini');
      }

      return validated.data.questions;
    },
  };
}
