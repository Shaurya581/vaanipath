import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { createGeminiService } from '../services/geminiService.js';
import { InvalidQuizContent } from '../services/providerError.js';

function setup(...outputs: Array<string | { data: string; mimeType: string }>) {
  const requests: Request[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    requests.push(new Request(url, init));
    const output = outputs.shift();
    if (!output) return new Response(null, { status: 400 });
    const part = typeof output === 'string' ? { text: output } : { inlineData: output };
    return Response.json({
      candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [part] } }],
    });
  });
  const service = createGeminiService(loadEnv({ GEMINI_API_KEY: 'test-only' }));
  return { requests, service };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const audio = { audioBuffer: Buffer.from('fixture'), mimeType: 'audio/wav' };

describe('Gemini SDK requests', () => {
  it('sends inline audio and text to supported models and uses v1beta for TTS', async () => {
    const { requests, service } = setup('What is a leaf?', {
      data: 'AAABAA==',
      mimeType: 'audio/l16;rate=24000',
    });
    await service.transcribeAudio({ ...audio, language: 'en' });
    await service.synthesizeSpeech({ text: 'Hello!', language: 'en' });
    expect(requests.map((r) => new URL(r.url).pathname)).toEqual([
      '/v1beta/models/gemini-3.5-flash-lite:generateContent',
      '/v1beta/models/gemini-3.8-flash-tts:generateContent',
    ]);
    expect((await requests[0].json()).contents[0].parts[1].inlineData).toEqual({
      data: 'Zml4dHVyZQ==',
      mimeType: 'audio/wav',
    });
    expect((await requests[1].json()).generationConfig.responseModalities).toEqual(['AUDIO']);
  });

  it('uses each language voice mapping in the generated TTS request', async () => {
    const requests: Request[] = [];
    const wav = 'UklGRigAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQQAAAAAAAEA';
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      requests.push(new Request(url, init));
      return Response.json({
        candidates: [{
          finishReason: 'STOP',
          content: { role: 'model', parts: [{ inlineData: { data: wav, mimeType: 'audio/wav' } }] },
        }],
      });
    });
    const config = loadEnv({
      GEMINI_API_KEY: 'test-only',
      GEMINI_TTS_VOICE_EN: 'VoiceEnglish',
      GEMINI_TTS_VOICE_HI: 'VoiceHindi',
      GEMINI_TTS_VOICE_HINGLISH: 'VoiceHinglish',
      GEMINI_TTS_VOICE_TA: 'VoiceTamil',
    });
    const service = createGeminiService(config);

    for (const [language, voiceName] of [
      ['en', 'VoiceEnglish'],
      ['hi', 'VoiceHindi'],
      ['hinglish', 'VoiceHinglish'],
      ['ta', 'VoiceTamil'],
    ] as const) {
      await service.synthesizeSpeech({ text: 'One complete sentence.', language });
      const body = await requests.at(-1)?.json();
      expect(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe(voiceName);
    }
  });

  it('aborts a stalled provider request and returns a TTS fallback within 30s', async () => {
    vi.useFakeTimers();
    let aborted = false;
    vi.stubGlobal(
      'fetch',
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            aborted = true;
            reject(new Error('timeout'));
          });
        })
    );
    const service = createGeminiService(loadEnv({ GEMINI_API_KEY: 'test-only' }));
    const result = service.synthesizeSpeech({ text: 'Hello', language: 'en' });
    await vi.advanceTimersByTimeAsync(30_100);
    expect(aborted).toBe(true);
    await expect(result).resolves.toMatchObject({ fallbackRecommended: true, audioBase64: null });
  });

  it('returns a clear device-speech fallback when the TTS provider rate-limits a chunk', async () => {
    const sent = vi.fn(async () =>
      Response.json({ error: { code: 429, message: 'quota exceeded' } }, { status: 429 })
    );
    vi.stubGlobal('fetch', sent);
    const service = createGeminiService(loadEnv({ GEMINI_API_KEY: 'test-only' }));
    await expect(service.synthesizeSpeech({ text: 'வணக்கம்', language: 'ta' })).resolves.toMatchObject({
      fallbackRecommended: true,
      audioBase64: null,
      reason: expect.stringContaining('rate-limited'),
    });
    expect(sent).toHaveBeenCalledOnce();
  });
});

describe('a busy provider', () => {
  function replies(...statuses: number[]) {
    vi.useFakeTimers();
    const sent = vi.fn(async () => {
      const status = statuses.shift() ?? 200;
      return status === 200
        ? Response.json({
            candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'What is rain?' }] } }],
          })
        : Response.json({ error: { code: status, message: 'provider detail' } }, { status });
    });
    vi.stubGlobal('fetch', sent);
    const service = createGeminiService(loadEnv({ GEMINI_API_KEY: 'test-only' }));
    const result = service.transcribeAudio({ ...audio, language: 'en' }).then(
      ({ transcript }) => transcript,
      (error: { status?: number }) => error.status
    );
    return { sent, result };
  }

  it.each([[[503]], [[503, 503]], [[503, 503, 503, 503]]])('tries again after %j', async (statuses) => {
    const { sent, result } = replies(...statuses);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toBe('What is rain?');
    expect(sent).toHaveBeenCalledTimes(statuses.length + 1);
  });

  it('gives up after five tries', async () => {
    const { sent, result } = replies(503, 503, 503, 503, 503, 503);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(await result).toBe(503);
    expect(sent).toHaveBeenCalledTimes(5);
  });

  it('tries again after a slow busy reply, within the normal 25 seconds in total', async () => {
    vi.useFakeTimers();
    const paths: string[] = [];
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      paths.push(new URL(url).pathname);
      return new Promise<Response>((resolve, reject) => {
        if (paths.length === 1)
          setTimeout(() => resolve(Response.json({ error: { code: 503 } }, { status: 503 })), 4_000);
        // The second request hangs until the app stops it.
        else init.signal!.addEventListener('abort', () => reject(new DOMException('stop', 'AbortError')));
      });
    });
    const started = Date.now();
    let took = 0;
    const result = createGeminiService(loadEnv({ GEMINI_API_KEY: 'test-only' }))
      .transcribeAudio({ ...audio, language: 'en' })
      .catch((error: Error) => {
        took = Date.now() - started;
        return error.name;
      });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await result).toBe('AbortError');
    expect(took).toBe(25_000);
    expect(new Set(paths)).toEqual(new Set(['/v1beta/models/gemini-3.5-flash-lite:generateContent']));
    expect(paths).toHaveLength(2);
  });

  it.each([400, 403, 500])('never repeats a %i', async (status) => {
    const { sent, result } = replies(status);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toBe(status);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  const modelsAsked = (sent: ReturnType<typeof replies>['sent']) =>
    (sent.mock.calls as unknown as [string][]).map(([url]) => /models\/(.+):/.exec(url)?.[1]);

  it('asks the backup model once when the limit of the main model is used up', async () => {
    const { sent, result } = replies(429);
    expect(await result).toBe('What is rain?');
    expect(modelsAsked(sent)).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  });

  it('keeps using the backup model when it is busy', async () => {
    const { sent, result } = replies(429, 503);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toBe('What is rain?');
    expect(modelsAsked(sent)).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
  });

  it('reports the limit when both models are used up, without asking again', async () => {
    const { sent, result } = replies(429, 429, 429);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(await result).toBe(429);
    expect(sent).toHaveBeenCalledTimes(2);
  });
});

describe('speech recognition', () => {
  it('transliterates Hindi tokens in place without losing the English or Hindi part of Hinglish', async () => {
    const { service, requests } = setup(
      'Leaves में chlorophyll क्या करता है?',
      '["mein","kya","karta","hai"]'
    );
    await expect(service.transcribeAudio({ ...audio, language: 'hinglish' })).resolves.toEqual({
      transcript: 'Leaves mein chlorophyll kya karta hai?',
      language: 'hinglish',
    });
    expect((await requests[1].json()).contents[0].parts[0].text).toContain(
      '["में","क्या","करता","है"]'
    );
  });

  it('rejects truncated speech instead of returning a partial question', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        candidates: [
          {
            finishReason: 'MAX_TOKENS',
            content: { role: 'model', parts: [{ text: 'What is a' }] },
          },
        ],
      })
    );
    const service = createGeminiService(loadEnv({ GEMINI_API_KEY: 'test-only' }));
    await expect(service.transcribeAudio({ ...audio, language: 'en' })).rejects.toThrow();
  });

  it('never returns partial transliteration', async () => {
    const { service } = setup('Leaves क्या हैं?', '["kya"]');
    await expect(service.transcribeAudio({ ...audio, language: 'hinglish' })).rejects.toThrow();
  });

  it.each([
    ['ta', 'What is a plant?'],
    ['ta', 'பச்சை क्या'],
    ['en', 'क्या?'],
    ['hi', 'Kya hai?'],
    ['hinglish', 'என்ன?'],
    ['en', 'a'.repeat(1001)],
    ['ta', '???'],
  ] as const)('rejects wrong script or unsubmitable %s questions', async (language, answer) => {
    const { service } = setup(answer);
    await expect(service.transcribeAudio({ ...audio, language })).rejects.toThrow();
  });

  it.each([
    ['ta', 'chlorophyll என்றால் என்ன?'],
    ['hi', 'chlorophyll क्या है?'],
    ['hinglish', 'chlorophyll kya hai?'],
    ['en', 'a'.repeat(1000)],
  ] as const)('retains valid %s questions for editing', async (language, transcript) => {
    const { service } = setup(transcript);
    await expect(service.transcribeAudio({ ...audio, language })).resolves.toEqual({
      transcript,
      language,
    });
  });
});

describe('speech output', () => {
  const wav = 'UklGRigAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQQAAAAAAAEA';

  it.each(['en', 'hi', 'hinglish', 'ta'] as const)(
    'splits long %s answers without losing text and merges every complete audio chunk',
    async (language) => {
    const sentence = {
      en: 'Here is one complete explanation with its important details. ',
      hi: 'हर चरण को ध्यान से समझें और उसके सभी महत्वपूर्ण विवरण देखें। ',
      hinglish: 'Har step ko dhyaan se samjhein aur uski important details dekhein. ',
      ta: 'ஒவ்வொரு படியையும் கவனமாகப் புரிந்து அதன் முக்கிய விவரங்களையும் பாருங்கள். ',
    }[language];
    const text = sentence.repeat(60);
    const { service, requests } = setup(...Array.from({ length: 3 }, () => ({
      data: wav,
      mimeType: 'audio/wav',
    })));

    const result = await service.synthesizeSpeech({ text, language });
    expect(result.fallbackRecommended).toBe(false);
    expect(requests.length).toBeGreaterThan(1);
    const submitted = await Promise.all(requests.map(async (request) => {
      const body = await request.json();
      return body.contents[0].parts[0].text as string;
    }));
    expect(submitted.join('').replace(/\s+/gu, ' ').trim()).toBe(
      text.replace(/\s+/gu, ' ').trim(),
    );
    const merged = Buffer.from(result.audioBase64!, 'base64');
    expect(merged.subarray(0, 4).toString()).toBe('RIFF');
    expect(merged.readUInt32LE(40)).toBe(requests.length * 4);
    expect(merged.length).toBe(44 + requests.length * 4);
    },
  );

  it.each([
    ['en', 'Green', 'English'],
    ['hi', 'हरा', 'Hindi'],
    ['ta', 'பச்சை', 'Tamil'],
    ['hinglish', 'Leaves green kyun hain?', 'Hinglish'],
  ] as const)(
    'keeps %s pronunciation guidance separate from spoken words and preserves valid WAV',
    async (language, text, name) => {
      const { service, requests } = setup({ data: wav, mimeType: 'audio/wav' });
      expect(await service.synthesizeSpeech({ text, language })).toEqual({
        audioBase64: wav,
        mimeType: 'audio/wav',
        fallbackRecommended: false,
      });
      const body = await requests[0].json();
      expect(body.contents).toEqual([
        {
          role: 'user',
          parts: [{ text, speechMetadata: { style: expect.stringContaining(name) } }],
        },
      ]);
      expect(body.generationConfig.speechConfig).toEqual({
        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
      });
      expect(body.generationConfig).not.toHaveProperty('speechMetadata');
      const part = body.contents[0].parts[0];
      expect(part.text).toBe(text);
      expect(part.speechMetadata?.style).toContain(name);
    }
  );

  it('wraps 16-bit PCM at the declared rate with an accurate WAV header', async () => {
    const { service } = setup({ data: 'AAABAA==', mimeType: 'audio/L16;codec=pcm;rate=16000' });
    await expect(service.synthesizeSpeech({ text: 'Hello', language: 'en' })).resolves.toEqual({
      audioBase64: wav,
      mimeType: 'audio/wav',
      fallbackRecommended: false,
    });
  });

  it.each([
    ['audio/pcm;bits=8', 'AAABAA=='],
    ['audio/l16;codec=mp3', 'AAABAA=='],
    ['audio/pcm;rate=24000;rate=16000', 'AAABAA=='],
    ['audio/pcm;rate', 'AAABAA=='],
    ['audio/l16', 'AA=='],
    ['audio/pcm;rate=invalid', 'AAABAA=='],
    ['audio/wav', 'AAABAA=='],
    ['audio/wav', wav.slice(0, -4)],
    ['text/html', 'AAABAA=='],
    ['audio/pcm', 'AAABAA==???'],
  ])('falls back for malformed or unsupported %s', async (mimeType, data) => {
    const { service } = setup({ mimeType, data });
    await expect(
      service.synthesizeSpeech({ text: 'Hello', language: 'en' })
    ).resolves.toMatchObject({
      audioBase64: null,
      mimeType: null,
      fallbackRecommended: true,
    });
  });
});

describe('section evidence and availability', () => {
  const chapterText =
    'Section 1.1 Mode of Nutrition: Plants are autotrophs.\n\nSection 1.2 Photosynthesis: Leaves capture energy from sunlight.';
  const input = {
    questionText: 'How do leaves get energy?',
    chapterText,
    chapterName: 'Nutrition in Plants',
    language: 'en',
  } as const;
  const result = {
    directAnswer: 'Leaves capture sunlight.',
    stepByStepExplanation: ['Chlorophyll captures sunlight.'],
    importantConcepts: ['Sunlight'],
    textbookReference: '1.2',
    isAvailableInText: true,
    chapterEvidence: 'Leaves capture energy from sunlight.',
    imageEvidence: null,
  };
  const unavailable = {
    textbookReference: null,
    isAvailableInText: false,
    importantConcepts: [],
    stepByStepExplanation: [],
  };

  it.each([
    { textbookReference: 'Section 1.2 page 999' },
    { textbookReference: 'Leaves capture fictional energy' },
    { textbookReference: 'Section 1.2: Made Up' },
    { textbookReference: null },
    { textbookReference: 'Section 1' },
    { textbookReference: 'Section 1.1' },
    { chapterEvidence: 'Leaves' },
    { chapterEvidence: null },
    { chapterEvidence: 'Leaves capture cosmic energy.' },
    { directAnswer: 'See page 999.' },
    { isAvailableInText: false },
    { importantConcepts: ['Page no. 999'] },
    { stepByStepExplanation: ['See paragraph number 4.'] },
    { stepByStepExplanation: ['पत्तियाँ धूप ग्रहण करती हैं।'] },
  ])('discards unsupported explanations for %j', async (changes) => {
    const { service } = setup(JSON.stringify({ ...result, ...changes }));
    const answer = await service.solveDoubt(input);
    expect(answer).toMatchObject(unavailable);
    expect(answer.directAnswer).toMatch(/cannot verify/i);
  });

  it.each([
    ['en', 'Section 1.2: Photosynthesis', 'Leaves capture sunlight.', /cannot verify/i],
    ['hi', 'अनुभाग 1.2', 'पत्तियाँ धूप ग्रहण करती हैं।', /पुष्टि/],
    ['ta', 'பகுதி 1.2', 'இலைகள் சூரிய ஒளியைப் பெறுகின்றன.', /உறுதி/],
    ['hinglish', 'Section 1.2: Photosynthesis', 'Leaves sunlight leti hain.', /nahi/],
  ] as const)(
    'builds %s references from trusted section IDs and localizes unavailability',
    async (language, label, directAnswer, missing) => {
      const { service } = setup(
        JSON.stringify({ ...result, directAnswer, stepByStepExplanation: [directAnswer] }),
        JSON.stringify({ ...result, isAvailableInText: false })
      );
      const answer = await service.solveDoubt({ ...input, language });
      expect(answer).toMatchObject({
        textbookReference: label,
        isAvailableInText: true,
        directAnswer,
      });
      expect(answer).not.toHaveProperty('chapterEvidence');
      expect((await service.solveDoubt({ ...input, language })).directAnswer).toMatch(missing);
    }
  );

  it.each(['பகுதி 1.2', 'अनुभाग 1.2', 'Section 1.2: Photosynthesis'])(
    'accepts exact section label %s',
    async (textbookReference) => {
      const { service } = setup(JSON.stringify({ ...result, textbookReference }));
      expect((await service.solveDoubt(input)).textbookReference).toBe(
        'Section 1.2: Photosynthesis'
      );
    }
  );

  const photo = { ...input, imageBuffer: Buffer.from('fixture'), imageMimeType: 'image/png' };
  it.each([
    ['hi', 'पत्तियाँ भोजन बनाती हैं।'],
    ['ta', 'இலைகள் உணவு தயாரிக்கின்றன.'],
  ] as const)('allows formulas in %s explanations', async (language, directAnswer) => {
    const { service } = setup(
      JSON.stringify({
        ...result,
        directAnswer,
        stepByStepExplanation: [directAnswer, '6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂'],
      })
    );
    expect((await service.solveDoubt({ ...input, language })).isAvailableInText).toBe(true);
  });
  it('allows ordinary prose while rejecting citation claims', async () => {
    for (const [line, ok] of [
      ['Section 1 shows the first leaf. Part 2 shows its stem.', true],
      ['See Section 999 for details.', false],
      ['Plants make food (Section 999).', false],
      ['Section 999 states that plants make food.', false],
      ['See Sections 999 and 1000.', false],
    ] as const) {
      const { service } = setup(JSON.stringify({ ...result, directAnswer: line }));
      expect((await service.solveDoubt(input)).isAvailableInText).toBe(ok);
    }
  });
  const visible = 'Solar energy';
  const proof = (observed: string, supported = true) => JSON.stringify({ observed, supported });
  it('checks diagram labels independently without imposing summary wording', async () => {
    const { service, requests } = setup(
      JSON.stringify({
        ...result,
        textbookReference: null,
        chapterEvidence: null,
        imageEvidence: visible,
      }),
      proof('Leaf → Solar energy')
    );
    expect(await service.solveDoubt(photo)).toMatchObject({
      isAvailableInText: true,
      textbookReference: 'Uploaded textbook photo',
    });
    const check = (await requests[1].json()).contents[0].parts;
    expect(check[0].text).toContain('"imageEvidence":"Solar energy"');
    expect(check[0].text).not.toContain(chapterText);
    expect(check[1].inlineData).toEqual({ data: 'Zml4dHVyZQ==', mimeType: 'image/png' });
  });
  it('asks the photo proof pass for a short supporting excerpt and keeps its strict checks', async () => {
    const visible = 'Chlorophyll helps leaves capture sunlight energy';
    const { service, requests } = setup(
      JSON.stringify({
        ...result,
        textbookReference: null,
        chapterEvidence: null,
        imageEvidence: visible,
      }),
      proof('Chlorophyll helps leaves capture sunlight energy')
    );

    const answer = await service.solveDoubt(photo);
    const answerPrompt = (await requests[0].json()).contents[0].parts[0].text as string;
    const proofPrompt = (await requests[1].json()).contents[0].parts[0].text as string;

    expect(answer).toMatchObject({
      isAvailableInText: true,
      textbookReference: 'Uploaded textbook photo',
    });
    expect(answerPrompt).toContain('at most 12 words');
    expect(proofPrompt).toContain('Do not transcribe the full page');
    expect(proofPrompt).toContain('at most 12 words');
    expect(proofPrompt).toContain('supports every factual claim');
    expect(proofPrompt).toContain(`"imageEvidence":"${visible}"`);
  });
  it.each([
    [null, proof(visible), null],
    [visible, proof('unrelated'), null],
    [visible, proof(visible, false), null],
    [visible, proof(visible), 'Page 999'],
    ['a', proof('a'), null],
  ])(
    'fails closed for unsupported photo evidence %#',
    async (imageEvidence, verification, textbookReference) => {
      const { service } = setup(
        JSON.stringify({ ...result, textbookReference, imageEvidence }),
        verification!
      );
      expect(await service.solveDoubt(photo)).toMatchObject(unavailable);
    }
  );
});

describe('generated quiz evidence', () => {
  const input = {
    chapterText:
      'Section 1.1 Leaves: Leaves use sunlight to make food. Plants absorb water through roots. Stomata are pores on leaves.',
    chapterName: 'Leaves',
    language: 'en' as const,
  };
  const questions = [
    ['What do leaves use to make food?', 'Sunlight', 'Leaves use sunlight to make food.'],
    ['Which part absorbs water?', 'Roots', 'Plants absorb water through roots.'],
    ['What are stomata?', 'Pores', 'Stomata are pores on leaves.'],
  ].map(([question, answer, chapterEvidence], i) => ({
    id: String(i),
    question,
    options: [answer, 'Sand', 'Ice', 'Insects'],
    correctIndex: 0,
    explanation: chapterEvidence,
    chapterEvidence,
  }));
  it('checks source quotes and strips private evidence', async () => {
    const { service } = setup(JSON.stringify({ questions }));
    const result = await service.generateQuiz(input);
    expect(result).toHaveLength(3);
    expect(result[0]).not.toHaveProperty('chapterEvidence');
  });
  it.each([
    { chapterEvidence: 'A quote that never appeared.' },
    { explanation: 'See page 123.' },
    { question: 'இலைகள் என்ன செய்கின்றன?' },
    { question: 'What do leaves use? Correct answer: Sunlight' },
    { options: ['Sunlight (correct)', 'Sand', 'Ice', 'Insects'] },
  ])('rejects unsafe provider quiz fields %j', async (changes) => {
    const { service } = setup(
      JSON.stringify({ questions: [{ ...questions[0], ...changes }, ...questions.slice(1)] })
    );
    await expect(service.generateQuiz(input)).rejects.toThrow();
  });
  it('still rejects a concept label quoted as evidence and names the failed rule', async () => {
    const { service } = setup(
      JSON.stringify({
        questions: [{ ...questions[0], chapterEvidence: 'चाल (Speed)' }, ...questions.slice(1)],
      })
    );
    const failure = await service
      .generateQuiz({ ...input, chapterText: input.chapterText + '\nचाल (Speed)' })
      .catch((error) => error);
    expect(failure).toBeInstanceOf(InvalidQuizContent);
    expect(failure.rule).toBe('evidence');
  });
  it('reports malformed quiz JSON as invalid content', async () => {
    const { service } = setup('{"questions": [');
    await expect(service.generateQuiz(input)).rejects.toBeInstanceOf(InvalidQuizContent);
  });
});
