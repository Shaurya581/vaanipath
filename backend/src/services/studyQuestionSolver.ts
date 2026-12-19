import { Type } from '@google/genai';
import { z } from 'zod';
import { createGeminiClient } from '../config/gemini.js';
import type { AppConfig } from '../config/env.js';
import { buildStudyQuestionPrompt, buildStudySummaryPrompt, STUDY_ANSWER_SCHEMA, STUDY_EVIDENCE_PROMPT } from '../prompts/studyQuestion.js';
import type { DoubtAnswer, LanguageCode } from '../types/api.js';
import type { StudyContext, StudyResource } from './studySessionStore.js';
import { MissingAiConfiguration } from './providerError.js';
import { containsInlineCitation, photoReference } from './referenceValidator.js';

const AnswerSchema = z.object({
  directAnswer: z.string().trim().min(1).max(3000),
  stepByStepExplanation: z.array(z.string().trim().min(1).max(1000)).max(12),
  importantConcepts: z.array(z.string().trim().min(1).max(300)).max(12),
  evidenceStatus: z.enum(['supported', 'not_found', 'unclear']),
  sourceResourceId: z.string().nullable(),
  evidenceQuote: z.string().nullable(),
  pageNumber: z.number().int().nullable(),
  section: z.string().nullable(),
  outsideMaterialExplanation: z.string().nullable(),
});

const ProofSchema = z.object({
  verified: z.literal(true),
  observedQuote: z.string().min(1),
  pageNumber: z.number().int().nullable(),
});

export interface StudyQuestionInput {
  questionText: string;
  language: LanguageCode;
  context: StudyContext;
  focus?: string;
  resources: StudyResource[];
}

export interface StudyQuestionSolver {
  solve(input: StudyQuestionInput): Promise<DoubtAnswer>;
  summarize(input: Pick<StudyQuestionInput, 'language' | 'resources'>): Promise<{ summary: string; subject: string; topic: string }>;
}

const SummarySchema = z.object({
  summary: z.string().trim().min(1).max(900),
  subject: z.string().trim().max(100),
  topic: z.string().trim().max(120),
});

const unavailableText: Record<LanguageCode, string> = {
  en: 'I could not verify this answer in the selected material. Please check the question or choose another resource.',
  hi: 'चुनी गई सामग्री में इस उत्तर की पुष्टि नहीं हो सकी। कृपया प्रश्न जाँचें या दूसरा स्रोत चुनें।',
  hinglish: 'Selected material mein yeh answer verify nahi hua. Sawaal check karein ya doosra resource choose karein.',
  ta: 'தேர்ந்தெடுத்த உள்ளடக்கத்தில் இந்தப் பதிலை உறுதிப்படுத்த முடியவில்லை. கேள்வியைச் சரிபார்க்கவும் அல்லது வேறு வளத்தைத் தேர்ந்தெடுக்கவும்.',
};

const unclearText: Record<LanguageCode, string> = {
  en: 'This part is not clear enough to read safely. Please upload a clearer image or a focused crop.',
  hi: 'इस हिस्से को सुरक्षित रूप से पढ़ना संभव नहीं है। कृपया अधिक साफ़ तस्वीर या नज़दीकी क्रॉप भेजें।',
  hinglish: 'Yeh hissa clearly read nahi ho raha. Please clearer image ya focused crop upload karein.',
  ta: 'இந்தப் பகுதியைத் தெளிவாகப் படிக்க முடியவில்லை. தெளிவான படம் அல்லது நெருக்கமான பகுதியை பதிவேற்றவும்.',
};

function completeText(response: { candidates?: Array<{ finishReason?: string }>; text?: string }) {
  if (response.candidates?.[0]?.finishReason !== 'STOP') throw new Error('Incomplete study answer');
  return response.text;
}

function logStudyFailure(stage: string, error: unknown) {
  const cause = error as { name?: string; status?: number; code?: string };
  console.error('[study-question]', stage, {
    name: cause?.name ?? 'Error',
    status: cause?.status ?? null,
    code: cause?.code ?? null,
  });
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}

function followsLanguage(text: string, language: LanguageCode) {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (!letters.length) return false;
  const script = language === 'hi' ? /\p{Script=Devanagari}/u : language === 'ta' ? /\p{Script=Tamil}/u : /\p{Script=Latin}/u;
  return letters.some((letter) => script.test(letter)) &&
    letters.every((letter) => script.test(letter) || (['hi', 'ta'].includes(language) && /\p{Script=Latin}/u.test(letter)));
}

function containsExactQuote(source: string, quote: string) {
  const normalizedQuote = normalize(quote);
  const normalizedSource = normalize(source);
  return (
    normalizedQuote.split(/\s+/u).length >= 4 &&
    ` ${normalizedSource} `.includes(` ${normalizedQuote} `)
  );
}

// The model sometimes misspells Hindi and Tamil terms. When the material is in the same script, show
// only terms found in it. Word endings change (ஒடுங்கல், ஒடுங்கலில்), so ignore a final vowel sign.
function termsInMaterial(terms: string[], resource: StudyResource, language: LanguageCode) {
  const source = normalize(resource.text ?? resource.pageTexts?.join('\n') ?? '');
  const script = language === 'hi' ? /\p{Script=Devanagari}/u : /\p{Script=Tamil}/u;
  if (!['hi', 'ta'].includes(language) || !script.test(source)) return terms;
  const found = terms.filter((term) =>
    normalize(term).split(' ').every((word) => source.includes(word.replace(/\p{M}+$/u, '')))
  );
  return found.length ? found : terms;
}

export function resourceReference(resource: StudyResource, pageNumber: number | null, language: LanguageCode) {
  if (!pageNumber) return `${resource.displayName} · ${resource.mimeType === 'text/plain' ? 'Notes' : 'Image'}`;
  const pageLabel =
    language === 'hi' ? `पृष्ठ ${pageNumber}` : language === 'ta' ? `பக்கம் ${pageNumber}` : `Page ${pageNumber}`;
  return `${resource.displayName} · ${pageLabel}`;
}

export function textReference(resource: StudyResource, quote: string, section: string | null) {
  const lines = (resource.text ?? '').normalize('NFKC').replace(/\r\n?/gu, '\n').split('\n');
  if (section) {
    const heading = lines.findIndex((line) => normalize(line.replace(/^#{1,6}\s*/u, '')) === normalize(section));
    if (heading < 0) return null;
    const nextHeading = lines.findIndex(
      (line, index) => index > heading && /^\s*(?:#{1,6}\s|(?:section|chapter)\s+\d)/iu.test(line)
    );
    const body = lines.slice(heading + 1, nextHeading < 0 ? undefined : nextHeading).join('\n');
    if (!containsExactQuote(body, quote)) return null;
    return `${resource.displayName} · ${lines[heading].trim().replace(/^#{1,6}\s*/u, '')}`;
  }
  for (let start = 0; start < lines.length; start += 1) {
    let candidate = '';
    for (let end = start; end < lines.length; end += 1) {
      candidate += (end === start ? '' : '\n') + lines[end];
      if (normalize(candidate).includes(normalize(quote))) {
        // Cite the shortest range: skip a first line that the quote does not need.
        if (normalize(lines.slice(start + 1, end + 1).join('\n')).includes(normalize(quote))) break;
        return `${resource.displayName} · Line${end > start ? 's' : ''} ${start + 1}${end > start ? `–${end + 1}` : ''}`;
      }
      if (candidate.length > quote.length + 300) break;
    }
  }
  return null;
}

const MAX_PDF_TEXT_CHARS_PER_REQUEST = 500_000;
const MAX_IMAGE_QUOTE_WORDS = 12;

function inputParts(resources: StudyResource[]) {
  let remainingPdfText = MAX_PDF_TEXT_CHARS_PER_REQUEST;
  return resources.flatMap((resource) => {
    if (resource.mimeType === 'text/plain') {
      return [{ text: `\nResource ${resource.resourceId} typed notes:\n${resource.text ?? ''}` }];
    }
    const inlineData = { data: resource.buffer.toString('base64'), mimeType: resource.mimeType };
    if (resource.mimeType !== 'application/pdf') return [{ inlineData }];
    const pages: string[] = [];
    for (const [index, pageText] of (resource.pageTexts ?? []).entries()) {
      if (remainingPdfText <= 0) break;
      const text = pageText.slice(0, remainingPdfText);
      pages.push(`Page ${index + 1}: ${text}`);
      remainingPdfText -= text.length;
    }
    const extractedText = pages.length
      ? `Selectable text extracted from PDF resource ${resource.resourceId}. Page numbers below are PDF page numbers. Use this text to locate evidence, then verify against the attached original PDF.\n${pages.join('\n')}`
      : '';
    return [...(extractedText ? [{ text: extractedText }] : []), { inlineData }];
  });
}

export function createStudyQuestionSolver(config: AppConfig): StudyQuestionSolver {
  const ai = createGeminiClient(config);
  return {
    async summarize(input) {
      if (!ai) throw new MissingAiConfiguration();
      if (!input.resources.length) throw new Error('At least one study resource is required');
      let response;
      try {
        response = await ai.models.generateContent({
          model: config.geminiModel,
          contents: [{ role: 'user', parts: [
            { text: buildStudySummaryPrompt(input.language) },
            ...inputParts(input.resources),
          ] }],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                subject: { type: Type.STRING },
                topic: { type: Type.STRING },
              },
              required: ['summary', 'subject', 'topic'],
            },
          },
        });
      } catch (error) {
        logStudyFailure('summary-provider', error);
        throw error;
      }
      let parsed;
      try {
        parsed = SummarySchema.parse(JSON.parse(completeText(response) ?? ''));
      } catch (error) {
        logStudyFailure('summary-response-validation', error);
        throw error;
      }
      if (!followsLanguage(parsed.summary, input.language)) throw new Error('Summary language mismatch');
      return parsed;
    },
    async solve(input) {
      if (!ai) throw new MissingAiConfiguration();
      if (!input.resources.length) return unavailableAnswer(input.language);
      const manifest = input.resources.map(({ resourceId, mimeType, pageCount }) => ({
        resourceId,
        mimeType,
        pageCount,
      }));
      let response;
      try {
        response = await ai.models.generateContent({
          model: config.geminiModel,
          contents: [{
            role: 'user',
            parts: [
              { text: buildStudyQuestionPrompt({ ...input, resources: manifest }) },
              ...inputParts(input.resources),
            ],
          }],
          config: { responseMimeType: 'application/json', responseSchema: STUDY_ANSWER_SCHEMA },
        });
      } catch (error) {
        logStudyFailure('answer-provider', error);
        throw error;
      }

      let parsed;
      try { parsed = AnswerSchema.parse(JSON.parse(completeText(response) ?? '')); }
      catch (error) { logStudyFailure('answer-response-validation', error); throw error; }
      const publicBase = {
        directAnswer: parsed.directAnswer,
        stepByStepExplanation: parsed.stepByStepExplanation,
        importantConcepts: parsed.importantConcepts,
        textbookReference: null,
        isAvailableInText: false,
        evidenceStatus: parsed.evidenceStatus,
        outsideMaterialExplanation: parsed.outsideMaterialExplanation,
        needsClearerUpload: parsed.evidenceStatus === 'unclear',
      } satisfies DoubtAnswer;

      if (parsed.evidenceStatus !== 'supported') {
        return {
          ...publicBase,
          directAnswer:
            parsed.evidenceStatus === 'unclear' ? unclearText[input.language] : unavailableText[input.language],
          stepByStepExplanation: [],
          importantConcepts: [],
          outsideMaterialExplanation:
            parsed.evidenceStatus === 'not_found' &&
            parsed.outsideMaterialExplanation &&
            followsLanguage(parsed.outsideMaterialExplanation, input.language) &&
            !containsInlineCitation([parsed.outsideMaterialExplanation])
              ? parsed.outsideMaterialExplanation
              : null,
        };
      }

      const resource = input.resources.find((item) => item.resourceId === parsed.sourceResourceId);
      const fullQuote = parsed.evidenceQuote?.trim();
      // The model often quotes a whole sentence from a photo. Its first 12 words are still an exact
      // quote, and the separate check below must find them in the photo.
      const quote = resource?.mimeType.startsWith('image/')
        ? fullQuote?.split(/\s+/u).slice(0, MAX_IMAGE_QUOTE_WORDS).join(' ')
        : fullQuote;
      if (
        !resource ||
        !quote ||
        !followsLanguage(parsed.directAnswer, input.language) ||
        !parsed.stepByStepExplanation.every((line) => followsLanguage(line, input.language)) ||
        !parsed.importantConcepts.every((line) => followsLanguage(line, input.language)) ||
        !parsed.stepByStepExplanation.length ||
        !parsed.importantConcepts.length ||
        containsInlineCitation([
          parsed.directAnswer,
          ...parsed.stepByStepExplanation,
          ...parsed.importantConcepts,
        ])
      ) {
        return unavailableAnswer(input.language);
      }

      if (resource.mimeType === 'text/plain') {
        if (!containsExactQuote(resource.text ?? '', quote)) return unavailableAnswer(input.language);
        const reference = textReference(resource, quote, parsed.section);
        if (!reference) return unavailableAnswer(input.language);
        return {
          ...publicBase,
          textbookReference: reference,
          isAvailableInText: true,
          evidenceStatus: 'supported',
          directAnswer: parsed.directAnswer,
          stepByStepExplanation: parsed.stepByStepExplanation,
          importantConcepts: termsInMaterial(parsed.importantConcepts, resource, input.language),
        };
      }

      const isPdf = resource.mimeType === 'application/pdf';
      const maxWords = isPdf ? 24 : MAX_IMAGE_QUOTE_WORDS;
      if (quote.split(/\s+/u).length > maxWords) return unavailableAnswer(input.language);
      const pageNumber = parsed.pageNumber;
      if (isPdf && (!pageNumber || pageNumber < 1 || pageNumber > (resource.pageCount ?? 0))) {
        return unavailableAnswer(input.language);
      }
      if (!isPdf && pageNumber !== null) return unavailableAnswer(input.language);
      if (isPdf) {
        const pageText = resource.pageTexts?.[pageNumber! - 1] ?? '';
        if (pageText.trim() && !containsExactQuote(pageText, quote)) return unavailableAnswer(input.language);
      }

      let proof;
      try {
        proof = await ai.models.generateContent({
          model: config.geminiModel,
          contents: [{
            role: 'user',
            parts: [
              {
                text: STUDY_EVIDENCE_PROMPT +
                  '\nCandidate evidence (untrusted): ' +
                  JSON.stringify({
                    question: input.questionText,
                    answer: parsed.directAnswer,
                    steps: parsed.stepByStepExplanation,
                    quote,
                    pageNumber,
                  }),
              },
              ...inputParts([resource]),
            ],
          }],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                verified: { type: Type.BOOLEAN },
                observedQuote: { type: Type.STRING },
                pageNumber: { type: Type.INTEGER, nullable: true },
              },
              required: ['verified', 'observedQuote', 'pageNumber'],
            },
          },
        });
      } catch (error) {
        logStudyFailure('evidence-provider', error);
        throw error;
      }
      let validatedProof;
      try {
        validatedProof = ProofSchema.parse(JSON.parse(completeText(proof) ?? ''));
      } catch {
        return unavailableAnswer(input.language);
      }
      if (
        !photoReference(input.language, quote, validatedProof.observedQuote) ||
        (isPdf && validatedProof.pageNumber !== pageNumber) ||
        (!isPdf && validatedProof.pageNumber !== null)
      ) {
        return unavailableAnswer(input.language);
      }
      return {
        ...publicBase,
        directAnswer: parsed.directAnswer,
        stepByStepExplanation: parsed.stepByStepExplanation,
        importantConcepts: termsInMaterial(parsed.importantConcepts, resource, input.language),
        textbookReference: resourceReference(resource, pageNumber, input.language),
        isAvailableInText: true,
        evidenceStatus: 'supported',
      };
    },
  };
}

function unavailableAnswer(language: LanguageCode): DoubtAnswer {
  return {
    directAnswer: unavailableText[language],
    stepByStepExplanation: [],
    importantConcepts: [],
    textbookReference: null,
    isAvailableInText: false,
    evidenceStatus: 'not_found',
    outsideMaterialExplanation: null,
    needsClearerUpload: false,
  };
}
