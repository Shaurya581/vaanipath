import type { DoubtAnswer, LanguageCode } from '../types/api.js';

type ValidatedReference = Pick<DoubtAnswer, 'textbookReference' | 'isAvailableInText'>;

const UNAVAILABLE: Record<LanguageCode, string> = {
  en: 'I cannot verify this answer in the provided text. Please check the question or try another page.',
  hi: 'दिए गए पाठ से इस उत्तर की पुष्टि नहीं हो सकी। कृपया सवाल जाँचें या दूसरा पन्ना भेजें।',
  hinglish: 'Diye gaye text se yeh answer verify nahi hua. Sawaal check karo ya doosra page bhejo.',
  ta: 'கொடுக்கப்பட்ட பாடத்தில் இந்தப் பதிலை உறுதி செய்ய முடியவில்லை. கேள்வியைச் சரிபார்க்கவும் அல்லது வேறு பக்கத்தை அனுப்பவும்.',
};

export function unavailableAnswer(language: LanguageCode): DoubtAnswer {
  return {
    directAnswer: UNAVAILABLE[language],
    stepByStepExplanation: [],
    importantConcepts: [],
    textbookReference: null,
    isAvailableInText: false,
  };
}

function normalize(text: string) {
  return text.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

// Require a contiguous quotation with complete words, never loose keyword overlap.
export function containsEvidence(source: string, evidence: string | null): boolean {
  if (!evidence) return false;
  const quote = normalize(evidence);
  if (quote.split(' ').length < 4) return false;
  const text = normalize(source);
  const at = text.indexOf(quote);
  const word = /[\p{L}\p{M}\p{N}]/u;
  return at >= 0 && !word.test(text[at - 1] ?? '') && !word.test(text[at + quote.length] ?? '');
}

// The public reference is assembled from the chapter heading, never model prose.
// Service calls must also supply evidence from the body of that specific section.
export function validateTextbookReference(
  reference: string | null,
  chapterText: string,
  isAvailableInText: boolean,
  options?: { language: LanguageCode; evidence: string | null }
): ValidatedReference {
  const missing = { textbookReference: null, isAvailableInText: false };
  if (!isAvailableInText || !reference) return missing;
  const citation = /^(?:(?:section|अनुभाग|खंड|भाग|பகுதி|பிரிவு) )?(\d+\.\d+)(?:: (.+))?$/iu.exec(
    normalize(reference)
  );
  if (!citation) return missing;
  const [, id, name] = citation;

  const headings = [...chapterText.matchAll(/^Section (\d+\.\d+) ([^:\r\n]+):/gim)];
  const matching = headings.filter((heading) => heading[1] === id);
  if (matching.length !== 1) return missing;
  const heading = matching[0];
  const title = normalize(heading[2]);
  if (name && name.toLowerCase() !== title.toLowerCase()) return missing;
  const next = headings[headings.indexOf(heading) + 1];
  const body = chapterText.slice(heading.index + heading[0].length, next?.index);
  if (!body.trim() || (options && !containsEvidence(body, options.evidence))) return missing;

  const label =
    options?.language === 'hi'
      ? 'अनुभाग ' + id
      : options?.language === 'ta'
        ? 'பகுதி ' + id
        : 'Section ' + id + ': ' + title;
  return { textbookReference: label, isAvailableInText: true };
}

export function containsInlineCitation(lines: string[]): boolean {
  const locator =
    /(?:\b(?:pages?|pp?\.?|para(?:graph)?s?)|पृष्ठ|पेज|अनुभाग|खंड|पैराग्राफ|பக்கம்|பகுதி|பத்தி|பிரிவு)\s*(?:no\.?|number|संख्या|எண்)?\s*[:.#-]?\s*\p{N}/iu;
  const sectionClaim =
    /(?:see|refer to|according to|as (?:shown|described) in|textbook|chapter|from|in)\s+(?:sections?|parts?)\s*\p{N}|[([]\s*sections?\s*\d+|\bsections?\s+\d+\s+(?:states?|says?|explains?|describes?|mentions?|of the textbook)\b|\bsection\s+\d+[.]\d+|^\s*section\s+\d+\s*$/iu;
  return lines.some((line) => locator.test(line) || sectionClaim.test(line));
}

const photoLabels = {
  en: 'Uploaded textbook photo',
  hi: 'अपलोड की गई पाठ्यपुस्तक की तस्वीर',
  ta: 'பதிவேற்றிய பாடநூல் படம்',
  hinglish: 'Upload ki gayi textbook photo',
};
export function photoReference(language: LanguageCode, evidence: string, observed: string) {
  const clean = (s: string) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim();
  const label = clean(evidence);
  if (
    !/\p{L}/u.test(label) ||
    (label.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2 ||
    !(' ' + clean(observed) + ' ').includes(' ' + label + ' ')
  )
    return null;
  return photoLabels[language];
}
