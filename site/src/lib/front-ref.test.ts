import { describe, expect, it } from 'vitest';
import { REF_CAP, REF_MAX, isLongReference, referenceNote } from './front-ref';

describe('the longest number the page prints', () => {
  it('is counted in characters, as a reader counts them', () => {
    expect(isLongReference('x'.repeat(REF_CAP))).toBe(false);
    expect(isLongReference('x'.repeat(REF_CAP + 1))).toBe(true);
  });

  it('has one set of words for a number that is long, and for one that is too long', () => {
    expect(referenceNote('x'.repeat(REF_CAP))).toBe('');
    expect(referenceNote('x'.repeat(REF_CAP + 1))).toBe(
      'Over 24 characters, so it is shown short in places. The code carries it whole.',
    );
    expect(referenceNote('x'.repeat(REF_MAX))).toBe(referenceNote('x'.repeat(REF_CAP + 1)));
    expect(referenceNote('x'.repeat(REF_MAX + 1))).toBe('Over 64 characters, so nothing changed.');
  });
});
