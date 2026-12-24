/**
 * The B2B invoicing page: the wall stops exactly under the payment, the payment
 * ends on the invoice it names, and the morning is sorted by what the library
 * answered.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  HELD_OVER,
  WALL,
  WRITTEN,
  cellOf,
  foundAt,
  morningAt,
  numberOf,
  under,
} from './landing-invoicing';
import { example, fourPayments } from './landing-page';
import { morning, sumOf, toRead } from './product/invoice-morning';
import { grouped } from './product/reconcile-run';

const dir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'components',
  'landing',
  'solutions',
  'invoicing',
);

describe('the wall', () => {
  it('holds every invoice the payment stops over, away from its edges', () => {
    for (const n of HELD_OVER) {
      const [x, y] = cellOf(n);
      expect(x).toBeGreaterThanOrEqual(3);
      expect(x).toBeLessThanOrEqual(WALL.across - 4);
      expect(y).toBeGreaterThanOrEqual(1);
      expect(y).toBeLessThanOrEqual(WALL.down - 2);
    }
  });

  it('stands exactly under the payment at every stop', () => {
    expect(under(0)).toEqual(cellOf(HELD_OVER[0]));
    expect(under(WRITTEN)).toEqual(cellOf(HELD_OVER[1]));
    expect(under(1)).toEqual(cellOf(HELD_OVER[2]));
  });

  it('does not set off for the right invoice before the number is written', () => {
    for (let k = 0.32; k <= WRITTEN; k += 0.01) expect(under(k)).toEqual(cellOf(HELD_OVER[1]));
    expect([0, 0.31, WRITTEN, 0.7, 0.82, 1].map(foundAt)).toEqual([0, 1, 2, 2, 3, 3]);
    expect(under(0.82)).toEqual(cellOf(HELD_OVER[2]));
  });

  it('stops only over invoices for the sum that was paid, and ends on its own', () => {
    for (const n of HELD_OVER) expect(sumOf(n)).toBe(example.total);
    expect(numberOf(HELD_OVER[2])).toBe(example.invoice);
  });

  it('asks the same sum as the four invoices of the home page, and no others do', () => {
    const same = Array.from({ length: WALL.across * WALL.down }, (_, i) => i + 1)
      .filter((n) => sumOf(n) === example.total)
      .map(numberOf);
    expect(same).toEqual(fourPayments.map((p) => p.number));
  });
});

describe('the morning', () => {
  it('has twelve payments, and three to read: short, late and twice', () => {
    expect(morning).toHaveLength(12);
    expect(toRead.map((m) => [numberOf(m.n), m.says])).toEqual([
      ['INV-0042', '950.00 short'],
      ['INV-0045', 'One day late'],
      ['INV-0048', '410.00 over'],
    ]);
    for (const m of toRead) expect(m.cause, String(m.n)).not.toBe('');
  });

  it('folds away only what was paid in full', () => {
    for (const m of morning.filter((p) => p.fits)) expect(m.paid).toBe(m.asked);
    expect(morning.find((m) => m.n === 45)!.paid).toBe(grouped(example.total));
  });

  it('gives every answer before anything folds', () => {
    for (let k = 0; k <= 1; k += 0.01) {
      const { told, fold } = morningAt(k);
      if (fold > 0) expect(told).toBe(1);
    }
    expect(morningAt(1)).toEqual({ told: 1, fold: 1 });
  });
});

describe('the words', () => {
  const words = readdirSync(dir)
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  it('promise no safety, close nothing and use no dash for a pause', () => {
    expect(words).not.toMatch(/\b(?:safe|secure|guarantee[sd]?|automatic(?:ally)?)\b/i);
    expect(words).not.toMatch(/closes itself|closed for you/i);
    expect(words).not.toMatch(/[–—]/);
  });

  it('say that a payment without a number still needs a person', () => {
    expect(words).toContain('A payment that comes without a number still needs a person.');
  });
});
