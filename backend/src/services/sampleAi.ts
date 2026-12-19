// Deterministic answers for the local demo. Every sentence shown is copied from the student's own
// material. No AI provider is involved, so the same notes always give the same result.
import type { LanguageCode, QuizQuestionFull } from '../types/api.js';
import type { GeminiService, TtsResult } from './geminiService.js';
import type { LocalVoice } from './localVoice.js';
import { everyVersion, hasRecording, inLanguage, sampleRecording } from './sampleRecordings.js';
import { InvalidQuizContent, MissingAiConfiguration } from './providerError.js';
import {
  resourceReference,
  textReference,
  type StudyQuestionSolver,
} from './studyQuestionSolver.js';
import type { StudyResource } from './studySessionStore.js';

type ReadImage = (image: Buffer) => Promise<{ text: string } | null>;
interface Sentence {
  text: string;
  resource: StudyResource;
  page: number | null;
}

const LOCALE: Record<LanguageCode, string> = { en: 'en', hi: 'hi', hinglish: 'en', ta: 'ta' };
const MAX_SENTENCE_WORDS = 45;
const BLANK = '_____';

const NOT_FOUND: Record<LanguageCode, string> = {
  en: 'I could not find this in your material. Demo mode matches the words in your notes, so try asking with words that appear there.',
  hi: 'यह आपकी सामग्री में नहीं मिला। डेमो मोड आपके नोट्स के शब्द मिलाता है, इसलिए उन्हीं शब्दों में पूछकर देखें।',
  hinglish:
    'Yeh aapke material mein nahi mila. Demo mode aapke notes ke words match karta hai, isliye unhi words mein pooch kar dekhein.',
  ta: 'இது உங்கள் உள்ளடக்கத்தில் கிடைக்கவில்லை. மாதிரி முறை உங்கள் குறிப்புகளில் உள்ள சொற்களைப் பொருத்துகிறது; அந்தச் சொற்களைப் பயன்படுத்திக் கேளுங்கள்.',
};
const NO_TEXT: Record<LanguageCode, string> = {
  en: 'Demo mode cannot read text in this file. Use the sample notes, a PDF with selectable text, or paste your notes.',
  hi: 'डेमो मोड इस फ़ाइल का टेक्स्ट नहीं पढ़ सकता। नमूना नोट्स या टेक्स्ट वाली PDF इस्तेमाल करें, या अपने नोट्स पेस्ट करें।',
  hinglish:
    'Demo mode is file ka text nahi padh sakta. Sample notes ya text wali PDF use karein, ya apne notes paste karein.',
  ta: 'மாதிரி முறையால் இந்தக் கோப்பின் உரையைப் படிக்க முடியவில்லை. மாதிரிக் குறிப்புகள் அல்லது உரை உள்ள PDF-ஐப் பயன்படுத்துங்கள், அல்லது குறிப்புகளை ஒட்டுங்கள்.',
};
const FILL_BLANK: Record<LanguageCode, string> = {
  en: 'Fill in the blank',
  hi: 'खाली जगह भरें',
  hinglish: 'Khaali jagah bharein',
  ta: 'கோடிட்ட இடத்தை நிரப்புக',
};
const SPARE_OPTIONS: Record<LanguageCode, string[]> = {
  en: ['music', 'engine', 'magnet'],
  hi: ['संगीत', 'इंजन', 'चुंबक'],
  hinglish: ['sangeet', 'engine', 'chumbak'],
  ta: ['இசை', 'இயந்திரம்', 'காந்தம்'],
};

// Words that carry no topic: question words, helpers and requests such as "explain this page".
const COMMON = new Set(
  `a an the is are was were be been do does did how what why when where who which whose can could would
  should will shall may might i you we they he she it its this that these those of in on at to for from
  by with about and or but not as me my our your their them please tell explain describe summarize
  summarise summary give show mean means meaning define work works happen happens page pages notes note
  topic material there into than then some has have had so if also very many much more most called
  together again become becomes between around each every other same
  kya kyu kyun kyon kaise kab kahan kaun hai hain tha the thi ho hota hoti hote ka ki ke ko se mein par aur
  ya yeh ye woh wo us ek bhi hi toh ne liye mujhe matlab samjhao samjhaiye batao bataiye karo karta karti
  karte jata jati jate jaata jaati jaate kehte jise ise tab jab
  क्या क्यों कैसे कब कहाँ कहां कौन किस है हैं था थे थी हो होता होती होते का की के को से में पर और या यह ये वह वे
  इस उस इसे उसे जिसे एक भी ही तो ने लिए मुझे हमें मतलब समझाइए समझाएं समझाएँ समझाओ बताइए बताएं बताएँ बताओ पेज
  नोट्स विषय सामग्री सारांश करता करती करते जाता जाती जाते कहते तब जब
  என்ன ஏன் எப்படி எப்போது எங்கே யார் எது என்றால் இது அது இந்த அந்த இதுவே ஒரு மற்றும் அல்லது பற்றி விளக்கு
  விளக்கவும் விளக்குங்கள் சொல்லுங்கள் சுருக்கம் பக்கம் குறிப்புகள் உள்ள மீது ஆகியவற்றுக்கு இடையே`
    .split(/\s+/u)
    .filter(Boolean)
);

const key = (word: string) => word.normalize('NFKC').toLowerCase();

function contentWords(text: string, language: LanguageCode): string[] {
  const seen = new Set<string>();
  return [...new Intl.Segmenter(LOCALE[language], { granularity: 'word' }).segment(text)]
    .filter(({ segment, isWordLike }) => {
      const word = key(segment);
      if (!isWordLike || word.length < 3 || COMMON.has(word) || seen.has(word)) return false;
      seen.add(word);
      return /\p{L}/u.test(word);
    })
    .map(({ segment }) => segment);
}

// Treats "cloud" and "clouds", or Hindi and Tamil endings, as one word.
function sameWord(left: string, right: string): boolean {
  const [a, b] = [key(left), key(right)];
  if (a === b) return true;
  const latin = /^\p{Script=Latin}/u.test(a);
  const shorter = Math.min(a.length, b.length);
  const needed = latin ? Math.max(4, Math.ceil(shorter * 0.75)) : Math.max(3, Math.ceil(shorter * 0.6));
  return shorter >= needed && a.slice(0, needed) === b.slice(0, needed);
}

function splitSentences(text: string, language: LanguageCode): string[] {
  // Rejoin lines that were only wrapped, but keep headings and list items apart.
  const unwrapped = text.replace(/([^\s.!?।॥:])[^\S\n]*\r?\n[^\S\n]*(?=\p{Ll})/gu, '$1 ');
  return [...new Intl.Segmenter(LOCALE[language], { granularity: 'sentence' }).segment(unwrapped)]
    .map(({ segment }) => segment.replace(/\s+/gu, ' ').trim().replace(/^(?:[-•*]|\d+[.)])\s+/u, ''))
    .filter((line) => /\p{L}/u.test(line))
    .flatMap((line) => {
      const words = line.split(' ');
      const parts: string[] = [];
      for (let i = 0; i < words.length; i += MAX_SENTENCE_WORDS)
        parts.push(words.slice(i, i + MAX_SENTENCE_WORDS).join(' '));
      return parts;
    });
}

// A very short opening line is a title. It names the topic but does not explain anything.
function splitTitle(sentences: Sentence[]): { title: string; body: Sentence[] } {
  const [first, ...rest] = sentences;
  if (!first || !rest.length || first.text.split(' ').length > 6) return { title: '', body: sentences };
  return { title: first.text.replace(/[.:।]+$/u, ''), body: rest };
}

function reference({ text, resource, page }: Sentence, language: LanguageCode): string {
  return resource.mimeType === 'text/plain'
    ? (textReference(resource, text, null) ?? resource.displayName)
    : resourceReference(resource, page, language);
}

function fillInTheBlank(sourceText: string, language: LanguageCode): QuizQuestionFull[] {
  const lines = [...new Set(sourceText.split('\n').map((line) => line.trim()).filter(Boolean))];
  // Longer words are usually the topic words, so they make better blanks and better wrong options.
  const longestFirst = (a: string, b: string) => b.length - a.length;
  const pool = contentWords(lines.join('\n'), language).sort(longestFirst);
  const used: string[] = [];
  const questions: QuizQuestionFull[] = [];
  // Take one word from each line in turn, then go round again when the answer is short.
  for (let turn = 0; questions.length < 3 && turn < lines.length * 3; turn++) {
    const line = lines[turn % lines.length];
    const inLine = contentWords(line, language);
    const answer = inLine
      .filter((word) => !used.some((other) => sameWord(word, other)))
      .sort(longestFirst)[0];
    if (!answer) continue;
    const wrong: string[] = [];
    for (const word of [...pool, ...SPARE_OPTIONS[language]]) {
      if (wrong.length === 3) break;
      if (![...inLine, ...wrong].some((other) => sameWord(word, other))) wrong.push(word);
    }
    if (wrong.length < 3) continue;
    used.push(answer);
    const correctIndex = [1, 2, 0][questions.length];
    const options = [...wrong];
    options.splice(correctIndex, 0, answer);
    const blanked = [...new Intl.Segmenter(LOCALE[language], { granularity: 'word' }).segment(line)]
      .map(({ segment }) => (segment === answer ? BLANK : segment))
      .join('');
    questions.push({
      id: `q_${questions.length + 1}`,
      question: `${FILL_BLANK[language]}: ${blanked}`,
      options: options as [string, string, string, string],
      correctIndex,
      explanation: line,
    });
  }
  if (questions.length < 3) throw new InvalidQuizContent('too-little-text');
  return questions;
}

async function naturalSpeech(
  { text, language }: { text: string; language: LanguageCode },
  voice: LocalVoice | null
): Promise<TtsResult> {
  try {
    const wav = sampleRecording(text, language) ?? (await voice?.speak(text, language));
    if (!wav) throw new Error('No natural voice is installed');
    return { audioBase64: wav.toString('base64'), mimeType: 'audio/wav', fallbackRecommended: false };
  } catch (error) {
    if (voice) console.error('[voice]', (error as Error).message);
    return {
      audioBase64: null,
      mimeType: null,
      fallbackRecommended: true,
      reason: 'Demo mode uses the voice on this device.',
    };
  }
}

/** Keeps the voice on this computer when Gemini writes the answers. */
export function withNaturalVoice(service: GeminiService, voice: LocalVoice): GeminiService {
  return {
    ...service,
    async synthesizeSpeech(input) {
      const natural = await naturalSpeech(input, voice);
      return natural.fallbackRecommended ? service.synthesizeSpeech(input) : natural;
    },
  };
}

/** Loads the voice once notes are in, and makes the speech as soon as Gemini has answered. */
export function withPreparedSpeech(solver: StudyQuestionSolver, voice: LocalVoice): StudyQuestionSolver {
  return {
    async summarize(input) {
      const summary = await solver.summarize(input);
      voice.prepare('', input.language);
      return summary;
    },
    async solve(input) {
      const answer = await solver.solve(input);
      voice.prepare([answer.directAnswer, ...answer.stepByStepExplanation].join(' \n'), input.language);
      return answer;
    },
  };
}

export function createSampleAi(readImage: ReadImage, voice: LocalVoice | null = null) {
  const imageText = new WeakMap<Buffer, Promise<string>>();
  function readOnce(image: Buffer): Promise<string> {
    const known = imageText.get(image);
    if (known) return known;
    const reading = readImage(image).then(
      (result) => result?.text ?? '',
      () => ''
    );
    imageText.set(image, reading);
    return reading;
  }

  async function sentencesOf(resource: StudyResource, language: LanguageCode): Promise<Sentence[]> {
    const pages =
      resource.mimeType === 'application/pdf'
        ? (resource.pageTexts ?? []).map((text, i) => ({ text, page: i + 1 }))
        : [
            {
              text:
                resource.mimeType === 'text/plain'
                  ? (resource.text ?? '')
                  : await readOnce(resource.buffer),
              page: null,
            },
          ];
    return pages.flatMap(({ text, page }) =>
      splitSentences(text, language).map((line) => ({ text: line, resource, page }))
    );
  }

  const studyQuestionSolver: StudyQuestionSolver = {
    async summarize({ language, resources }) {
      const read = await Promise.all(
        resources.map(async (resource) => splitTitle(await sentencesOf(resource, language)))
      );
      // The live voice takes a while to load, so start it now if this material will need it.
      if (read.some(({ body }) => body.some(({ text }) => !hasRecording(inLanguage(text, language), language))))
        voice?.prepare('', language);
      const perResource = Math.max(1, Math.ceil(3 / resources.length));
      let summary = '';
      for (const { body } of read)
        for (const text of body.slice(0, perResource).map((line) => inLanguage(line.text, language)))
          if (summary.length + text.length < 900) summary += (summary && ' ') + text;
      return {
        summary: summary || NO_TEXT[language],
        subject: '',
        topic: inLanguage(read.find(({ title }) => title)?.title ?? '', language).slice(0, 120),
      };
    },

    async solve({ questionText, language, resources }) {
      const missing = (directAnswer: string) => ({
        directAnswer,
        stepByStepExplanation: [],
        importantConcepts: [],
        textbookReference: null,
        isAvailableInText: false,
        evidenceStatus: 'not_found' as const,
        outsideMaterialExplanation: null,
        needsClearerUpload: false,
      });
      const read = await Promise.all(resources.map((item) => sentencesOf(item, language)));
      const body = read.flatMap((sentences) => splitTitle(sentences).body);
      if (!body.length) return missing(NO_TEXT[language]);

      // The sample notes exist in all four languages, so show them in the one the student chose.
      const shown = new Map(body.map((sentence) => [sentence, inLanguage(sentence.text, language)]));
      const shownWords = [...shown.values()].map((text) => contentWords(text, language));
      const count = (lines: string[][], word: string) =>
        lines.filter((line) => line.some((w) => sameWord(w, word))).length;
      const asked = contentWords(questionText, language);
      let words = shownWords;
      let known = asked.filter((word) => count(words, word) > 0);
      if (known.length * 2 < asked.length) {
        // The question may be in another language than the one chosen.
        words = body.map(({ text }) => contentWords([text, ...Object.values(everyVersion(text))].join(' '), language));
        known = asked.filter((word) => count(words, word) > 0);
      }
      if (known.length * 2 < asked.length) return missing(NOT_FOUND[language]);

      // Rare words decide the match. With no topic word at all, start at the beginning.
      const score = (line: string[]) =>
        known
          .filter((word) => line.some((w) => sameWord(w, word)))
          .reduce((sum, word) => sum + Math.log(1 + body.length / count(words, word)), 0);
      const scores = words.map(score);
      const best = body[scores.indexOf(Math.max(...scores))];

      const nearby = body.filter(({ resource }) => resource === best.resource);
      const start = Math.max(0, Math.min(nearby.indexOf(best) - 1, nearby.length - 4));
      const steps = nearby.slice(start, start + 4).filter((sentence) => sentence !== best);
      // The first topic word asked about, then the words this explanation uses most.
      const spoken = [best, ...(steps.length ? steps : [best])].map((sentence) => shown.get(sentence)!);
      const explained = contentWords(spoken.join('\n'), language).sort(
        (a, b) => count(shownWords, b) - count(shownWords, a) || b.length - a.length
      );
      const concepts: string[] = [];
      for (const word of [...known.slice(0, 1).filter((w) => count(shownWords, w)), ...explained])
        if (concepts.length < 4 && !concepts.some((other) => sameWord(word, other))) concepts.push(word);
      if (spoken.some((line) => !hasRecording(line, language)))
        voice?.prepare(spoken.join(' \n'), language);
      return {
        directAnswer: spoken[0],
        stepByStepExplanation: spoken.slice(1),
        importantConcepts: concepts.length ? concepts : [spoken[0].split(' ')[0]],
        textbookReference: reference(best, language),
        isAvailableInText: true,
        evidenceStatus: 'supported' as const,
        outsideMaterialExplanation: null,
        needsClearerUpload: false,
      };
    },
  };

  const geminiService: GeminiService = {
    async solveDoubt() {
      throw new MissingAiConfiguration();
    },
    async transcribeAudio() {
      throw new MissingAiConfiguration();
    },
    async synthesizeSpeech(input) {
      return naturalSpeech(input, voice);
    },
    async generateQuiz({ chapterText, language }) {
      const lines = chapterText.split('\n').map((line) => inLanguage(line.trim(), language));
      return fillInTheBlank(lines.join('\n'), language);
    },
  };

  return { geminiService, studyQuestionSolver, sampleAnswers: true as const };
}
