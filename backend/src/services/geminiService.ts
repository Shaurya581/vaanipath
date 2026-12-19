import { InvalidQuizContent, MissingAiConfiguration } from './providerError.js';
import { z } from 'zod';
import type { GenerateContentResponse } from '@google/genai';
import { speechPart } from '../prompts/textToSpeech.js';
import { splitSpeechText } from './ttsText.js';
import { pcmToWav } from './pcmToWav.js';
export { pcmToWav } from './pcmToWav.js';
import type { AppConfig } from '../config/env.js';
import { createGeminiClient } from '../config/gemini.js';
import {
  buildDoubtSolverPrompt,
  DOUBT_RESPONSE_SCHEMA,
  READ_PHOTO_PROMPT,
} from '../prompts/doubtSolver.js';
import { buildQuizPrompt, QUIZ_RESPONSE_SCHEMA } from '../prompts/quizGenerator.js';
import { buildSpeechToTextPrompt, buildTransliterationPrompt } from '../prompts/speechToText.js';
import type { DoubtAnswer, LanguageCode, QuizQuestionFull } from '../types/api.js';
import {
  photoReference,
  containsEvidence,
  containsInlineCitation,
  unavailableAnswer,
  validateTextbookReference,
} from './referenceValidator.js';

const DoubtAnswerSchema = z.object({
  directAnswer: z.string().trim().min(1),
  stepByStepExplanation: z.array(z.string()),
  importantConcepts: z.array(z.string()),
  textbookReference: z.string().nullable(),
  isAvailableInText: z.boolean(),
  chapterEvidence: z.string().nullish(),
  imageEvidence: z.string().nullish(),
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
        chapterEvidence: z.string().min(1),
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

function completeText(response: GenerateContentResponse) {
  if (response.candidates?.[0]?.finishReason !== 'STOP') {
    throw new Error('Incomplete provider response');
  }
  return response.text;
}

function validPcmFormat(rate: number, channels: number) {
  return (
    Number.isInteger(rate) && rate >= 8000 && rate <= 96000 && (channels === 1 || channels === 2)
  );
}

// Accept PCM16 WAV with ancillary chunks, but never trust a MIME label alone.
function isPcmWav(wav: Buffer): boolean {
  if (
    wav.length < 44 ||
    wav.toString('latin1', 0, 4) !== 'RIFF' ||
    wav.readUInt32LE(4) !== wav.length - 8 ||
    wav.toString('latin1', 8, 12) !== 'WAVE'
  )
    return false;

  let frameSize = 0;
  for (let offset = 12; offset + 8 <= wav.length; ) {
    const id = wav.toString('latin1', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > wav.length) return false;
    if (id === 'fmt ') {
      if (size < 16 || wav.readUInt16LE(start) !== 1 || wav.readUInt16LE(start + 14) !== 16)
        return false;
      const channels = wav.readUInt16LE(start + 2);
      const rate = wav.readUInt32LE(start + 4);
      frameSize = channels * 2;
      if (
        !validPcmFormat(rate, channels) ||
        wav.readUInt16LE(start + 12) !== frameSize ||
        wav.readUInt32LE(start + 8) !== frameSize * rate
      )
        return false;
    }
    if (id === 'data') return frameSize > 0 && size > 0 && size % frameSize === 0;
    offset = start + size + (size % 2);
  }
  return false;
}

function playableAudio(data: string, mimeType: string): Buffer {
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.toString('base64') !== data) throw new Error('Invalid audio encoding');
  const [mime, ...params] = mimeType
    .toLowerCase()
    .split(';')
    .map((value) => value.trim());
  if (mime === 'audio/wav' && isPcmWav(bytes)) return bytes;
  if (mime === 'audio/l16' || mime === 'audio/pcm') {
    const metadata = new Map<string, string>();
    for (const param of params) {
      const match = /^(rate|channels|codec|bits)\s*=\s*([a-z0-9]+)$/.exec(param);
      if (!match || metadata.has(match[1])) throw new Error('Malformed PCM parameter');
      const [, key, value] = match;
      if (key === 'codec' ? value !== 'pcm' : !/^\d+$/.test(value)) {
        throw new Error('Unsupported PCM parameter');
      }
      metadata.set(key, value);
    }
    if ((metadata.get('bits') ?? '16') !== '16') throw new Error('Unsupported PCM sample size');
    const rate = Number(metadata.get('rate') ?? 24000);
    const channels = Number(metadata.get('channels') ?? 1);
    if (validPcmFormat(rate, channels) && bytes.length % (channels * 2) === 0) {
      return pcmToWav(bytes, rate, channels);
    }
  }
  throw new Error('Unsupported speech audio');
}

function readPcmWav(wav: Buffer): { pcm: Buffer; sampleRate: number; channels: number } {
  if (!isPcmWav(wav)) throw new Error('Unsupported WAV audio');
  let sampleRate = 0;
  let channels = 0;
  for (let offset = 12; offset + 8 <= wav.length; ) {
    const id = wav.toString('latin1', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === 'fmt ') {
      channels = wav.readUInt16LE(start + 2);
      sampleRate = wav.readUInt32LE(start + 4);
    }
    if (id === 'data') return { pcm: wav.subarray(start, start + size), sampleRate, channels };
    offset = start + size + (size % 2);
  }
  throw new Error('Missing WAV data');
}

function mergeSpeechAudio(chunks: Buffer[]): Buffer {
  if (!chunks.length) throw new Error('Empty speech audio');
  const decoded = chunks.map(readPcmWav);
  const { sampleRate, channels } = decoded[0];
  if (decoded.some((chunk) => chunk.sampleRate !== sampleRate || chunk.channels !== channels)) {
    throw new Error('Speech audio format changed between chunks');
  }
  return pcmToWav(Buffer.concat(decoded.map((chunk) => chunk.pcm)), sampleRate, channels);
}

function hasExpectedScript(text: string, language: LanguageCode): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (!letters.length) return false;
  const local =
    language === 'hi'
      ? /\p{Script=Devanagari}/u
      : language === 'ta'
        ? /\p{Script=Tamil}/u
        : /\p{Script=Latin}/u;
  // Allow English scientific terms alongside Hindi and Tamil.
  return (
    letters.some((letter) => local.test(letter)) &&
    letters.every((letter) => local.test(letter) || /\p{Script=Latin}/u.test(letter))
  );
}

export function createGeminiService(config: AppConfig): GeminiService {
  const ai = createGeminiClient(config);

  return {
    async solveDoubt(input) {
      if (!ai) {
        throw new MissingAiConfiguration();
      }

      const prompt = buildDoubtSolverPrompt({
        photo: Boolean(input.imageBuffer),
        questionText: input.questionText,
        language: input.language,
        chapterName: input.chapterName,
        chapterText: input.chapterText,
      });

      const photo =
        input.imageBuffer && input.imageMimeType
          ? {
              inlineData: {
                data: input.imageBuffer.toString('base64'),
                mimeType: input.imageMimeType,
              },
            }
          : null;
      if (input.imageBuffer && !photo) return unavailableAnswer(input.language);
      const response = await ai.models.generateContent({
        model: config.geminiModel,
        contents: photo ? [prompt, photo] : [prompt],
        config: {
          responseMimeType: 'application/json',
          responseSchema: DOUBT_RESPONSE_SCHEMA,
        },
      });

      const rawText = completeText(response);
      if (!rawText) {
        throw new Error('Empty response from Gemini');
      }

      const parsedJson: unknown = JSON.parse(rawText);
      const validated = DoubtAnswerSchema.safeParse(parsedJson);
      if (!validated.success) {
        throw new Error('Malformed structured response from Gemini');
      }

      const { chapterEvidence, imageEvidence, ...answer } = validated.data;
      const reference = validateTextbookReference(
        answer.textbookReference,
        input.chapterText,
        answer.isAvailableInText,
        { language: input.language, evidence: chapterEvidence ?? null }
      );
      if (
        !answer.isAvailableInText ||
        (!photo && !reference.isAvailableInText) ||
        containsInlineCitation([
          answer.directAnswer,
          ...answer.stepByStepExplanation,
          ...answer.importantConcepts,
        ]) ||
        !hasExpectedScript(answer.directAnswer, input.language) ||
        !answer.stepByStepExplanation.length ||
        !answer.stepByStepExplanation.every(
          (line) =>
            hasExpectedScript(line, input.language) ||
            (['hi', 'ta'].includes(input.language) &&
              /[A-Z]/.test(line) &&
              line
                .split(/[\s+→=⇌-]+/u)
                .every((token) => /^\d*(?:[A-Z][a-z]?[0-9₀-₉]*)+$/u.test(token)))
        ) ||
        !answer.importantConcepts.length ||
        !answer.importantConcepts.every((line) => line.trim())
      ) {
        return unavailableAnswer(input.language);
      }

      if (photo) {
        if (!imageEvidence || (answer.textbookReference !== null && !reference.isAvailableInText))
          return unavailableAnswer(input.language);
        const reading = await ai.models.generateContent({
          model: config.geminiModel,
          contents: [
            READ_PHOTO_PROMPT +
              JSON.stringify({
                chapter: input.chapterName,
                question: input.questionText,
                answer,
                imageEvidence,
              }),
            photo,
          ],
          config: {
            responseMimeType: 'application/json',
            responseJsonSchema: {
              type: 'object',
              properties: { observed: { type: 'string' }, supported: { type: 'boolean' } },
              required: ['observed', 'supported'],
            },
          },
        });
        let proof;
        try {
          proof = z
            .object({ observed: z.string(), supported: z.literal(true) })
            .parse(JSON.parse(completeText(reading) ?? ''));
        } catch {
          return unavailableAnswer(input.language);
        }
        const textbookReference = photoReference(input.language, imageEvidence, proof.observed);
        return textbookReference
          ? { ...answer, textbookReference }
          : unavailableAnswer(input.language);
      }
      return { ...answer, ...reference };
    },

    async transcribeAudio(input) {
      if (!ai) {
        throw new MissingAiConfiguration();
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

      let transcript = completeText(response)?.trim() ?? '';
      if (!transcript || transcript.length > 1000) throw new Error('Invalid transcript length');

      const hindiWord = /\p{Script=Devanagari}+/gu;
      const words = input.language === 'hinglish' && transcript.match(hindiWord);
      if (words) {
        const repaired = await ai.models.generateContent({
          model: config.geminiModel,
          contents: buildTransliterationPrompt(words),
          config: {
            responseMimeType: 'application/json',
            responseJsonSchema: { type: 'array', items: { type: 'string' } },
          },
        });
        const roman = z
          .array(z.string().regex(/^[a-z]+$/i))
          .length(words.length)
          .parse(JSON.parse(completeText(repaired) ?? ''));
        let index = 0;
        transcript = transcript.replace(hindiWord, () => roman[index++]);
      }

      if (transcript.length > 1000 || !hasExpectedScript(transcript, input.language)) {
        throw new Error('Could not transcribe audio');
      }

      return { transcript, language: input.language };
    },

    async synthesizeSpeech({ text, language }) {
      try {
        if (!ai) throw new Error('TTS unavailable');
        const audioChunks: Buffer[] = [];
        for (const chunk of splitSpeechText(text)) {
          const response = await ai.models.generateContent({
            model: config.geminiTtsModel,
            contents: [speechPart(chunk, language)],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: config.ttsVoices[language],
                  },
                },
              },
            },
          });

          const candidate = response.candidates?.[0];
          if (candidate?.finishReason !== 'STOP') throw new Error('Incomplete speech');
          const audio = candidate.content?.parts?.find((part) => part.inlineData)?.inlineData;
          if (!audio?.data || !audio.mimeType) throw new Error('Empty speech audio');
          audioChunks.push(playableAudio(audio.data, audio.mimeType));
        }
        const mergedAudio =
          audioChunks.length === 1 ? audioChunks[0] : mergeSpeechAudio(audioChunks);
        return {
          audioBase64: mergedAudio.toString('base64'),
          mimeType: 'audio/wav',
          fallbackRecommended: false,
        };
      } catch (error) {
        const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : null;
        const reason = status === 429
          ? 'Speech generation is temporarily rate-limited; using device speech instead.'
          : 'Complete speech could not be prepared; using device speech instead.';
        return {
          audioBase64: null,
          mimeType: null,
          fallbackRecommended: true,
          reason,
        };
      }
    },

    async generateQuiz(input) {
      if (!ai) {
        throw new MissingAiConfiguration();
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

      const rawText = completeText(response);
      if (!rawText) {
        throw new Error('Empty quiz response from Gemini');
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        throw new InvalidQuizContent('json');
      }
      const validated = QuizSchema.safeParse(parsedJson);
      if (!validated.success) throw new InvalidQuizContent('schema');

      const answerMarker =
        /[✓✔✅]|\((?:correct|सही|சரி)\)|(?:correct answer|answer|सही उत्तर|सही जवाब|sahi jawab|சரியான விடை)\s*[:=]/iu;
      return validated.data.questions.map(({ chapterEvidence, ...item }) => {
        const visible = [item.question, ...item.options];
        if (!containsEvidence(input.chapterText, chapterEvidence))
          throw new InvalidQuizContent('evidence');
        if (
          !hasExpectedScript(item.question, input.language) ||
          !hasExpectedScript(item.explanation, input.language)
        )
          throw new InvalidQuizContent('language');
        if (containsInlineCitation([...visible, item.explanation]))
          throw new InvalidQuizContent('citation');
        if (visible.some((line) => answerMarker.test(line)))
          throw new InvalidQuizContent('answer-marker');
        return item;
      });
    },
  };
}
