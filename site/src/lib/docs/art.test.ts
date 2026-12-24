import { describe, expect, it } from 'vitest';
import vectors from '../../../../packages/payvol-conformance/vectors/uri-decode.json';
import { GROUNDS, PICTURED, artOf } from './art';
import { ALL_PAGES, DOC_SECTIONS } from './nav';

const made = {
  coin: '/coin.png',
  squares: 'M0 0h1v1z',
  side: 77,
  uri: 'canton:a?b=<c>&d=e',
  digest: 'ab'.repeat(32),
  draftDigest: 'cd'.repeat(32),
  canonical: '{"dueDate":"2026-08-31"}',
};

describe('the pictures beside the titles', () => {
  it('has one for every page and none for a page that is gone', () => {
    expect([...PICTURED].sort()).toEqual(ALL_PAGES.map((p) => p.href).sort());
    expect(Object.keys(GROUNDS)).toEqual(DOC_SECTIONS.map((s) => s.id));
  });

  it('writes what it is given as text, never as markup', () => {
    const drawn = artOf('/docs/read-it-back', made);
    expect(drawn).toContain('canton:a?b=&lt;c>&amp;d=e');
    for (const { href } of ALL_PAGES) expect(artOf(href, made)).not.toMatch(/undefined|NaN/);
  });

  it('names cases that are in the suite', () => {
    const drawn = artOf('/docs/reference/vectors', made);
    const ids = vectors.map((v) => v.id);
    for (const [id] of drawn.matchAll(/uri-decode-\d+/g)) expect(ids).toContain(id);
  });

  it('stops at a page without a picture', () => {
    expect(() => artOf('/docs/nowhere', made)).toThrow('has no picture');
  });
});
