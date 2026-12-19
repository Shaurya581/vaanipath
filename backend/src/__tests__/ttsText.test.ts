import { describe, expect, it } from 'vitest';
import { splitSpeechText } from '../services/ttsText.js';

describe('splitSpeechText', () => {
  it('keeps nearby sentences together and ends chunks at sentence boundaries', () => {
    const sentences = Array.from({ length: 240 }, (_, index) => `Sentence ${index + 1}.`);
    const text = sentences.join(' ');
    const chunks = splitSpeechText(text);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.slice(0, -1).every((chunk) => /[.!?।॥…]$/u.test(chunk.trimEnd()))).toBe(true);
    expect(chunks.join('')).toBe(text);
  });

  it('preserves sentence order when a long sentence needs a word-boundary split', () => {
    const words = Array.from({ length: 1200 }, (_, index) => `word${index}`);
    const text = `${words.join(' ')}। Next sentence.`;
    const chunks = splitSpeechText(text);

    expect(chunks.join('')).toBe(text);
    expect(chunks.at(-1)).toMatch(/Next sentence\.$/);
    expect(chunks.every((chunk) => chunk.length <= 2400)).toBe(true);
  });
});
