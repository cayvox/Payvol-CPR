/**
 * The Agent payments page: a city that goes dark until two programs are left,
 * six fields in any order, a belt that sorts by the word it is refused with, and
 * a limit the reader draws.
 */
import { along } from './landing-request';
import { part } from './landing-route';
import {
  FIELDS,
  NIGHT,
  answerTo,
  identified,
  inUnits,
  under,
  type Fault,
  type Field,
} from './product/night-jobs';
import type { RequestInput } from './product/request-shape';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

/* ------------------------------------------------------------ the city */

export interface House {
  x: number;
  width: number;
  height: number;
  fill: string;
  /** The room a program works in, if this house has one. */
  room?: 'asks' | 'pays';
}
/** From far left of the screen to far right of it; the ground is at 600. */
export const CITY: readonly House[] = [
  { x: -620, width: 190, height: 150, fill: '#1b2133' },
  { x: -430, width: 150, height: 230, fill: '#262d42' },
  { x: -280, width: 210, height: 120, fill: '#1b2133' },
  { x: -70, width: 170, height: 190, fill: '#262d42' },
  { x: 100, width: 220, height: 128, fill: '#1b2133' },
  { x: 320, width: 160, height: 182, fill: '#262d42' },
  { x: 480, width: 210, height: 146, fill: '#1b2133' },
  { x: 690, width: 104, height: 206, fill: '#262d42' },
  { x: 794, width: 274, height: 392, fill: '#1b2133', room: 'asks' },
  { x: 1068, width: 122, height: 168, fill: '#262d42' },
  { x: 1190, width: 290, height: 496, fill: '#1b2133', room: 'pays' },
  { x: 1480, width: 170, height: 262, fill: '#262d42' },
  { x: 1650, width: 240, height: 158, fill: '#1b2133' },
  { x: 1890, width: 190, height: 214, fill: '#262d42' },
];
export const ROOM = { width: 222, height: 126, top: 30 };
export const roomOf = (h: House) => ({
  x: h.x + (h.width - ROOM.width) / 2,
  y: 600 - h.height + ROOM.top,
});
const CELL = { width: 24, height: 32, x: 40, y: 50 };
/** Every window of a house that is not a program's room. */
export function windowsOf(h: House): { x: number; y: number }[] {
  const across = Math.floor((h.width - 24) / CELL.x);
  const left = h.x + (h.width - across * CELL.x + (CELL.x - CELL.width)) / 2;
  const from = 600 - h.height + (h.room ? ROOM.top + ROOM.height + 26 : 24);
  const down = Math.floor((600 - from - 10) / CELL.y);
  return Array.from({ length: down * across }, (_, i) => ({
    x: left + (i % across) * CELL.x,
    y: from + Math.floor(i / across) * CELL.y,
  }));
}
/** The order the lights go out in: scattered, and the same on every visit. */
export const goesOut = (i: number, of: number): number =>
  ((i * 7919 + 13) % 997) / 997 + i / of / 1e4;

export function cityAt(k: number) {
  return {
    night: part(k, 0.02, 0.5),
    awake: part(k, 0.44, 0.54),
    ask: part(k, 0.57, 0.75),
    pay: part(k, 0.79, 0.95),
  };
}
export const saidAt = (k: number): 0 | 1 | 2 | 3 =>
  k < 0.44 ? 0 : k < 0.57 ? 1 : k < 0.79 ? 2 : 3;
/** From six in the evening to twelve past three. */
export function clockAt(night: number): string {
  const m = (18 * 60 + Math.round(night * 552)) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
const middle = (room: House['room']) => {
  const { x, y } = roomOf(CITY.find((h) => h.room === room)!);
  return { x: x + ROOM.width / 2, y: y + ROOM.height / 2 };
};
/** Where something thrown from one room to the other is, `t` of the way. */
export function thrown(t: number, back = false): { x: number; y: number } {
  const [from, to] = back ? [middle('pays'), middle('asks')] : [middle('asks'), middle('pays')];
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t - 4 * 104 * t * (1 - t),
  };
}

export function initCity(): void {
  const section = document.querySelector<HTMLElement>('[data-city]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || still()) return;
  section.dataset.held = '';
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  const clock = section.querySelector<HTMLElement>('[data-clock]')!;
  const windows = [...section.querySelectorAll<SVGElement>('[data-window]')];
  const out = windows.map((_, i) => goesOut(i, windows.length));
  const asks = section.querySelector<SVGElement>('[data-ask]')!;
  const pays = section.querySelector<SVGElement>('[data-pay]')!;
  const put = (el: SVGElement, t: number, back: boolean): void => {
    const { x, y } = thrown(t, back);
    el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    el.style.opacity = t > 0.02 && t < 0.985 ? '1' : '0';
  };
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
    const k = along(top, section.offsetHeight - pin.offsetHeight);
    const at = cityAt(k);
    section.style.setProperty('--night', at.night.toFixed(4));
    section.style.setProperty('--awake', at.awake.toFixed(4));
    windows.forEach((w, i) => w.toggleAttribute('data-out', out[i]! < at.night * 1.02));
    put(asks, at.ask, false);
    put(pays, at.pay, true);
    section.toggleAttribute('data-asked', at.ask === 1);
    section.toggleAttribute('data-paid', at.pay === 1);
    says.forEach((s, i) => s.toggleAttribute('data-on', i === saidAt(k)));
    const now = clockAt(at.night);
    if (clock.textContent !== now) clock.textContent = now;
  };
  draw();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}

/* ------------------------------------------------------------ any order */

/** A new order in which no field stays where it was. */
export function shuffled(
  order: readonly Field[],
  random: () => number = Math.random,
): readonly Field[] {
  for (;;) {
    const next = [...order];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [next[i], next[j]] = [next[j]!, next[i]!];
    }
    if (next.every((f, i) => f !== order[i])) return next;
  }
}
export const OTHER = '2.41';

export function initOrder(): void {
  const root = document.querySelector<HTMLElement>('[data-order]');
  if (!root) return;
  const job = JSON.parse(root.dataset.order!) as RequestInput;
  const list = root.querySelector<HTMLElement>('[data-fields]')!;
  const cells = [...root.querySelectorAll<HTMLElement>('[data-cell]')];
  const says = root.querySelector<HTMLElement>('[data-same]')!;
  const mix = root.querySelector<HTMLButtonElement>('[data-mix]')!;
  const turn = root.querySelector<HTMLButtonElement>('[data-turn]')!;
  const amount = list.querySelector<HTMLElement>('[data-field="amount"] [data-value]')!;
  let order: readonly Field[] = [...FIELDS];
  let was = identified(order, job);
  const first = was;
  let times = 0;
  const show = (now: string): void => {
    cells.forEach((c, i) => {
      if (c.textContent === now[i]) return;
      c.textContent = now[i]!;
      again(c, 'data-new');
    });
    was = now;
  };
  const read = (): RequestInput =>
    turn.getAttribute('aria-pressed') === 'true' ? { ...job, amount: OTHER } : job;
  mix.addEventListener('click', () => {
    const rows = [...list.children] as HTMLElement[];
    const before = new Map(rows.map((r) => [r, r.getBoundingClientRect().top]));
    order = shuffled(order);
    for (const f of order) list.append(rows.find((r) => r.dataset.field === f)!);
    if (!still())
      rows.forEach((r) => {
        const by = before.get(r)! - r.getBoundingClientRect().top;
        r.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], {
          duration: 620,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        });
      });
    times += 1;
    const now = identified(order, read());
    const same = now === was;
    show(now);
    says.textContent = same
      ? `Shuffled ${times === 1 ? 'once' : times === 2 ? 'twice' : `${times} times`}. Nothing moved here.`
      : 'It moved.';
  });
  turn.addEventListener('click', () => {
    const on = turn.getAttribute('aria-pressed') !== 'true';
    turn.setAttribute('aria-pressed', String(on));
    const next = read();
    amount.textContent = next.amount!;
    amount.toggleAttribute('data-changed', on);
    show(identified(order, next));
    says.textContent =
      was === first ? 'Always these 64 characters.' : 'One cent more is another request.';
  });
  mix.disabled = turn.disabled = false;
}

/* ------------------------------------------------------------ the belt */

/** What a program can do next. The library gives the word; the rest is the program's. */
export const NEXT: Record<string, string> = {
  valid: 'It is written correctly. Whether to pay it is a rule of yours, not of the library.',
  BAD_AMOUNT: 'Send it back. Guessing what 2,40 means is how 2.40 becomes 240.',
  MISSING_RECIPIENT: 'Stop. There is nobody to pay.',
  EXPIRED: 'Ask for a new one. This one had its time.',
  UNKNOWN_VERSION: 'Stop. Reading it as an older one would be a guess.',
};

export function initBelt(): void {
  const root = document.querySelector<HTMLElement>('[data-belt]');
  if (!root) return;
  const job = JSON.parse(root.dataset.belt!) as RequestInput;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-fault]')];
  const bins = [...root.querySelectorAll<HTMLElement>('[data-bin]')];
  const run = root.querySelector<HTMLElement>('[data-run]')!;
  const word = root.querySelector<HTMLElement>('[data-word]')!;
  const next = root.querySelector<HTMLElement>('[data-next]')!;
  const answer = root.querySelector<HTMLElement>('[data-answer]')!;
  /* Rides differ in length, so only the last one sent has the last word. */
  let sent = 0;
  for (const b of buttons) {
    b.disabled = false;
    b.addEventListener('click', () => {
      const mine = ++sent;
      const code = answerTo(job, b.dataset.fault as Fault);
      const bin = bins.find((o) => o.dataset.bin === code);
      if (!bin) throw new Error(`belt: there is no bin for ${code}.`);
      const land = (): void => {
        bin.dataset.held = String(Math.min(3, Number(bin.dataset.held ?? 0) + 1));
        again(bin, 'data-hit');
        if (mine !== sent) return;
        for (const o of bins) o.toggleAttribute('data-on', o === bin);
        word.textContent = code;
        next.textContent = NEXT[code]!;
        root.toggleAttribute('data-refused', code !== 'valid');
        again(answer, 'data-new');
      };
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      if (still()) return land();
      const card = document.createElement('div');
      card.className = 'ag-card';
      card.append(b.querySelector('[data-says]')!.cloneNode(true));
      run.append(card);
      const box = run.getBoundingClientRect();
      const to = bin.getBoundingClientRect();
      const x = to.left + to.width / 2 - box.left - card.offsetWidth / 2;
      const down = to.top - box.top + to.height * 0.5;
      const ride = Math.min(900, 260 + x * 0.55);
      card
        .animate(
          [
            { transform: `translate(${-card.offsetWidth - 20}px, 0)` },
            { transform: `translate(${x}px, 0)` },
          ],
          { duration: ride, easing: 'linear', fill: 'forwards' },
        )
        .finished.then(
          () =>
            card.animate(
              [
                { transform: `translate(${x}px, 0)` },
                { transform: `translate(${x}px, ${down}px) rotate(7deg)` },
              ],
              { duration: 380, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)', fill: 'forwards' },
            ).finished,
        )
        .then(land)
        .finally(() => card.remove());
    });
  }
}

/* ------------------------------------------------------------ the limit */

const COUNT = [
  'None',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
];
export const waitsFor = (waits: number): string =>
  waits === 0
    ? 'Nothing waits for you.'
    : `${COUNT[waits]} ${waits === 1 ? 'waits' : 'wait'} for you.`;

/** What is said of the jobs that do not wait. */
export const restOf = (waits: number): string =>
  waits === 0
    ? 'All of it was paid while you slept.'
    : waits === NIGHT.length
      ? 'None of them was paid.'
      : 'The rest was paid while you slept.';

export function initLimit(): void {
  const root = document.querySelector<HTMLElement>('[data-limit]');
  if (!root) return;
  const range = root.querySelector<HTMLInputElement>('input')!;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-job]')];
  const at = (name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!;
  const show = (): void => {
    const limit = Number(range.value);
    const { goes, spent, waits } = under(limit);
    root.style.setProperty('--limit', String(limit));
    rows.forEach((r, i) => r.toggleAttribute('data-waits', !goes[i]));
    at('line').textContent = inUnits(limit);
    at('spent').textContent = inUnits(spent);
    at('waiting').textContent = waitsFor(waits);
    at('rest').textContent = restOf(waits);
    range.setAttribute(
      'aria-valuetext',
      `${inUnits(limit)} a job. ${inUnits(spent)} is paid. ${waitsFor(waits)}`,
    );
  };
  range.addEventListener('input', show);
  range.disabled = false;
  show();
}
