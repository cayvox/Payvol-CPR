import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { example, input, uri } from './landing-page';
import { NO_NUMBER, REF_MAX, referenceNote } from './front-ref';
import { along, lettersOf, made, said } from './landing-request';
import { symbolOf } from './product/request-squares';

const good = (amount = input.amount!, reference = example.invoice) => {
  const out = made(input, amount, reference);
  if (!out.ok) throw new Error(`${out.code}: ${out.why}`);
  return out;
};

describe('the line, cut into what it says', () => {
  it('leaves nothing of the line out and adds nothing to it', () => {
    const parts = said(uri);
    expect(Object.values(parts).flat().join('')).toBe(uri);
    expect(parts.payee[0]).toBe('canton:');
    expect(parts.amount[1]).toBe(input.amount!);
    expect(parts.number).toEqual(['&reference=', example.invoice]);
  });

  it('refuses a line that lacks a part or says something more', () => {
    expect(() => said(uri.slice(0, uri.indexOf('&reference=')))).toThrow();
    expect(() => said(`${uri}&memo=x`)).toThrow();
  });
});

describe('the squares of a letter', () => {
  it('gives each letter eight squares, as they stand in the finished code', () => {
    const letters = lettersOf(uri, example.invoice);
    expect(letters.map((l) => l.char).join('')).toBe(example.invoice);
    expect(letters.every((l) => l.halves.length === 2 && l.halves.flat().length === 8)).toBe(true);

    const { at, cells } = symbolOf(uri);
    const own = at.slice(uri.length - example.invoice.length).flat();
    const dark = letters.flatMap((l) => l.halves.flat()).filter(Boolean).length;
    expect(dark).toBe(own.filter((c) => cells[c] === 1).length);
  });

  it('gives a letter that is written as several characters the squares of them all', () => {
    const out = good('5', 'A B');
    expect(out.letters.map((l) => l.char)).toEqual(['A', ' ', 'B']);
    expect(out.letters[1]!.halves.flat()).toHaveLength(24);
  });
});

describe('what the page makes of two fields', () => {
  it('writes the example the page opens with', () => {
    const out = good();
    expect(out.uri).toBe(uri);
    expect(out.count).toBe('8 characters. 64 squares.');
    expect(out.own).toBe(example.invoice.length);
  });

  it('puts exactly the number at the end of the tag', () => {
    const out = good('12.5', 'PO 77/3');
    const end = out.bytes.slice(-out.own).map((b) => String.fromCharCode(parseInt(b, 16)));
    expect(decodeURIComponent(end.join(''))).toBe('PO 77/3');
    expect(out.uri.endsWith(end.join(''))).toBe(true);
  });

  it('says which field is at fault, and why', () => {
    expect(made(input, '', 'A')).toMatchObject({ ok: false, field: 'amount' });
    expect(made(input, '1', '')).toMatchObject({ field: 'reference', why: NO_NUMBER });
    const comma = made(input, '1,250.00', 'A');
    expect(comma).toMatchObject({ ok: false, field: 'amount' });
    expect(!comma.ok && comma.why.length).toBeGreaterThan(8);
    expect(made(input, '-5', 'A')).toMatchObject({ ok: false, field: 'amount' });
  });
});

describe('a very long amount', () => {
  it('is written whole or refused with a reason', () => {
    for (const long of ['9'.repeat(28), `0.${'1'.repeat(30)}`]) {
      const out = made(input, long, 'A');
      expect(out.ok && said(out.uri).amount[1]).toBe(long);
    }
    expect(made(input, '9'.repeat(REF_MAX + 1), 'A')).toMatchObject({ ok: false, field: 'amount' });
  });
});

describe('a long number', () => {
  it('is carried whole, up to the length every field takes', () => {
    for (const long of ['X'.repeat(REF_MAX), '/'.repeat(REF_MAX), 'é'.repeat(REF_MAX)]) {
      const out = good('1250.00', long);
      expect(out.reference).toBe(long);
      expect(decodeURIComponent(out.uri.split('&reference=')[1]!)).toBe(long);
      expect(out.letters.map((l) => l.char).join('')).toBe(long);
    }
    expect(good('1', 'X'.repeat(REF_MAX)).count).toBe('64 characters. 512 squares.');
  });

  it('is refused whole past it, and never cut', () => {
    const over = 'X'.repeat(REF_MAX + 1);
    expect(made(input, '1', over)).toEqual({
      ok: false,
      field: 'reference',
      code: '',
      why: referenceNote(over),
    });
  });

  it('is not cut by the browser before the page sees it', () => {
    const form = readFileSync(new URL('../components/landing/request/Code.astro', import.meta.url));
    expect(form.toString()).not.toContain('maxlength');
  });
});

describe('the tape', () => {
  it('starts as the section reaches the top and ends as it lets go', () => {
    expect(along(300, 1000)).toBe(0);
    expect(along(0, 1000)).toBe(0);
    expect(along(-250, 1000)).toBe(0.25);
    expect(along(-1000, 1000)).toBe(1);
    expect(along(-4000, 1000)).toBe(1);
  });

  it('stays at the start where there is nothing to hold for', () => {
    expect(along(-10, 0)).toBe(0);
  });
});
