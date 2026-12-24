/**
 * A request's QR symbol as flat SVG, and the one way it changes.
 *
 * `qrMarkup` draws the real encoding of a URI at error correction M: one ink
 * path for the dark modules and one empty path for the modules in flight. It
 * runs at build, so a reader without JavaScript has a complete, scannable code.
 *
 * `followQr` takes over in the browser. A new URI redraws the symbol from its
 * centre outward, and only the modules that differ move: each turns blue as the
 * wave reaches it, then settles to what the new symbol says. Blue means the
 * reference on this page, and these squares changed because the reference did.
 *
 * `litMarkup` and `followLit` draw the encoder's symbol, where blue says more:
 * it stays on the squares that carry the reference, found by
 * `product/request-squares.ts`, and another field's squares stand out while the
 * reader is in that field.
 */
import QRCode from 'qrcode';
import { fieldsOf, pathOf as squaresPath, squaresOf, symbolOf } from './product/request-squares';

interface Matrix {
  size: number;
  cells: Uint8Array;
}

function matrixOf(uri: string): Matrix {
  const { size, data } = QRCode.create(uri, { errorCorrectionLevel: 'M' }).modules;
  return { size, cells: Uint8Array.from(data, (v) => (v ? 1 : 0)) };
}

/** Runs of modules along each row as one path, so a symbol is a few kilobytes. */
function pathOf({ size, cells }: Matrix, value = 1): string {
  let d = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (cells[y * size + x] !== value) continue;
      let run = 1;
      while (x + run < size && cells[y * size + x + run] === value) run++;
      d += `M${x} ${y}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return d;
}

const box = (size: number, quiet: number) =>
  `${-quiet} ${-quiet} ${size + 2 * quiet} ${size + 2 * quiet}`;

/** The symbol for `uri`, with `quiet` modules of clear ground kept inside the box. */
export function qrMarkup(uri: string, quiet: number): string {
  const m = matrixOf(uri);
  return (
    `<svg viewBox="${box(m.size, quiet)}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">` +
    `<path fill="#0d0f14" d="${pathOf(m)}"/><path fill="#2f51ed" d=""/></svg>`
  );
}

/** The wave crosses the symbol in this time, and each module holds its blue this long. */
const WAVE = 520;
const HOLD = 380;

/** Drive a symbol drawn by `qrMarkup`. Returns the function that shows a new URI. */
export function followQr(svg: SVGSVGElement, uri: string, quiet: number): (next: string) => void {
  const [ink, moved] = svg.querySelectorAll('path');
  if (!ink || !moved) return () => undefined;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let target = matrixOf(uri);
  let shown = target;
  /* When the wave reaches each module, or 0 for a module that does not change. */
  let due = new Float64Array(target.cells.length);
  let frame = 0;

  function draw(now: number): void {
    const { size } = target;
    const flight = new Uint8Array(size * size);
    let waiting = false;
    for (let i = 0; i < due.length; i++) {
      const at = due[i]!;
      if (at === 0) continue;
      if (now >= at + HOLD) {
        shown.cells[i] = target.cells[i]!;
        due[i] = 0;
        continue;
      }
      waiting = true;
      if (now >= at) flight[i] = 1;
    }
    const settled = { size, cells: shown.cells.map((v, i) => (flight[i] ? 0 : v)) };
    ink!.setAttribute('d', pathOf(settled));
    moved!.setAttribute('d', pathOf({ size, cells: flight }));
    frame = waiting ? requestAnimationFrame(draw) : 0;
  }

  return (next) => {
    const m = matrixOf(next);
    const { size } = m;
    svg.setAttribute('viewBox', box(size, quiet));
    /* A longer reference can need a larger symbol: then every module is new. */
    shown =
      size === shown.size
        ? { size, cells: shown.cells.slice() }
        : { size, cells: new Uint8Array(size * size) };
    target = m;
    due = new Float64Array(size * size);
    if (still.matches) shown = { size, cells: m.cells.slice() };
    const mid = (size - 1) / 2;
    const now = performance.now();
    for (let i = 0; i < due.length; i++) {
      if (shown.cells[i] === m.cells[i]) continue;
      const far = Math.hypot((i % size) - mid, Math.floor(i / size) - mid) / Math.hypot(mid, mid);
      due[i] = now + 1 + far * WAVE;
    }
    cancelAnimationFrame(frame);
    draw(now);
  };
}

/** The fields of the encoder whose squares can be shown. */
export type LitField = 'reference' | 'amount' | 'payee';

/** One square: dark or not, and whether it carries the reference. */
const DARK = 1;
const REF = 2;

interface LitSymbol {
  size: number;
  squares: Uint8Array;
  of: Record<LitField, Set<number>>;
}
function litOf(uri: string): LitSymbol {
  const symbol = symbolOf(uri);
  const fields = fieldsOf(uri);
  const of = {
    reference: new Set(squaresOf(symbol, fields.reference)),
    amount: new Set(squaresOf(symbol, fields.amount)),
    payee: new Set(squaresOf(symbol, fields.payee)),
  };
  const squares = symbol.cells.map((dark, i) => dark | (of.reference.has(i) ? REF : 0));
  return { size: symbol.size, squares, of };
}

/** Ink, ink that has stepped back, light squares of the field shown, and the reference's two blues. */
const LAYERS = ['ink', 'dim', 'wash', 'ref', 'ref-wash'] as const;
const FILL = {
  ink: '#0d0f14',
  dim: '#b4b7be',
  wash: '#dfded8',
  ref: '#2f51ed',
  'ref-wash': '#c5d1ff',
};

function litPaths(size: number, squares: Uint8Array, shown: Set<number> | null): string[] {
  const is = {
    ink: (c: number) => squares[c] === DARK && (!shown || shown.has(c)),
    dim: (c: number) => squares[c] === DARK && !!shown && !shown.has(c),
    wash: (c: number) => squares[c] === 0 && !!shown && shown.has(c),
    ref: (c: number) => squares[c] === (DARK | REF),
    'ref-wash': (c: number) => squares[c] === REF,
  };
  return LAYERS.map((layer) => squaresPath(size, is[layer]));
}

/** The encoder's symbol, with the squares of its reference in blue. */
export function litMarkup(uri: string, quiet: number): string {
  const { size, squares } = litOf(uri);
  const paths = litPaths(size, squares, null)
    .map((d, i) => `<path class="is-${LAYERS[i]!}" fill="${FILL[LAYERS[i]!]}" d="${d}"/>`)
    .join('');
  return `<svg viewBox="${box(size, quiet)}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${paths}</svg>`;
}

export interface LitQr {
  /** Show another URI: its squares arrive from the centre outward. */
  show: (uri: string) => void;
  /** Let one field's squares stand out, or none. */
  light: (field: LitField | null) => void;
}

/** Drive a symbol drawn by `litMarkup`. */
export function followLit(svg: SVGSVGElement, uri: string, quiet: number): LitQr {
  const paths = [...svg.querySelectorAll('path')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let target = litOf(uri);
  let shown = target.squares.slice();
  let field: LitField | null = null;
  let start = 0;
  let frame = 0;

  const paint = () => {
    /* The reference is always blue; for its own field the rest steps back. */
    litPaths(target.size, shown, field && target.of[field]).forEach((d, i) =>
      paths[i]?.setAttribute('d', d),
    );
  };
  const step = (now: number) => {
    const { size, squares } = target;
    const mid = (size - 1) / 2;
    const reach = ((now - start) / WAVE) * Math.hypot(mid, mid);
    let waiting = false;
    for (let i = 0; i < squares.length; i++) {
      if (shown[i] === squares[i]) continue;
      if (Math.hypot((i % size) - mid, Math.floor(i / size) - mid) <= reach) shown[i] = squares[i]!;
      else waiting = true;
    }
    paint();
    frame = waiting ? requestAnimationFrame(step) : 0;
  };

  return {
    show(next) {
      const { size } = target;
      target = litOf(next);
      cancelAnimationFrame(frame);
      svg.setAttribute('viewBox', box(target.size, quiet));
      if (still.matches) shown = target.squares.slice();
      else if (size !== target.size) shown = new Uint8Array(target.squares.length);
      start = performance.now();
      step(start);
    },
    light(next) {
      field = next;
      paint();
    },
  };
}
