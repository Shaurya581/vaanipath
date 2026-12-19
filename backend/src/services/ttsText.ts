const TARGET_TTS_CHUNK_CHARS = 1800;
export const MAX_TTS_CHUNK_CHARS = 2400;

/**
 * Prefer sentence-aligned chunks and keep complete sentences together up to
 * the hard request limit. Only split a sentence at a word boundary when it
 * exceeds that limit; the caller must synthesize chunks in returned order.
 */
export function splitSpeechText(text: string): string[] {
  const input = text.trim();
  if (!input) return [];

  const chunks: string[] = [];
  let start = 0;
  while (start < input.length) {
    const hardEnd = Math.min(start + MAX_TTS_CHUNK_CHARS, input.length);
    let end = hardEnd;

    if (hardEnd < input.length) {
      const window = input.slice(start, hardEnd);
      const sentenceEnds = [...window.matchAll(/[.!?।॥…]+[”’"')\]]*(?=\s|$)/gu)].filter(
        (match) => (match.index ?? 0) >= TARGET_TTS_CHUNK_CHARS / 2,
      );
      const sentenceEnd = sentenceEnds.at(-1);
      if (sentenceEnd?.index !== undefined) {
        end = start + sentenceEnd.index + sentenceEnd[0].length;
      } else {
        const target = Math.min(start + TARGET_TTS_CHUNK_CHARS, hardEnd);
        const wordBoundary = input.lastIndexOf(' ', target);
        end = wordBoundary > start ? wordBoundary : hardEnd;
      }
    }

    const chunk = input.slice(start, end);
    if (chunk) chunks.push(chunk);
    start = end;
  }

  return chunks;
}
