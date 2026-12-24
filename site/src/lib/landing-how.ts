/**
 * The way of the number: a tape that leaves the seller, is read by the buyer,
 * passes through Canton and ends in the seller's books.
 *
 * The tape is a track of straight runs and quarter turns, worked out here once
 * for a desk and once for a phone. The build draws it from the same numbers that
 * later say where the number is for a given place of the page, so nothing is
 * measured in the browser. The page itself scrolls as it always does.
 */

export type Point = readonly [x: number, y: number];
/** A place on a track, and how upright the track is there: 0 level, 1 straight up or down. */
export type Place = readonly [x: number, y: number, upright: number];
export interface Track {
  length: number;
  d: string;
  at: (along: number) => Place;
}

/** Straight runs through `points`, each corner between them rounded by `r`. */
export function track(points: readonly Point[], r: number): Track {
  const pieces: Track[] = [];
  let [x, y] = points[0]!;
  const lineTo = (tx: number, ty: number): void => {
    const [fx, fy] = [x, y];
    const length = Math.hypot(tx - fx, ty - fy);
    if (length > 0.001)
      pieces.push({
        length,
        d: `L${tx} ${ty}`,
        at: (s) => [
          fx + ((tx - fx) * s) / length,
          fy + ((ty - fy) * s) / length,
          Math.abs(ty - fy) / length,
        ],
      });
    [x, y] = [tx, ty];
  };
  points.slice(1).forEach(([px, py], i) => {
    const after = points[i + 2];
    if (!after) return lineTo(px, py);
    const [ix, iy] = [Math.sign(px - points[i]![0]), Math.sign(py - points[i]![1])];
    const [ox, oy] = [Math.sign(after[0] - px), Math.sign(after[1] - py)];
    lineTo(px - ix * r, py - iy * r);
    const [fx, fy] = [x, y];
    const [cx, cy] = [fx + ox * r, fy + oy * r];
    const [tx, ty] = [px + ox * r, py + oy * r];
    const turn = (Math.PI / 2) * r;
    pieces.push({
      length: turn,
      d: `A${r} ${r} 0 0 ${ix * oy - iy * ox > 0 ? 1 : 0} ${tx} ${ty}`,
      at: (s) => {
        const a = s / r;
        return [
          cx - ox * r * Math.cos(a) + ix * r * Math.sin(a),
          cy - oy * r * Math.cos(a) + iy * r * Math.sin(a),
          iy === 0 ? a / (Math.PI / 2) : 1 - a / (Math.PI / 2),
        ];
      },
    });
    [x, y] = [tx, ty];
  });
  return {
    length: pieces.reduce((n, p) => n + p.length, 0),
    d: `M${points[0]!.join(' ')}${pieces.map((p) => p.d).join('')}`,
    at: (along) => {
      let s = Math.max(0, along);
      for (const p of pieces) {
        if (s <= p.length) return p.at(s);
        s -= p.length;
      }
      return pieces.at(-1)!.at(pieces.at(-1)!.length);
    },
  };
}

/** Where a run of words lies: along the tape, or against it so that it reads. */
interface Words {
  points: readonly Point[];
  /** How far along the money's tape it begins, going the tape's way. */
  from: number;
  against: boolean;
}
export interface Way {
  wide: number;
  tall: number;
  tape: number;
  chip: { w: number; h: number };
  /** What was asked, from the seller to the buyer, and what was paid, back again. */
  asked: Track;
  paid: Track;
  /** How much of the first tape is out before the page has moved. */
  start: number;
  /** Where its words begin. */
  lead: number;
  words: readonly Words[];
  /** Along the whole way: each of the buyer's checks, and the place in the books. */
  marks: { checks: readonly number[]; found: number };
}

function wayOf(way: {
  wide: number;
  tall: number;
  tape: number;
  chip: { w: number; h: number };
  r: number;
  asked: readonly Point[];
  paid: readonly Point[];
  startsAt: number;
  leadAt: number;
  /** Where on its last run the first tape comes by each of the buyer's checks. */
  checks: readonly number[][];
  words: readonly Words[];
}): Way {
  const asked = track(way.asked, way.r);
  const paid = track(way.paid, way.r);
  const left = way.asked[0]![0];
  const end = way.asked.at(-1)!;
  return {
    ...way,
    asked,
    paid,
    start: way.startsAt - left,
    lead: way.leadAt - left,
    marks: {
      checks: way.checks.map(([x = 0, y = 0]) => asked.length - Math.hypot(end[0] - x, end[1] - y)),
      found: asked.length + paid.length - 30,
    },
  };
}

export const WAYS = {
  desk: wayOf({
    wide: 1200,
    tall: 2270,
    tape: 42,
    chip: { w: 148, h: 58 },
    r: 60,
    asked: [
      [-1400, 470],
      [540, 470],
      [540, 590],
      [20, 590],
      [20, 910],
      [1040, 910],
    ],
    paid: [
      [1040, 910],
      [1100, 910],
      [1100, 1480],
      [60, 1480],
      [60, 1970],
      [740, 1970],
    ],
    startsAt: -46,
    leadAt: 0,
    checks: [88, 370, 652, 934].map((x) => [x, 910]),
    words: [
      {
        points: [
          [120, 1480],
          [1040, 1480],
        ],
        from: 60 * Math.PI + 450,
        against: true,
      },
    ],
  }),
  phone: wayOf({
    wide: 350,
    tall: 2640,
    tape: 30,
    chip: { w: 112, h: 44 },
    r: 36,
    asked: [
      [-300, 350],
      [350, 350],
      [350, 422],
      [12, 422],
      [12, 494],
      [350, 494],
      [350, 566],
      [12, 566],
      [12, 1130],
    ],
    paid: [
      [12, 1130],
      [12, 2372],
      [114, 2372],
    ],
    startsAt: 40,
    leadAt: -14,
    checks: [929, 975, 1021, 1067].map((y) => [12, y]),
    words: [
      {
        points: [
          [12, 1160],
          [12, 2320],
        ],
        from: 30,
        against: false,
      },
    ],
  }),
} as const satisfies Record<string, Way>;

/** JetBrains Mono: every character is six tenths of its size wide. */
export const ADVANCE = 0.6;

/** The size at which `count` characters just fill the first tape. */
export const sizeFor = (way: Way, count: number): number =>
  (way.asked.length - way.lead - 8) / (count * ADVANCE);

/**
 * How far along the way the number is when the reader has come `q`, 0 to 1.
 *
 * Across the page takes scrolling too, so a place on the way counts for how far
 * down it is and for how far along: the number keeps moving on a level run, and
 * is never far from where the reader is looking.
 */
export function alongAt(way: Way, q: number): number {
  const total = way.asked.length + way.paid.length;
  const y = (s: number) => placeAt(way, s)[1];
  const [top, end] = [y(way.start), y(total)];
  const share = (s: number) =>
    (0.6 * (y(s) - top)) / (end - top) + (0.4 * (s - way.start)) / (total - way.start);
  if (q <= 0) return way.start;
  if (q >= 1) return total;
  let [lo, hi] = [way.start, total];
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (share(mid) < q) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export const placeAt = (way: Way, along: number): Place =>
  along <= way.asked.length ? way.asked.at(along) : way.paid.at(along - way.asked.length);

/** How much of the way to the hand the number goes in one frame. */
const FOLLOW = 0.16;
/** Where on the screen the reader is taken to be looking. */
const EYE = 0.6;

export function initHow(): void {
  const root = document.querySelector<HTMLElement>('[data-how]');
  if (!root) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* Without motion the way stands drawn to its end, as the build left it. */
  if (still) return;
  const map = root.querySelector<HTMLElement>('[data-map]')!;
  const checks = [...root.querySelectorAll<HTMLElement>('[data-check]')];
  const small = matchMedia('(max-width: 56.25em)');

  const drawn = (['desk', 'phone'] as const).map((name) => {
    const way: Way = WAYS[name];
    const svg = root.querySelector<SVGSVGElement>(`[data-way="${name}"]`)!;
    const get = <T extends SVGElement>(sel: string) => svg.querySelector<T>(sel)!;
    const all = (sel: string) => [...svg.querySelectorAll<SVGTextPathElement>(sel)];
    const line = all('[data-line] tspan');
    const text = line.map((t) => t.textContent!);
    const words = all('[data-words]').map((el) => ({ el, text: el.textContent! }));
    const size = Number(svg.dataset.size);
    return {
      way,
      asked: get('[data-asked]'),
      paid: get('[data-paid]'),
      chip: get('[data-number]'),
      line,
      text,
      words,
      step: size * ADVANCE,
      wordStep: Number(svg.dataset.wordSize) * ADVANCE,
      written: -1,
    };
  });

  let target = 0;
  let shown = -1;
  let frame = 0;

  const aim = (): void => {
    const { way } = drawn[small.matches ? 1 : 0]!;
    const { top, height } = map.getBoundingClientRect();
    const scale = height / way.tall;
    const from = placeAt(way, way.start)[1];
    const to = placeAt(way, way.asked.length + way.paid.length)[1];
    const q = ((window.innerHeight * EYE - top) / scale - from) / (to - from);
    target = Math.min(1, Math.max(0, q));
  };

  const draw = (): void => {
    const d = drawn[small.matches ? 1 : 0]!;
    const { way } = d;
    const along = alongAt(way, shown);
    const [x, y, upright] = placeAt(way, along);
    /* It turns with the tape, and is never carried upside down. */
    const turn = (90 * upright).toFixed(2);
    d.chip.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${turn})`);
    const out = Math.min(along, way.asked.length);
    const back = Math.max(0, along - way.asked.length);
    d.asked.style.strokeDashoffset = (way.asked.length - out).toFixed(2);
    /* With nothing paid there is no tape at all, not a hair of one. */
    d.paid.style.visibility = back > 0 ? '' : 'hidden';
    d.paid.style.strokeDashoffset = (way.paid.length - back).toFixed(2);

    /* The words are there as far as the tape is. */
    const n = Math.max(0, Math.floor((out - way.lead) / d.step));
    if (n !== d.written) {
      d.written = n;
      const [body = '', ref = ''] = d.text;
      d.line[0]!.textContent = body.slice(0, n);
      d.line[1]!.textContent = ref.slice(0, Math.max(0, n - body.length));
    }
    d.words.forEach(({ el, text }, i) => {
      const { from, against } = way.words[i]!;
      const count = Math.min(text.length, Math.max(0, Math.floor((back - from) / d.wordStep)));
      const hidden = against ? text.length - count : 0;
      const now = against ? text.slice(hidden) : text.slice(0, count);
      if (el.textContent === now) return;
      el.textContent = now;
      el.setAttribute('startOffset', String(hidden * d.wordStep));
    });
    checks.forEach((c, i) => c.toggleAttribute('data-on', along >= way.marks.checks[i]!));
    root.toggleAttribute('data-found', along >= way.marks.found);
  };

  const step = (): void => {
    frame = 0;
    const gap = target - shown;
    /* Coming from far away there is nobody to follow. */
    const near = Math.abs(gap) < 0.0004 || Math.abs(gap) > 0.5;
    shown = near ? target : shown + gap * FOLLOW;
    draw();
    if (shown !== target) frame = requestAnimationFrame(step);
  };
  const go = (): void => {
    aim();
    if (target !== shown) frame ||= requestAnimationFrame(step);
  };
  const settle = (): void => {
    aim();
    shown = target;
    draw();
  };
  settle();
  window.addEventListener('scroll', go, { passive: true });
  small.addEventListener('change', settle);
  new ResizeObserver(settle).observe(map);
}
