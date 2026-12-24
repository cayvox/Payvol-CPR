/**
 * Which squares of a request's QR symbol carry which character.
 *
 * A QR symbol in byte mode stores one character of the line as eight squares.
 * The standard then deals the bytes into blocks and lays them down in columns
 * two squares wide, up one and down the next, so the eight squares of one
 * character are two groups of four, usually far apart. `symbolOf` follows that
 * same route and returns, for every character, the eight squares it is in.
 *
 * PROVED, NOT ASSUMED. The string is read back out of the finished symbol
 * through those squares, and a symbol that does not give the line back throws.
 * So a change in the QR library cannot colour the wrong squares: the build
 * stops, and in the browser the last good symbol stays.
 *
 * Byte mode is asked for by name. Left to choose, the library mixes modes to
 * save space, and a character is then no longer eight squares.
 */
import QRCode from 'qrcode';
import ec from 'qrcode/lib/core/error-correction-code.js';
import utils from 'qrcode/lib/core/utils.js';
import mask from 'qrcode/lib/core/mask-pattern.js';
import { referenceInUri } from './request-run';

/** Clear squares the standard asks for on every side of a symbol. */
export const QUIET = 4;

export interface QrSymbol {
  uri: string;
  /** Squares along one side, without the quiet zone. */
  size: number;
  version: number;
  /** One per square, row by row. 1 is dark. */
  cells: Uint8Array;
  /** For each character of the line, its eight squares, first bit first. */
  at: number[][];
}

export function symbolOf(uri: string): QrSymbol {
  const bytes = new TextEncoder().encode(uri);
  if (bytes.length !== uri.length)
    throw new Error('squares: a canton: line is ASCII, this is not.');
  const qr = QRCode.create([{ data: bytes, mode: 'byte' }], { errorCorrectionLevel: 'M' });
  const { version, errorCorrectionLevel: level, maskPattern, modules } = qr;
  const size = modules.size;
  if (maskPattern === undefined) throw new Error('squares: the symbol has no mask.');

  /* How the bytes were dealt: the first blocks are one byte shorter. */
  const total = utils.getSymbolTotalCodewords(version);
  const dataTotal = total - ec.getTotalCodewordsCount(version, level);
  const blocks = ec.getBlocksCount(version, level);
  const short = Math.floor(dataTotal / blocks);
  const shortBlocks = blocks - (total % blocks);
  const lengthOf = (b: number) => (b < shortBlocks ? short : short + 1);
  const starts: number[] = [];
  for (let b = 0, s = 0; b < blocks; s += lengthOf(b), b++) starts.push(s);
  const placed: number[] = [];
  for (let i = 0; i <= short; i++)
    for (let b = 0; b < blocks; b++) if (i < lengthOf(b)) placed.push(starts[b]! + i);

  /* The route through the symbol: pairs of columns from the right, up then down. */
  const route: number[] = [];
  for (let col = size - 1, up = true; col > 0; col -= 2, up = !up) {
    if (col === 6) col--;
    for (let k = 0; k < size; k++) {
      const row = up ? size - 1 - k : k;
      for (const c of [col, col - 1]) if (!modules.isReserved(row, c)) route.push(row * size + c);
    }
  }
  const cellOfBit = new Map<number, number>();
  placed.forEach((word, pos) => {
    for (let b = 0; b < 8; b++) cellOfBit.set(word * 8 + b, route[pos * 8 + b]!);
  });

  /* Four bits name the mode, then 8 or 16 give the length; then the line. */
  const head = 4 + (version < 10 ? 8 : 16);
  const at = [...bytes].map((_, k) =>
    Array.from({ length: 8 }, (_, b) => cellOfBit.get(head + k * 8 + b)!),
  );

  const cells = Uint8Array.from(modules.data, (v) => (v ? 1 : 0));
  const symbol = { uri, size, version, cells, at };
  const plain = cells.slice();
  mask.applyMask(maskPattern, {
    size,
    isReserved: (row, col) => modules.isReserved(row, col),
    xor: (row, col, value) => {
      if (value) plain[row * size + col]! ^= 1;
    },
  });
  if (readWith(plain, at) !== uri) throw new Error('squares: the symbol does not read back.');
  return symbol;
}

const readWith = (plain: Uint8Array, at: number[][]): string =>
  String.fromCharCode(...at.map((squares) => squares.reduce((n, c) => (n << 1) | plain[c]!, 0)));

export type RequestField = 'payee' | 'asset' | 'amount' | 'reference';

/** Where each field's value sits in the line, as [first, past the last]. */
export function fieldsOf(uri: string): Record<RequestField, [number, number]> {
  const query = uri.indexOf('?');
  const value = (key: string): [number, number] => {
    const from = uri.indexOf(`${key}=`, query);
    if (from === -1) return [uri.length, uri.length];
    const start = from + key.length + 1;
    const end = uri.indexOf('&', start);
    return [start, end === -1 ? uri.length : end];
  };
  return {
    payee: [uri.indexOf(':') + 1, query],
    asset: value('instrument'),
    amount: value('amount'),
    reference: value('reference'),
  };
}

/** Every square a stretch of the line sits in. */
export const squaresOf = (symbol: QrSymbol, [from, to]: [number, number]): number[] =>
  symbol.at.slice(from, to).flat();

/** One character the reader typed, and the stretch of the line that spells it. */
export interface Spelled {
  char: string;
  range: [number, number];
}

/**
 * The reference character by character. A space or an accented letter is
 * written in the line as `%20` or `%C3%BC`, so one typed character can take
 * several of the line's own.
 */
export function spell(uri: string, reference: string): Spelled[] {
  const [start, end] = fieldsOf(uri).reference;
  const utf8 = new TextEncoder();
  let from = start;
  const out = [...reference].map((char): Spelled => {
    const bytes = utf8.encode(char).length;
    /* An unreserved character is itself; every other byte is three characters. */
    const length = uri[from] === '%' ? bytes * 3 : 1;
    from += length;
    return { char, range: [from - length, from] };
  });
  if (from !== end || decodeURIComponent(referenceInUri(uri)) !== reference)
    throw new Error('squares: the reference is not spelled as expected.');
  return out;
}

/** Where a character is printed on the four squares of one of its halves. */
export interface Print {
  /** Index of the character in the line. */
  char: number;
  half: 0 | 1;
  /** Centre and side, in squares. */
  x: number;
  y: number;
  side: number;
  /** The box the half fills, for drawing a line around it. */
  box: [x: number, y: number, w: number, h: number];
}

/**
 * Nine halves in ten are a clean two by two. The rest are split by a marker or
 * by the turn at the end of a column; the character goes on the largest part.
 */
export function printsOf(symbol: QrSymbol, [from, to]: [number, number]): Print[] {
  const out: Print[] = [];
  for (let char = from; char < to; char++) {
    for (const half of [0, 1] as const) {
      const squares = symbol.at[char]!.slice(half * 4, half * 4 + 4);
      const part = largestPart(squares, symbol.size);
      const xs = part.map((c) => c % symbol.size);
      const ys = part.map((c) => Math.floor(c / symbol.size));
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const w = Math.max(...xs) - x + 1;
      const h = Math.max(...ys) - y + 1;
      out.push({ char, half, x: x + w / 2, y: y + h / 2, side: Math.min(w, h), box: [x, y, w, h] });
    }
  }
  return out;
}

/** The biggest group of touching squares that fills its own box. */
function largestPart(squares: number[], size: number): number[] {
  const fills = (part: number[]) => {
    const xs = part.map((c) => c % size);
    const ys = part.map((c) => Math.floor(c / size));
    const area = (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1);
    return area === part.length;
  };
  for (let length = squares.length; length > 1; length--)
    for (let i = 0; i + length <= squares.length; i++) {
      const part = squares.slice(i, i + length);
      if (fills(part)) return part;
    }
  return squares.slice(0, 1);
}

/** Squares as one SVG path, with each row's runs joined. */
export function pathOf(size: number, has: (cell: number) => boolean): string {
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!has(y * size + x)) continue;
      let run = 1;
      while (x + run < size && has(y * size + x + run)) run++;
      d += `M${x} ${y}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return d;
}

/** A file of the symbol in plain ink, quiet zone included, for print. */
export function symbolSvg(symbol: QrSymbol): string {
  const side = symbol.size + 2 * QUIET;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-QUIET} ${-QUIET} ${side} ${side}" ` +
    `width="${side * 10}" height="${side * 10}" shape-rendering="crispEdges">` +
    `<rect x="${-QUIET}" y="${-QUIET}" width="${side}" height="${side}" fill="#fff"/>` +
    `<path d="${pathOf(symbol.size, (c) => symbol.cells[c] === 1)}" fill="#0d0f14"/></svg>`
  );
}

/** `8 characters. 64 squares.`, for the number and for the three other fields. */
export function countOf([from, to]: [number, number], typed?: number): string {
  const written = to - from;
  const squares = `${(written * 8).toLocaleString('en-US')} squares.`;
  const letters = typed ?? written;
  const word = letters === 1 ? 'character' : 'characters';
  return letters === written
    ? `${letters} ${word}. ${squares}`
    : `${letters} ${word}, spelled with ${written} in the line. ${squares}`;
}
