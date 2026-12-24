/**
 * The Validator and node services page: a walk down a row of machines to the one
 * the money is in, a wall of what the node returned, a board of lamps, and a
 * history that is pruned.
 */
import { along } from './landing-request';
import { part } from './landing-route';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

/* ------------------------------------------------------------ the room */

/**
 * The room in metres. The reader stands at x = 0 and looks along z; the machines
 * stand in one row to the right, their fronts in the plane x = `wall`.
 */
export const ROOM = {
  eye: 1.7,
  wall: 1.5,
  tall: 2.7,
  pitch: 1.3,
  front: 1.2,
  racks: 26,
  far: 40,
} as const;
/** The machine the money is in, counted from one, and how far before it the reader stops. */
export const MINE = 12;
export const STOP = 2.25;
const NEAR = 0.22;
const at = (rack: number): number => (rack - 1) * ROOM.pitch;
export const WALK = at(MINE) - STOP;
/** The drawer: how high it sits, and how deep into its machine it starts. */
export const DRAWER = { top: 1.5, bottom: 1.08, depth: 0.95, inset: 0.12 } as const;

export interface View {
  width: number;
  height: number;
  /** 0 at the door, 1 in front of the machine. */
  walked: number;
  /** 0 shut, 1 all the way out. */
  pulled: number;
  /** Where the drawer's left end comes to rest, in pixels from the left. */
  edge: number;
}
type Point = readonly [x: number, y: number, z: number];

export function lens({ width, height, walked }: Pick<View, 'width' | 'height' | 'walked'>) {
  const narrow = width < 900;
  const f = height * (narrow ? 0.98 : 1.25);
  const vx = width * (narrow ? 0.3 : 0.45);
  const vy = height * (narrow ? 0.62 : 0.61);
  const z0 = WALK * walked;
  /* A step is a step: the eye goes up and down a little on the way. */
  const eye = ROOM.eye + Math.abs(Math.sin(walked * Math.PI * 9)) * 0.028 * (walked < 1 ? 1 : 0);
  const put = ([x, y, z]: Point): [number, number] => {
    const d = Math.max(NEAR, z - z0);
    return [vx + (f * x) / d, vy - (f * (y - eye)) / d];
  };
  return { put, f, vx, vy, z0 };
}

/** Which bars of a digit are lit, in the order top, two left and right, middle, two, bottom. */
const BARS: readonly string[] = [
  '1110111',
  '0010010',
  '1011101',
  '1011011',
  '0111010',
  '1101011',
  '1101111',
  '1010010',
  '1111111',
  '1111011',
];
/** The bars of a digit in a box one wide and two high, from its lower left corner. */
const T = 0.2;
const BOX: readonly (readonly [number, number, number, number])[] = [
  [0, 2 - T, 1, 2],
  [0, 1, T, 2],
  [1 - T, 1, 1, 2],
  [0, 1 - T / 2, 1, 1 + T / 2],
  [0, 0, T, 1],
  [1 - T, 0, 1, 1],
  [0, 0, 1, T],
];
export const digitBars = (d: number) => BOX.filter((_, i) => BARS[d]![i] === '1');

const n = (v: number): string => v.toFixed(1);

export type Layer =
  | 'floor'
  | 'joints'
  | 'shade'
  | 'machines'
  | 'gaps'
  | 'units'
  | 'steady'
  | 'blink'
  | 'other'
  | 'numbers'
  | 'mine'
  | 'hole'
  | 'top'
  | 'end';
/** Every shape of the room as one path a colour, and the drawer's front as a box. */
export function roomAt(view: View): {
  d: Record<Layer, string>;
  drawer: { x: number; y: number; width: number; height: number };
} {
  const { put, f, vx, z0 } = lens(view);
  const d = Object.fromEntries(
    (
      [
        'floor',
        'joints',
        'shade',
        'machines',
        'gaps',
        'units',
        'steady',
        'blink',
        'other',
        'numbers',
        'mine',
        'hole',
        'top',
        'end',
      ] as Layer[]
    ).map((l) => [l, '']),
  ) as Record<Layer, string>;
  const quad = (layer: Layer, ...points: [Point, Point, Point, Point]): void => {
    if (points.every(([, , z]) => z - z0 <= NEAR)) return;
    d[layer] += `M${points.map((p) => put(p).map(n).join(' ')).join('L')}Z`;
  };
  /** A rectangle on the machines' fronts. */
  const front = (layer: Layer, z1: number, y1: number, z2: number, y2: number): void =>
    quad(layer, [ROOM.wall, y1, z1], [ROOM.wall, y1, z2], [ROOM.wall, y2, z2], [ROOM.wall, y2, z1]);
  /** A rectangle on the floor. */
  const flat = (layer: Layer, x1: number, z1: number, x2: number, z2: number): void =>
    quad(layer, [x1, 0, z1], [x2, 0, z1], [x2, 0, z2], [x1, 0, z2]);

  const start = z0 + NEAR;
  flat('floor', -80, start, 80, ROOM.far);
  for (let x = -22; x <= 6; x++) flat('joints', x * 1.1, start, x * 1.1 + 0.022, ROOM.far);
  for (let i = Math.floor(start / 1.3); i * 1.3 < ROOM.far; i++)
    if (i * 1.3 > start) flat('joints', -80, i * 1.3, 80, i * 1.3 + 0.03);

  flat('shade', ROOM.wall - 0.62, start, ROOM.wall, at(ROOM.racks) + ROOM.front);

  for (let rack = Math.max(1, Math.floor(z0 / ROOM.pitch)); rack <= ROOM.racks; rack++) {
    const z = at(rack);
    if (z + ROOM.pitch - z0 <= NEAR) continue;
    front('gaps', z - (ROOM.pitch - ROOM.front), 0, z + ROOM.front, ROOM.tall);
    front('machines', z, 0.06, z + ROOM.front, ROOM.tall);
    const mine = rack === MINE;
    const far = z - z0 > 15;
    const size = 0.105;
    [Math.floor(rack / 10), rack % 10].forEach((digit, i) => {
      for (const [a, b, c, e] of digitBars(digit))
        front(
          mine ? 'mine' : 'numbers',
          /* The far end of a machine is its left for whoever faces it. */
          z + ROOM.front - 0.12 - i * 0.17 - a * size,
          2.3 + b * size,
          z + ROOM.front - 0.12 - i * 0.17 - c * size,
          2.3 + e * size,
        );
    });
    for (let u = 0; u < 13; u++) {
      const y = 0.24 + u * 0.148;
      if (mine && y > DRAWER.bottom - 0.12 && y < DRAWER.top) continue;
      front('units', z + 0.08, y, z + ROOM.front - 0.08, y + (far ? 0.1 : 0.118));
      const seed = (rack * 31 + u * 17) % 23;
      const lamps = 1 + (seed % 3);
      for (let l = 0; l < lamps; l++) {
        const from = z + 0.14 + l * 0.085;
        front(
          seed % 7 === 0 ? 'other' : (seed + l) % 4 === 0 ? 'blink' : 'steady',
          from,
          y + 0.036,
          from + 0.05,
          y + 0.082,
        );
      }
      if (seed % 5 === 1)
        front('steady', z + 0.62, y + 0.044, z + 0.62 + 0.04 * (seed % 11), y + 0.074);
    }
  }

  /* The drawer comes out of the wall into the aisle; its long side faces the reader. */
  const z = at(MINE) + DRAWER.inset;
  const depth = z - z0;
  const home = (view.edge - vx) * (depth / f);
  const x = ROOM.wall + (home - ROOM.wall) * view.pulled;
  const { top, bottom } = DRAWER;
  front('hole', z, bottom, z + DRAWER.depth, top);
  if (view.pulled > 0)
    quad(
      'top',
      [x, top, z],
      [ROOM.wall, top, z],
      [ROOM.wall, top, z + DRAWER.depth],
      [x, top, z + DRAWER.depth],
    );
  /* Its short side is what shows of it while it is shut. */
  if (x > 0)
    quad(
      'end',
      [x, top, z],
      [x, top, z + DRAWER.depth],
      [x, bottom, z + DRAWER.depth],
      [x, bottom, z],
    );
  const [left, upper] = put([x, top, z]);
  const [right, lower] = put([ROOM.wall, bottom, z]);
  return {
    d,
    drawer: { x: left, y: upper, width: Math.max(0, right - left), height: lower - upper },
  };
}

/** The walk takes most of the scene, and the drawer the rest of it. */
export const strideAt = (k: number) => ({
  walked: Math.min(1, k / 0.6),
  pulled: part(k, 0.66, 0.9),
});
/** How wide the sum and its coin are, when they are drawn on a drawer 100 high. */
export const WORDS = 311;
/** What stands on the drawer, scaled to its height, or to the screen when that is narrower. */
export function onDrawer(box: { x: number; y: number; height: number }, room: number): string {
  const scale = Math.min(box.height, (room / WORDS) * 100) / 100;
  return `translate(${n(box.x)} ${n(box.y + (box.height - scale * 100) / 2)}) scale(${scale.toFixed(4)})`;
}

export function initRoom(): void {
  const section = document.querySelector<HTMLElement>('[data-room]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  const svg = pin?.querySelector<SVGSVGElement>('svg');
  if (!section || !pin || !svg) return;
  const paths = [...svg.querySelectorAll<SVGPathElement>('[data-layer]')];
  const box = svg.querySelector<SVGRectElement>('[data-drawer]')!;
  const words = svg.querySelector<SVGGElement>('[data-words]')!;
  const clip = svg.querySelector<SVGRectElement>('[data-clip]')!;
  const day = svg.querySelector<SVGElement>('[data-arrived]')!;
  const head = section.querySelector<HTMLElement>('h1')!;
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  const moves = !still();
  if (moves) section.dataset.held = '';
  let frame = 0;
  let was = '';
  const draw = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - (parseFloat(getComputedStyle(pin).top) || 0);
    const k = moves ? along(top, section.offsetHeight - pin.offsetHeight) : 1;
    const { clientWidth: width, clientHeight: height } = pin;
    const key = `${width} ${height} ${k.toFixed(5)}`;
    if (key === was) return;
    was = key;
    const { left } = head.getBoundingClientRect();
    const edge = Math.max(24, left - pin.getBoundingClientRect().left);
    const { d, drawer } = roomAt({ width, height, edge, ...strideAt(k) });
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    for (const p of paths) p.setAttribute('d', d[p.dataset.layer as Layer]);
    for (const a of ['x', 'y', 'width', 'height'] as const) box.setAttribute(a, n(drawer[a]));
    /* Coming out, it shows as much as fits on it. */
    const { pulled } = strideAt(k);
    box.style.display = words.style.display = pulled > 0 ? '' : 'none';
    clip.setAttribute('width', n((drawer.width / drawer.height) * 100));
    words.setAttribute('transform', onDrawer(drawer, width - edge - 12));
    const wide = (Math.min(drawer.width, width - drawer.x) / drawer.height) * 100;
    day.setAttribute('x', n(wide - 26));
    day.style.opacity = String(Math.min(1, Math.max(0, (wide - 520) / 60)));
    const out = pulled > 0.55;
    says.forEach((s, i) => s.toggleAttribute('data-on', i === Number(out)));
  };
  draw();
  section.dataset.drawn = '';
  if (moves)
    addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}

/* ------------------------------------------------------------ the wall */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
/** How the text is moved so that `found` fills the frame's width, its middle in the middle. */
export function closeUp(
  frame: Pick<Box, 'width' | 'height'>,
  found: Box,
): { x: number; y: number; scale: number } {
  const scale = Math.min(
    (frame.width * 0.8) / found.width,
    (frame.height * 0.42) / found.height,
    11,
  );
  return {
    scale,
    x: frame.width / 2 - (found.x + found.width / 2) * scale,
    y: frame.height / 2 - (found.y + found.height / 2) * scale,
  };
}

export function initWall(): void {
  const root = document.querySelector<HTMLElement>('[data-wall]');
  if (!root) return;
  const frame = root.querySelector<HTMLElement>('[data-frame]')!;
  const text = root.querySelector<HTMLElement>('[data-text]')!;
  const picks = [...root.querySelectorAll<HTMLButtonElement>('[data-pick]')];
  const notes = [...root.querySelectorAll<HTMLElement>('[data-note]')];
  const back = root.querySelector<HTMLButtonElement>('[data-whole]')!;
  let on: string | null = null;
  let where = { x: 0, y: 0, scale: 1 };
  const css = ({ x, y, scale }: typeof where): string =>
    `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${scale.toFixed(4)})`;
  const go = (pick: string | null, slow = true): void => {
    on = pick;
    let to = { x: 0, y: 0, scale: 1 };
    for (const f of text.querySelectorAll<HTMLElement>('[data-found]')) {
      const here = f.dataset.found === pick;
      f.toggleAttribute('data-on', here);
      if (here)
        to = closeUp(
          { width: frame.clientWidth, height: frame.clientHeight },
          { x: f.offsetLeft, y: f.offsetTop, width: f.offsetWidth, height: f.offsetHeight },
        );
    }
    root.toggleAttribute('data-close', pick !== null);
    text.style.transform = css(to);
    if (slow && !still()) {
      /* From one place to another it steps back first, so the reader sees how much there is. */
      const half = Math.max(1, Math.min(where.scale, to.scale) * 0.4);
      const mid = {
        scale: half,
        x: Math.min(0, ((where.x / where.scale + to.x / to.scale) / 2) * half),
        y: Math.min(0, ((where.y / where.scale + to.y / to.scale) / 2) * half),
      };
      const far = where.scale > 1 && to.scale > 1;
      text.animate(
        [
          { transform: css(where), easing: 'cubic-bezier(0.5, 0, 0.6, 1)' },
          ...(far ? [{ transform: css(mid), easing: 'cubic-bezier(0.4, 0, 0.1, 1)' }] : []),
          { transform: css(to) },
        ],
        { duration: far ? 1300 : 1100, easing: 'cubic-bezier(0.5, 0, 0.1, 1)' },
      );
    }
    where = to;
    for (const p of picks) {
      p.setAttribute('aria-pressed', String(p.dataset.pick === pick));
      if (p.dataset.pick === pick) p.dataset.known = '';
    }
    for (const o of notes) {
      const here = o.dataset.note === (pick ?? '');
      if (here && o.hidden) again(o, 'data-new');
      o.hidden = !here;
    }
    back.hidden = pick === null;
  };
  root.dataset.ready = '';
  for (const p of picks) {
    p.disabled = false;
    p.addEventListener('click', () => {
      seen.disconnect();
      go(p.dataset.pick!);
    });
  }
  back.addEventListener('click', () => {
    go(null);
    picks[0]!.focus({ preventScroll: true });
  });
  /* Once, by itself, when the wall is in the middle of the screen. */
  let wait = 0;
  const seen = new IntersectionObserver(
    ([e]) => {
      clearTimeout(wait);
      if (!e!.isIntersecting) return;
      wait = window.setTimeout(() => {
        seen.disconnect();
        if (on === null) go(picks[0]!.dataset.pick!);
      }, 900);
    },
    { rootMargin: '-48% 0px -48% 0px' },
  );
  if (!still()) seen.observe(frame);
  go(null, false);
  let width = frame.clientWidth;
  new ResizeObserver(() => {
    if (frame.clientWidth === width) return;
    width = frame.clientWidth;
    go(on, false);
  }).observe(frame);
}

/* ------------------------------------------------------------ the lamps */

export interface Told {
  reference: string;
  name: string;
  sum: string;
  says: string;
  note: string;
  word: string;
  lit: boolean;
  waits: boolean;
}
/** The lamp an arrow key goes to: along its row, or to the row above or below. */
export function nextLamp(
  rows: readonly number[],
  [row, col]: readonly [number, number],
  key: string,
): [number, number] | null {
  const to: Record<string, [number, number]> = {
    ArrowLeft: [row, col - 1],
    ArrowRight: [row, col + 1],
    ArrowUp: [row - 1, col],
    ArrowDown: [row + 1, col],
    Home: [row, 0],
    End: [row, (rows[row] ?? 1) - 1],
  };
  const next = to[key];
  if (!next || next[0] < 0 || next[0] >= rows.length || next[1] < 0) return null;
  const there = Math.min(next[1], rows[next[0]]! - 1);
  return there === col && next[0] === row ? null : [next[0], there];
}

export function initLamps(): void {
  const root = document.querySelector<HTMLElement>('[data-lamps]');
  if (!root) return;
  const told = JSON.parse(root.dataset.lamps!) as Told[];
  const after = JSON.parse(root.dataset.after!) as Pick<Told, 'says' | 'note' | 'word'>;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-row]')].map((r) => [
    ...r.querySelectorAll<HTMLButtonElement>('[data-lamp]'),
  ]);
  const lamps = rows.flat();
  const out = (name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!;
  const yes = out('yes') as HTMLButtonElement;
  let on = lamps.findIndex((l) => l.getAttribute('aria-pressed') === 'true');
  const show = (i: number): void => {
    const t = told[i]!;
    for (const l of lamps) {
      l.setAttribute('aria-pressed', String(l === lamps[i]));
      l.tabIndex = l === lamps[i] ? 0 : -1;
    }
    out('ref').textContent = t.reference;
    out('name').textContent = t.name;
    out('sum').textContent = t.sum;
    out('says').textContent = t.says;
    out('note').textContent = t.note;
    out('word').textContent = t.word;
    root.toggleAttribute('data-unlit', !t.lit);
    yes.hidden = !t.waits;
    if (i !== on) again(out('told'), 'data-new');
    on = i;
  };
  lamps.forEach((l, i) => {
    l.disabled = false;
    l.addEventListener('click', () => show(i));
  });
  rows.forEach((row, y) =>
    row.forEach((l, x) =>
      l.addEventListener('keydown', (e) => {
        const to = nextLamp(
          rows.map((r) => r.length),
          [y, x],
          e.key,
        );
        if (!to) return;
        e.preventDefault();
        const next = rows[to[0]]![to[1]]!;
        next.focus();
        show(lamps.indexOf(next));
      }),
    ),
  );
  yes.addEventListener('click', () => {
    const lamp = lamps[on]!;
    told[on] = { ...told[on]!, ...after, lit: true, waits: false };
    lamp.toggleAttribute('data-lit', true);
    lamp.setAttribute('aria-label', lamp.getAttribute('aria-label')!.replace(/:.*/, ': lit'));
    again(lamp, 'data-now');
    show(on);
    again(out('told'), 'data-new');
    lamp.focus({ preventScroll: true });
  });
  show(on);
  if (still()) return;
  /* They come on month by month, once, when the board is in the middle of the screen. */
  root.dataset.off = '';
  const seen = new IntersectionObserver(
    ([e]) => {
      if (!e!.isIntersecting) return;
      seen.disconnect();
      delete root.dataset.off;
      root.dataset.coming = '';
    },
    { rootMargin: '-45% 0px -45% 0px' },
  );
  seen.observe(out('board'));
}

/* ---------------------------------------------------------- the pruning */

export function initPrune(): void {
  const root = document.querySelector<HTMLElement>('[data-prune]');
  if (!root) return;
  const ways = [...root.querySelectorAll<HTMLButtonElement>('[data-way]')];
  const answers = [...root.querySelectorAll<HTMLElement>('[data-answer]')];
  let wait = 0;
  const show = (way: string): void => {
    clearTimeout(wait);
    for (const w of ways) w.setAttribute('aria-pressed', String(w.dataset.way === way));
    /* What is written down is written while the history still stands. */
    const first = way === 'written' && root.dataset.prune === 'lost';
    const tell = (): void => {
      root.dataset.prune = way;
      for (const a of answers) {
        const here = a.dataset.answer === way;
        if (here && a.hidden) again(a, 'data-new');
        a.hidden = !here;
      }
    };
    if (!first || still()) return tell();
    root.dataset.prune = 'before';
    wait = window.setTimeout(tell, 620);
  };
  for (const w of ways) {
    w.disabled = false;
    w.addEventListener('click', () => show(w.dataset.way!));
  }
}
