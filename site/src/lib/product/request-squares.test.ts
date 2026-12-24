/**
 * The squares the request page colours are the squares that carry the number.
 *
 * `symbolOf` already refuses a symbol it cannot read back, but it does so with
 * its own unmasking. This suite reads the finished symbol again with the mask
 * formulas of the standard written out here, so the two cannot be wrong
 * together, and checks that nothing outside the eight squares moves a letter.
 */
import { describe, expect, it } from 'vitest';
import QRCode from 'qrcode';
import { exampleRequest } from '../front';
import { carriersOf } from './request-carriers';
import { runRequest } from './request-run';
import {
  countOf,
  fieldsOf,
  printsOf,
  spell,
  squaresOf,
  symbolOf,
  symbolSvg,
  type QrSymbol,
} from './request-squares';

const REFERENCES = [
  'INV-0045',
  'INV-0046',
  'PO 88123',
  'Küche 45',
  'A',
  "O'Neil (3)!*",
  '請求書 7',
  '📄 12',
  'INV-2026-0045-SECOND-REMINDER',
];

function lineFor(reference: string): string {
  const run = runRequest({
    payee: exampleRequest.payee,
    instrumentAdmin: exampleRequest.instrument.admin,
    instrumentId: exampleRequest.instrument.id,
    amount: exampleRequest.amount!,
    reference,
  });
  if (!run.ok) throw new Error(run.code);
  return run.artifact.qr;
}

const MASKS: ((i: number, j: number) => boolean)[] = [
  (i, j) => (i + j) % 2 === 0,
  (i) => i % 2 === 0,
  (_, j) => j % 3 === 0,
  (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
  (i, j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
];

/** The mask number, from the format squares beside the top left marker. */
function maskOf({ cells, size }: QrSymbol): number {
  const bit = (col: number) => cells[8 * size + col]!;
  return ((bit(2) << 2) | (bit(3) << 1) | bit(4)) ^ 0b101;
}

/** Read a stretch of the line from the drawn squares alone. */
function read(symbol: QrSymbol, [from, to]: [number, number]): string {
  const flips = MASKS[maskOf(symbol)]!;
  return symbol.at
    .slice(from, to)
    .map((squares) =>
      squares.reduce((n, c) => {
        const flip = flips(Math.floor(c / symbol.size), c % symbol.size) ? 1 : 0;
        return (n << 1) | (symbol.cells[c]! ^ flip);
      }, 0),
    )
    .map((byte) => String.fromCharCode(byte))
    .join('');
}

describe('the squares of a reference carry that reference', () => {
  for (const reference of REFERENCES) {
    it(`reads "${reference}" back out of the symbol`, () => {
      const uri = lineFor(reference);
      const symbol = symbolOf(uri);
      expect(read(symbol, [0, uri.length])).toBe(uri);
      const spelled = spell(uri, reference);
      expect(spelled.map((s) => decodeURIComponent(read(symbol, s.range))).join('')).toBe(
        reference,
      );
      const squares = squaresOf(symbol, fieldsOf(uri).reference);
      expect(new Set(squares).size).toBe(squares.length);
    });
  }

  it('is the symbol a byte mode reader gets, square for square', () => {
    const uri = lineFor('INV-0045');
    const { modules } = QRCode.create([{ data: new TextEncoder().encode(uri), mode: 'byte' }], {
      errorCorrectionLevel: 'M',
    });
    expect([...symbolOf(uri).cells]).toEqual([...modules.data].map(Number));
  });

  it('turning one coloured square over changes the number and nothing else', () => {
    const uri = lineFor('INV-0045');
    const symbol = symbolOf(uri);
    const { reference } = fieldsOf(uri);
    for (const cell of squaresOf(symbol, reference)) {
      const cells = symbol.cells.slice();
      cells[cell]! ^= 1;
      const read2 = read({ ...symbol, cells }, [0, uri.length]);
      expect(read2.slice(0, reference[0])).toBe(uri.slice(0, reference[0]));
      expect(read2.slice(reference[0])).not.toBe('INV-0045');
    }
  });
});

describe('what the page says about INV-0045', () => {
  const uri = lineFor('INV-0045');
  const symbol = symbolOf(uri);
  const fields = fieldsOf(uri);

  it('counts what is there', () => {
    expect(uri).toHaveLength(229);
    expect(symbol.version).toBe(11);
    expect(countOf(fields.reference, 8)).toBe('8 characters. 64 squares.');
    expect(countOf(fields.payee)).toBe('90 characters. 720 squares.');
    const accented = lineFor('Küche 45');
    expect(countOf(fieldsOf(accented).reference, 8)).toBe(
      '8 characters, spelled with 15 in the line. 120 squares.',
    );
  });

  it('cuts the line at its fields', () => {
    const text = (f: [number, number]) => decodeURIComponent(uri.slice(...f));
    expect(text(fields.payee)).toBe(exampleRequest.payee);
    expect(text(fields.asset)).toBe(exampleRequest.instrument.wire);
    expect(text(fields.amount)).toBe(exampleRequest.amount);
    expect(text(fields.reference)).toBe('INV-0045');
  });

  it('prints every letter twice, on two by two squares, in columns 39 to 44', () => {
    const prints = printsOf(symbol, fields.reference);
    expect(prints).toHaveLength(16);
    for (const p of prints) {
      expect(p.side).toBe(2);
      expect(p.box[0]).toBeGreaterThanOrEqual(39);
      expect(p.box[0] + p.box[2] - 1).toBeLessThanOrEqual(44);
    }
  });

  it('prints a letter only on squares that carry it', () => {
    for (const reference of REFERENCES) {
      const line = lineFor(reference);
      const s = symbolOf(line);
      for (const p of printsOf(s, fieldsOf(line).reference)) {
        const [x, y, w, h] = p.box;
        for (let i = 0; i < w * h; i++)
          expect(s.at[p.char]).toContain((y + Math.floor(i / w)) * s.size + x + (i % w));
      }
    }
  });

  it('saves the same symbol, in one ink', () => {
    const svg = symbolSvg(symbol);
    const dark = [...svg.matchAll(/M\d+ \d+h(\d+)v1/g)].reduce((n, m) => n + Number(m[1]), 0);
    expect(dark).toBe(symbol.cells.reduce((n, c) => n + c, 0));
  });
});

describe('the same line on three carriers', () => {
  it('is the same characters on a tag, behind five bytes', () => {
    for (const reference of REFERENCES.slice(0, 5)) {
      const uri = lineFor(reference);
      const { bytes, header } = carriersOf(uri);
      expect(String.fromCharCode(...bytes.map((b) => parseInt(b, 16)))).toBe(uri);
      expect(header).toHaveLength(uri.length < 255 ? 5 : 8);
    }
  });
});
