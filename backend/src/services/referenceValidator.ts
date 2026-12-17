export interface ValidatedReference {
  textbookReference: string | null;
  isAvailableInText: boolean;
}

/**
 * Validates that a model-returned textbook reference actually corresponds to
 * content or section/page identifiers present in the chapter text.
 * Never allows fabricated section or page citations.
 */
export function validateTextbookReference(
  reference: string | null,
  chapterText: string,
  isAvailableInText: boolean
): ValidatedReference {
  if (!isAvailableInText || !reference) {
    return {
      textbookReference: null,
      isAvailableInText,
    };
  }

  const trimmed = reference.trim();
  if (!trimmed) {
    return { textbookReference: null, isAvailableInText };
  }

  const normalizedChapter = chapterText.toLowerCase();

  // Check explicit Section X.Y citations
  const sectionMatch = trimmed.match(/section\s+(\d+(?:\.\d+)?)/i);
  if (sectionMatch) {
    const sectionToken = `section ${sectionMatch[1].toLowerCase()}`;
    if (!normalizedChapter.includes(sectionToken)) {
      return { textbookReference: null, isAvailableInText };
    }
    return { textbookReference: trimmed, isAvailableInText };
  }

  // Check explicit Page N citations
  const pageMatch = trimmed.match(/page\s+(\d+)/i);
  if (pageMatch) {
    const pageToken = `page ${pageMatch[1].toLowerCase()}`;
    if (!normalizedChapter.includes(pageToken)) {
      return { textbookReference: null, isAvailableInText };
    }
    return { textbookReference: trimmed, isAvailableInText };
  }

  // Otherwise verify meaningful keyword overlap with chapter text
  const words = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  if (words.length === 0) {
    return { textbookReference: null, isAvailableInText };
  }

  const hasOverlap = words.some((w) => normalizedChapter.includes(w));
  return {
    textbookReference: hasOverlap ? trimmed : null,
    isAvailableInText,
  };
}
