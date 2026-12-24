/** The license page counts what ships. */
import { describe, expect, it } from 'vitest';
import { ourPackages, theirPackages, vectorCount } from './license-facts';

describe('what the license page says', () => {
  it('the four packages are Apache-2.0', () => {
    const ours = ourPackages();
    expect(ours).toHaveLength(4);
    expect(new Set(ours.map((p) => p.license))).toEqual(new Set(['Apache-2.0']));
  });

  it('an install brings two packages of other people, and the page has a word for each', () => {
    /* The page says "Two" and what each is for. A third one needs both. */
    expect(theirPackages().map((p) => [p.name, p.license])).toEqual([
      ['@noble/hashes', 'MIT'],
      ['canonicalize', 'Apache-2.0'],
    ]);
  });

  it('counts the vectors', () => {
    const { files, vectors } = vectorCount();
    expect(files).toBeGreaterThan(5);
    expect(vectors).toBeGreaterThan(100);
  });
});
