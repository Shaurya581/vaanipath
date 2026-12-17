import { describe, expect, it } from 'vitest';
import { createDemoStore } from '../services/demoStore.js';
import { validateTextbookReference } from '../services/referenceValidator.js';

describe('NCERT Class VII Science, Nutrition in Plants', () => {
  const chapter = createDemoStore().chapters.get('class7-science-ch1')!.textbookInformation;
  it('locates saprotrophs in 1.4, and soil nutrients and Rhizobium in 1.5', () => {
    expect(chapter).toMatch(/Section 1\.4 Saprotrophs: [^\n]*fungi/);
    expect(chapter).toMatch(
      /Section 1\.5 How Nutrients Are Replenished in the Soil: [^\n]*Rhizobium/
    );
  });
  it.each(['Section 1.2 page 999', 'Section 1', 'Page 4, leaves', null, 'Leaves in fantasy land'])(
    'rejects partial or absent references %s',
    (ref) => {
      expect(validateTextbookReference(ref, chapter, true)).toEqual({
        textbookReference: null,
        isAvailableInText: false,
      });
    }
  );
});
