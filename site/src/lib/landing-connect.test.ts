import { describe, expect, it } from 'vitest';
import { around } from './landing-connect';
import { HOME_COLUMNS, books, files } from './landing-page';
import { SHAPES, fileOf } from './product/connect-run';

describe('the line for the books', () => {
  it('is the payment the home page follows', () => {
    expect(books).toMatchObject({
      reference: 'INV-0045',
      amount: '1250.00',
      settledOn: '2026-09-01',
      paidBy: 'Acme Ltd',
      timing: 'late',
      closureReadiness: 'requires-review',
    });
  });
  it('is written in every shape the page offers, with the number in each', () => {
    expect(files.map((f) => f.id)).toEqual(SHAPES.map((s) => s.id));
    for (const f of files) expect(around(f.text, 'INV-0045')).toHaveLength(3);
    expect(files[0]!.text).toContain('1250.00');
    expect(files[1]!.text).toContain('1250,00');
  });
  it('is not written in columns that would lose a value, and says why', () => {
    const twice = [HOME_COLUMNS[0]!, HOME_COLUMNS[0]!];
    expect(fileOf(books, twice, 'csv')).toEqual({ ok: false, why: 'two columns share a name' });
  });
  it('leaves text without the number whole', () => {
    expect(around('Amount\r\n5', 'INV-0045')).toEqual(['Amount\r\n5']);
  });
});
