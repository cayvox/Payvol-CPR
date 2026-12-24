import { describe, expect, it } from 'vitest';

import { changed, headingAt } from '../landing-docs';
import { uri } from '../landing-page';
import { codeLines } from './code';
import { indexParts } from './line';
import { anchorsOf, readyTables } from './page';

const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

describe('what the docs shell does to a page', () => {
  it('reads the headings without their markup', () => {
    expect(
      anchorsOf(
        '<h2 id="a">Run <code>it</code></h2><h2>none</h2><h2 class="x" id="b">Two\n b</h2>',
      ),
    ).toEqual([
      { id: 'a', label: 'Run it' },
      { id: 'b', label: 'Two b' },
    ]);
  });

  it('gives each cell the name of its column', () => {
    const out = readyTables(
      '<table><thead><tr><th>Field</th><th>Needed</th></tr></thead><tbody><tr><td>a</td><td>Yes</td></tr><tr><td>b</td><td>No</td></tr></tbody></table>',
    );
    expect([...out.matchAll(/data-th="([^"]*)"/g)].map((m) => m[1])).toEqual([
      'Field',
      'Needed',
      'Field',
      'Needed',
    ]);
    expect(out.match(/role="row"/g)).toHaveLength(3);
  });
});

describe('code on a docs page', () => {
  it.each([
    ['js', "import { a } from 'b'; // <c> & d\nconst t = `x\n${y}`;"],
    ['sh', 'npm install "a" # b\nnode run.mjs'],
    ['text', '<a> & b\n c'],
  ] as const)('%s keeps every character and every line', (tongue, code) => {
    const lines = codeLines(code, tongue);
    expect(lines).toHaveLength(code.split('\n').length);
    expect(plain(lines.join('\n'))).toBe(code);
  });

  it('a property is not a keyword because it is called one', () => {
    expect(codeLines('invoice.from')[0]).toBe('invoice.from');
  });
});

describe('the index and its parts', () => {
  it('the parts are the request, and each has a page', () => {
    const parts = indexParts(uri);
    expect(parts.map((p) => p.text).join('')).toBe(uri);
    for (const p of parts) expect(p.href, p.id).toMatch(/^\/docs\//);
  });

  it('refuses a part it has no page for', () => {
    expect(() => indexParts(`${uri}&memo=1`)).toThrow('memo');
  });
});

describe('beside the text', () => {
  it('names the last heading that has passed the line', () => {
    expect(headingAt([300, 900], 200)).toBe(0);
    expect(headingAt([-50, 900], 200)).toBe(0);
    expect(headingAt([-900, 150, 700], 200)).toBe(1);
  });

  it('finds the characters that differ', () => {
    expect(changed('abcd', 'abcd')).toEqual([]);
    expect(changed('abcd', 'xbcy')).toEqual([0, 3]);
  });
});
