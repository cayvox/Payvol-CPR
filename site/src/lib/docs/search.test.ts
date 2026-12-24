import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { ALL_PAGES } from './nav';
import { around, find, marked, words, type Entry } from './search';

const index: Entry[] = [
  {
    href: '/docs/a',
    title: 'Reason codes',
    section: 'Reference',
    parts: [
      { id: '', heading: '', text: 'When a request is refused, the reason has a name.', code: '' },
      {
        id: 'warnings',
        heading: 'Warnings are something else',
        text: 'A request can be valid.',
        code: 'validate(request).warnings',
      },
    ],
  },
  {
    href: '/docs/b',
    title: 'Install',
    section: 'Get started',
    parts: [
      {
        id: 'node',
        heading: 'What you need',
        text: 'Node 20.19 and a reason to use it.',
        code: '',
      },
    ],
  },
];

describe('searching the docs', () => {
  it('puts the page named after the words first', () => {
    const found = find(index, 'reason');
    expect(found.map((g) => g.title)).toEqual(['Reason codes', 'Install']);
    expect(found[0]!.hits[0]!.href).toBe('/docs/a');
    expect(found[1]!.hits[0]!.href).toBe('/docs/b#node');
  });

  it('asks for every word, in any case', () => {
    expect(find(index, 'NODE reason').map((g) => g.title)).toEqual(['Install']);
    expect(find(index, 'nowhere')).toEqual([]);
    expect(find(index, '   ')).toEqual([]);
  });

  it('finds what only the code says, after what the text says', () => {
    expect(find(index, 'validate')[0]!.hits[0]!.href).toBe('/docs/a#warnings');
  });

  it('takes the start of a word, and its middle only when there is nothing else', () => {
    const two: Entry[] = [
      {
        href: '/a',
        title: 'A',
        section: 'S',
        parts: [{ id: '', heading: '', text: 'decentralized', code: '' }],
      },
      {
        href: '/b',
        title: 'B',
        section: 'S',
        parts: [{ id: '', heading: '', text: 'a cent short', code: '' }],
      },
    ];
    expect(find(two, 'cent').map((g) => g.title)).toEqual(['B']);
    expect(find(two, 'central').map((g) => g.title)).toEqual(['A']);
  });

  it('shows the words where they stand', () => {
    const text = `${'before '.repeat(20)}the pruning point ${'after '.repeat(30)}`;
    expect(around(text, ['pruning'])).toContain('pruning point');
    expect(around(text, ['pruning']).length).toBeLessThan(100);
  });

  it('marks the words and keeps the line', () => {
    const cut = marked('Reason codes, by reason', words('reason'));
    expect(cut.map((c) => c.text).join('')).toBe('Reason codes, by reason');
    expect(cut.filter((c) => c.on).map((c) => c.text)).toEqual(['Reason', 'reason']);
  });
});

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dist');
const built = join(DIST, 'docs', 'search.json');

describe.skipIf(!existsSync(built))('the index the build writes', () => {
  const real = existsSync(built) ? (JSON.parse(readFileSync(built, 'utf8')) as Entry[]) : [];

  it('has every page, with its own title and section', () => {
    expect(real.map((e) => e.href).sort()).toEqual(ALL_PAGES.map((p) => p.href).sort());
    for (const e of real) {
      expect(e.title).toBe(ALL_PAGES.find((p) => p.href === e.href)!.title);
      expect(e.section).not.toBe('');
      expect(e.parts.length).toBeGreaterThan(1);
    }
  });

  it('points only at headings that are there', () => {
    for (const e of real) {
      const html = readFileSync(join(DIST, e.href.slice(1), 'index.html'), 'utf8');
      for (const p of e.parts.filter((x) => x.id)) expect(html).toContain(`id="${p.id}"`);
    }
  });

  it('holds the words of a page and not those of its picture or its buttons', () => {
    const page = real.find((e) => e.href === '/docs/guides/exceptions')!;
    const first = page.parts[0]!.text;
    expect(first).toContain('Below is one invoice');
    expect(first).not.toMatch(/A cent short|View as Markdown|Copy page/);
  });

  it.each([
    ['reason codes', '/docs/reference/reason-codes'],
    ['pruned', '/docs/operate/retention'],
    ['UNKNOWN_FIELD', '/docs/reference/reason-codes'],
    ['nfc', '/docs/reference/carriers'],
    ['cent short', '/docs/guides/exceptions'],
    ['payloadDigest', '/docs/reference/identifier'],
  ])('answers "%s"', (query, href) => {
    const hrefs = find(real, query).flatMap((g) => g.hits.map((h) => h.href.split('#')[0]));
    expect(hrefs).toContain(href);
  });
});
