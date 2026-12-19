import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createStudyQuestionSolver } from '../services/studyQuestionSolver.js';
import type { StudyResource } from '../services/studySessionStore.js';

const supported = (changes: Record<string, unknown> = {}) =>
  JSON.stringify({
    directAnswer: 'Chlorophyll captures the energy of sunlight.',
    stepByStepExplanation: ['The notes name chlorophyll.', 'They say it captures sunlight energy.'],
    importantConcepts: ['Chlorophyll'],
    evidenceStatus: 'supported',
    sourceResourceId: 'resource-1',
    evidenceQuote: 'chlorophyll in green leaves captures the energy of sunlight',
    pageNumber: null,
    section: null,
    outsideMaterialExplanation: null,
    ...changes,
  });

function setup(...outputs: string[]) {
  const requests: Request[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    requests.push(new Request(url, init));
    const output = outputs.shift();
    if (!output) return new Response(null, { status: 400 });
    return Response.json({
      candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: output }] } }],
    });
  });
  const solver = createStudyQuestionSolver(loadEnv({ GEMINI_API_KEY: 'test-only' }));
  return { solver, requests };
}

function resource(overrides: Partial<StudyResource> = {}): StudyResource {
  return {
    resourceId: 'resource-1',
    displayName: 'notes.txt',
    mimeType: 'text/plain',
    sizeBytes: 80,
    pageCount: null,
    buffer: Buffer.from('Chlorophyll in green leaves captures the energy of sunlight.'),
    text: 'Chlorophyll in green leaves captures the energy of sunlight.',
    status: 'ready',
    createdAt: new Date(0).toISOString(),
    ...overrides,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('study resource grounding', () => {
  it('summarizes selected notes and identifies their subject and topic', async () => {
    const { solver, requests } = setup(JSON.stringify({
      summary: 'The notes explain how chlorophyll captures light for photosynthesis.',
      subject: 'Biology',
      topic: 'Photosynthesis',
    }));
    await expect(solver.summarize({ language: 'en', resources: [resource()] })).resolves.toEqual({
      summary: 'The notes explain how chlorophyll captures light for photosynthesis.',
      subject: 'Biology',
      topic: 'Photosynthesis',
    });
    const request = JSON.parse(await requests[0].text());
    expect(request.contents[0].parts[0].text).toContain('Summarize the selected educational resources');
    expect(request.contents[0].parts[1].text).toContain('Chlorophyll in green leaves');
  });

  it.each([
    ['en', 'Chlorophyll catches sunlight energy.', 'The notes name chlorophyll.', 'Chlorophyll'],
    ['hi', 'क्लोरोफिल सूर्य के प्रकाश की ऊर्जा पकड़ता है।', 'नोट्स में क्लोरोफिल का नाम है।', 'क्लोरोफिल'],
    ['hinglish', 'Chlorophyll sunlight ki energy leta hai.', 'Notes mein chlorophyll ka naam hai.', 'Chlorophyll'],
    ['ta', 'குளோரோபில் சூரிய ஒளியின் ஆற்றலைப் பிடிக்கிறது.', 'குறிப்பில் குளோரோபில் குறிப்பிடப்பட்டுள்ளது.', 'குளோரோபில்'],
  ] as const)('returns supported explanations in %s', async (language, directAnswer, step, concept) => {
    const { solver } = setup(
      supported({ directAnswer, stepByStepExplanation: [step], importantConcepts: [concept] })
    );
    const answer = await solver.solve({
      questionText: 'What does chlorophyll capture?',
      language,
      context: {},
      resources: [resource()],
    });
    expect(answer).toMatchObject({ isAvailableInText: true, evidenceStatus: 'supported' });
    expect(answer.directAnswer).toBe(directAnswer);
  });

  it('grounds typed notes with an exact quote and derives a line reference', async () => {
    const { solver } = setup(supported());
    await expect(
      solver.solve({
        questionText: 'What does chlorophyll capture?',
        language: 'en',
        context: { subject: 'Biology' },
        resources: [resource()],
      })
    ).resolves.toMatchObject({
      isAvailableInText: true,
      textbookReference: 'notes.txt · Line 1',
      evidenceStatus: 'supported',
    });
  });

  it('verifies scanned PDF page citations independently and sends the PDF as PDF', async () => {
    const pdf = resource({
      displayName: 'biology.pdf',
      mimeType: 'application/pdf',
      pageCount: 2,
      pageTexts: ['', 'Chlorophyll in green leaves captures the energy of sunlight.'],
      buffer: Buffer.from('%PDF sample'),
      text: undefined,
    });
    const { solver, requests } = setup(
      supported({ pageNumber: 2 }),
      JSON.stringify({
        verified: true,
        observedQuote: 'chlorophyll in green leaves captures the energy of sunlight',
        pageNumber: 2,
      })
    );
    const answer = await solver.solve({
      questionText: 'What captures sunlight?',
      language: 'en',
      context: {},
      resources: [pdf],
    });
    expect(answer).toMatchObject({
      isAvailableInText: true,
      textbookReference: 'biology.pdf · Page 2',
    });
    const firstRequest = (await requests[0].json()) as { contents: Array<{ parts?: Array<{ text?: string; inlineData?: { mimeType: string } }> }> };
    const proofRequest = (await requests[1].json()) as { contents: Array<{ parts?: Array<{ text?: string; inlineData?: { mimeType: string } }> }> };
    const firstParts = firstRequest.contents.flatMap((content) => content.parts ?? []);
    const proofParts = proofRequest.contents.flatMap((content) => content.parts ?? []);
    expect(firstParts.find((part) => part.inlineData)?.inlineData?.mimeType).toBe('application/pdf');
    expect(proofParts.find((part) => part.inlineData)?.inlineData?.mimeType).toBe('application/pdf');
    expect(firstParts.find((part) => part.text?.includes('Selectable text extracted'))?.text).toContain(
      'Page 2: Chlorophyll in green leaves captures the energy of sunlight.'
    );
  });

  it('rejects an invented PDF page and does not run proof on a mismatched locator', async () => {
    const pdf = resource({ mimeType: 'application/pdf', pageCount: 2, text: undefined, pageTexts: ['', ''] });
    const { solver, requests } = setup(supported({ pageNumber: 3 }));
    const answer = await solver.solve({
      questionText: 'What captures sunlight?',
      language: 'en',
      context: {},
      resources: [pdf],
    });
    expect(answer.isAvailableInText).toBe(false);
    expect(answer.textbookReference).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it('fails closed when image proof does not match its exact quote', async () => {
    const photo = resource({
      displayName: 'handwritten.jpg',
      mimeType: 'image/jpeg',
      text: undefined,
      buffer: Buffer.from('photo'),
    });
    const { solver } = setup(
      supported({ evidenceQuote: 'Chlorophyll captures sunlight energy' }),
      JSON.stringify({ verified: true, observedQuote: 'different words', pageNumber: null })
    );
    const answer = await solver.solve({
      questionText: 'What does this handwritten note say?',
      language: 'en',
      context: {},
      resources: [photo],
    });
    expect(answer).toMatchObject({ isAvailableInText: false, textbookReference: null });
  });

  it.each([
    ['handwritten notes', 'handwriting.jpg', 'image/jpeg'],
    ['a printed textbook page', 'textbook.jpg', 'image/jpeg'],
    ['a lecture screenshot', 'lecture.png', 'image/png'],
    ['a labelled diagram', 'diagram.png', 'image/png'],
    ['a chart and table screenshot', 'table.png', 'image/png'],
    ['a mathematical equation photo', 'equation.jpg', 'image/jpeg'],
  ] as const)('grounds %s with the matching visual evidence check', async (_kind, name, mimeType) => {
    const visual = resource({
      displayName: name,
      mimeType,
      text: undefined,
      buffer: Buffer.from('test image bytes'),
    });
    const { solver, requests } = setup(
      supported(),
      JSON.stringify({
        verified: true,
        observedQuote: 'chlorophyll in green leaves captures the energy of sunlight',
        pageNumber: null,
      })
    );

    const answer = await solver.solve({
      questionText: 'What does the note say about chlorophyll?',
      language: 'en',
      context: {},
      resources: [visual],
    });

    expect(answer).toMatchObject({
      isAvailableInText: true,
      textbookReference: `${name} · Image`,
    });
    const payload = (await requests[0].json()) as { contents: Array<{ parts: Array<{ inlineData?: { mimeType: string } }> }> };
    expect(payload.contents.flatMap((content) => content.parts).find((part) => part.inlineData)?.inlineData?.mimeType).toBe(mimeType);
  });

  it.each([
    ['confirms', true, 'Evaporation is when this warm water turns into an invisible gas called water vapour.'],
    ['does not see', false, 'Evaporation is when cold water turns into ice.'],
  ] as const)('shortens a long photo quote to 12 words and still needs a check that %s it', async (_name, accepted, observedQuote) => {
    const photo = resource({ mimeType: 'image/png', text: undefined, displayName: 'photo.png' });
    const { solver, requests } = setup(
      supported({
        evidenceQuote: 'Evaporation is when this warm water turns into an invisible gas called water vapour.',
      }),
      JSON.stringify({ verified: true, observedQuote, pageNumber: null })
    );
    const answer = await solver.solve({
      questionText: 'What is evaporation?',
      language: 'en',
      context: {},
      resources: [photo],
    });
    expect(requests).toHaveLength(2);
    const proof = JSON.parse(await requests[1].text()).contents[0].parts[0].text;
    expect(proof).toContain('"quote":"Evaporation is when this warm water turns into an invisible gas called"');
    expect(answer.isAvailableInText).toBe(accepted);
  });

  const tamil = 'ஆவியாதலில் சூடான நீர் நீராவியாக மாறுகிறது. ஒடுங்கலில் நீராவி குளிர்ந்து நீர்த்துளிகளாக மாறுகிறது.';
  it.each([
    ['drops a misspelled term', tamil, ['ஆவியாதல்', 'ஒடுதல்', 'ஒடுங்கல்'], ['ஆவியாதல்', 'ஒடுங்கல்']],
    ['keeps the terms when none can be checked', tamil, ['மேகம்'], ['மேகம்']],
    ['keeps translated terms for English notes', 'Evaporation turns warm water into water vapour.', ['ஆவியாதல்'], ['ஆவியாதல்']],
  ])('%s', async (_name, text, importantConcepts, shown) => {
    const { solver } = setup(
      supported({
        directAnswer: 'நீர் நீராவியாக மாறுகிறது.',
        stepByStepExplanation: ['சூடான நீர் மேலே செல்கிறது.'],
        importantConcepts,
        evidenceQuote: text.split('.')[0],
      })
    );
    const answer = await solver.solve({
      questionText: 'ஆவியாதல் என்றால் என்ன?',
      language: 'ta',
      context: {},
      resources: [resource({ text, buffer: Buffer.from(text) })],
    });
    expect(answer.isAvailableInText).toBe(true);
    expect(answer.importantConcepts).toEqual(shown);
  });

  it('keeps an outside-material explanation separate when the answer is absent', async () => {
    const { solver } = setup(
      supported({
        evidenceStatus: 'not_found',
        sourceResourceId: null,
        evidenceQuote: null,
        directAnswer: 'This answer is not supported by the notes.',
        stepByStepExplanation: [],
        importantConcepts: [],
        outsideMaterialExplanation: 'In general, the concept is described in other sources.',
      })
    );
    const answer = await solver.solve({
      questionText: 'What is the broader concept?',
      language: 'en',
      context: {},
      resources: [resource()],
    });
    expect(answer).toMatchObject({
      isAvailableInText: false,
      textbookReference: null,
      outsideMaterialExplanation: 'In general, the concept is described in other sources.',
    });
  });

  it('asks for a clearer upload when the model marks handwriting as unclear', async () => {
    const { solver } = setup(
      supported({
        evidenceStatus: 'unclear',
        sourceResourceId: null,
        evidenceQuote: null,
        directAnswer: 'This line is hard to read.',
        stepByStepExplanation: [],
        importantConcepts: [],
      })
    );
    const answer = await solver.solve({
      questionText: 'What is written here?',
      language: 'ta',
      context: {},
      resources: [resource()],
    });
    expect(answer).toMatchObject({
      isAvailableInText: false,
      needsClearerUpload: true,
      textbookReference: null,
    });
    expect(answer.directAnswer).toContain('தெளிவான படம்');
  });
});
