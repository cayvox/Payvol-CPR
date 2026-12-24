/**
 * The Treasury page: a shelf that a year goes past on, a sheet that answers what
 * it is asked, two halves that fit only while they say the same, and a request
 * that closes by itself.
 */
import { along } from './landing-request';
import { part } from './landing-route';
import type { RequestInput } from './product/request-shape';
import {
  NUMBER,
  dayAfter,
  edited,
  numberOf,
  refusedOn,
  written,
  type Edit,
} from './product/treasury-ask';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

/* ------------------------------------------------------------ the shelf */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const COLOURS = ['deep', 'sky', 'white', 'pine', 'deep', 'blue', 'white', 'sky', 'pine'] as const;
export const GAP = 8;
/** Three binders a month, September to September; one unit is a pixel on a laptop. */
export const SHELF = Array.from({ length: 39 }, (_, i) => ({
  number: numberOf(NUMBER - 2 + i),
  ours: i === 2,
  width: i === 2 ? 150 : 96 + ((i * 37) % 5) * 11,
  height: i === 2 ? 520 : 408 + ((i * 53) % 7) * 17,
  colour: COLOURS[(i * 4) % COLOURS.length]!,
}));
const startOf = (i: number): number => SHELF.slice(0, i).reduce((x, b) => x + b.width + GAP, 0);
/** How far the shelf runs from the first binder to the last. */
export const RUN = startOf(SHELF.length) - GAP;
/** Where the middle of the one binder stands. */
export const OURS = startOf(2) + SHELF[2]!.width / 2;

export function shelfAt(k: number) {
  return {
    /** How much of the year is behind us. */
    pan: part(k, 0.04, 0.44) - part(k, 0.52, 0.7),
    lift: part(k, 0.7, 0.8),
    turn: part(k, 0.76, 0.95),
  };
}
/** Which sentence stands under the shelf. */
export const saidAt = (k: number): 0 | 1 | 2 | 3 =>
  k < 0.06 ? 0 : k < 0.47 ? 1 : k < 0.76 ? 2 : 3;
/** The month the shelf has reached, September 2026 to September 2027. */
export function monthAt(pan: number): string {
  const m = 8 + Math.round(Math.min(1, Math.max(0, pan)) * 12);
  return `${MONTHS[m % 12]} ${2026 + Math.floor(m / 12)}`;
}

export function initShelf(): void {
  const section = document.querySelector<HTMLElement>('[data-shelf]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || still()) return;
  section.dataset.held = '';
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  const month = section.querySelector<HTMLElement>('[data-month]')!;
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
    const k = along(top, section.offsetHeight - pin.offsetHeight);
    const at = shelfAt(k);
    for (const [name, value] of Object.entries(at))
      section.style.setProperty(`--${name}`, value.toFixed(4));
    says.forEach((s, i) => s.toggleAttribute('data-on', i === saidAt(k)));
    /* Going back along the shelf is looking, not time running backwards. */
    const now = monthAt(k > 0.46 ? 1 : at.pan);
    if (month.textContent !== now) month.textContent = now;
  };
  draw();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}

/* ------------------------------------------------------------ the questions */

export function initSheet(): void {
  const root = document.querySelector<HTMLElement>('[data-sheet]');
  if (!root) return;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-asks]')];
  const rows = [...root.querySelectorAll<HTMLElement>('[data-row]')];
  const about = root.querySelector<HTMLElement>('[data-about]')!;
  root.dataset.live = '';
  for (const b of buttons) {
    b.disabled = false;
    b.addEventListener('click', () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      let found = false;
      for (const r of rows) {
        const it = r.dataset.row === b.dataset.asks;
        found ||= it;
        r.toggleAttribute('data-now', it);
        if (it) r.setAttribute('data-read', '');
      }
      root.toggleAttribute('data-silent', !found);
      about.querySelector('[data-word]')!.textContent = b.dataset.word!;
      about.querySelector('[data-why]')!.textContent = b.dataset.why!;
      again(about, 'data-new');
    });
  }
}

/* ------------------------------------------------------------ the halves */

/**
 * The tear between the halves, from top to bottom, in hundredths of the sheet's
 * width. Every character of the identifier moves it: eight of them set where it
 * wanders, and each one roughens its own place.
 */
export function tearOf(digest: string): number[] {
  const at = [...digest].map((c) => Number.parseInt(c, 16) / 15);
  return at.map((rough, i) => {
    const step = Math.floor(i / 8);
    const from = at[step * 8]!;
    const to = at[Math.min(step * 8 + 8, 63)]!;
    return 50 + ((from + (to - from) * ((i % 8) / 8)) * 0.8 + rough * 0.2 - 0.5) * 13;
  });
}
const down = (i: number): string => ((i / 63) * 100).toFixed(2);
export const leftHalf = (tear: readonly number[]): string =>
  `polygon(0% 0%,${tear.map((x, i) => `${x.toFixed(2)}% ${down(i)}%`).join(',')},0% 100%)`;
export const rightHalf = (tear: readonly number[]): string =>
  `polygon(100% 0%,${tear.map((x, i) => `${x.toFixed(2)}% ${down(i)}%`).join(',')},100% 100%)`;
/** How far the right half has to stay away so that the two touch and never overlap. */
export const apart = (left: readonly number[], right: readonly number[]): number =>
  Math.max(...left.map((x, i) => x - right[i]!), 0);

export function initHalves(): void {
  const root = document.querySelector<HTMLElement>('[data-halves]');
  if (!root) return;
  const ask = JSON.parse(root.dataset.halves!) as RequestInput;
  const kept = written(ask).digest;
  const other = root.querySelector<HTMLElement>('[data-other]')!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-edit]')];
  const word = root.querySelector<HTMLElement>('[data-word]')!;
  const id = root.querySelector<HTMLElement>('[data-id]')!;
  for (const b of buttons) {
    b.disabled = false;
    b.addEventListener('click', () => {
      const edit = (b.dataset.edit || null) as Edit | null;
      const { digest } = written(edited(ask, edit));
      const tear = tearOf(digest);
      other.style.clipPath = rightHalf(tear);
      root.style.setProperty('--apart', apart(tearOf(kept), tear).toFixed(2));
      root.toggleAttribute('data-torn', digest !== kept);
      other.querySelectorAll<HTMLElement>('[data-part]').forEach((el) => {
        const on = el.dataset.part === edit;
        el.toggleAttribute('data-changed', on);
        el.textContent = on ? el.dataset.then! : el.dataset.was!;
      });
      word.textContent = digest === kept ? 'It fits.' : 'It does not fit.';
      id.textContent = shortId(digest);
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
    });
  }
}
export const shortId = (digest: string): string => `${digest.slice(0, 8)}…${digest.slice(-8)}`;

/* ------------------------------------------------------------ the days */

export const YEAR = 365;
export const dayName = (d: Date): string =>
  `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

export interface Told {
  word: string;
  why: string;
  closed: boolean;
}
export function toldOn(ask: RequestInput, n: number): Told {
  const code = refusedOn(ask, n);
  if (!code) {
    const until = new Date(ask.expiry!);
    return {
      word: 'Payable.',
      why: `Its last moment is ${dayName(until)}, ${until.toISOString().slice(11, 16)} UTC.`,
      closed: false,
    };
  }
  if (code !== 'EXPIRED') throw new Error(`treasury: refused with ${code}, not for its age.`);
  return {
    word: 'Closed.',
    why: `validate() answers ${code}. A wallet that asks it has nothing to offer you.`,
    closed: true,
  };
}

export function initDays(): void {
  const root = document.querySelector<HTMLElement>('[data-days]');
  if (!root) return;
  const ask = JSON.parse(root.dataset.days!) as RequestInput;
  const range = root.querySelector<HTMLInputElement>('input')!;
  const to = [...root.querySelectorAll<HTMLButtonElement>('[data-day]')];
  const set = (name: string, text: string): void => {
    const el = root.querySelector<HTMLElement>(`[data-${name}]`)!;
    if (el.textContent !== text) el.textContent = text;
  };
  const show = (): void => {
    const n = Number(range.value);
    const told = toldOn(ask, n);
    const day = dayName(dayAfter(n));
    root.style.setProperty('--day', String(n));
    root.toggleAttribute('data-closed', told.closed);
    range.setAttribute('aria-valuetext', `${day}. ${told.word}`);
    set('date', day);
    set('word', told.word);
    set('why', told.why);
    for (const b of to) b.setAttribute('aria-pressed', String(Number(b.dataset.day) === n));
  };
  range.addEventListener('input', show);
  for (const b of to) {
    b.disabled = false;
    b.addEventListener('click', () => {
      range.value = b.dataset.day!;
      show();
    });
  }
  range.disabled = false;
  show();
}
