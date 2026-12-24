/**
 * The Modules page in the reader's browser: one number that stays where it is
 * while six grounds rise out of their keys and draw it six ways, and a choice of
 * situation that says which modules it takes.
 */
import { along } from './landing-request';
import { part } from './landing-route';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------ the squares */

/** Seven rows of five, for the characters of the number the page follows. */
const DOTS: Record<string, string> = {
  I: '11111 00100 00100 00100 00100 00100 11111',
  N: '10001 11001 11101 10111 10011 10001 10001',
  V: '10001 10001 10001 10001 10001 01010 00100',
  '-': '00000 00000 00000 11111 00000 00000 00000',
  0: '01110 10001 10011 10101 11001 10001 01110',
  4: '00010 00110 01010 10010 11111 00010 00010',
  5: '11111 10000 11110 00001 00001 10001 01110',
};
/** The word as one path of unit squares, six columns to a character. */
export function squaresOf(word: string): string {
  return [...word]
    .flatMap((char, n) => {
      const rows = DOTS[char]?.split(' ');
      if (!rows) throw new Error(`products: no squares drawn for "${char}".`);
      return rows.flatMap((row, y) =>
        [...row].flatMap((on, x) => (on === '1' ? [`M${n * 6 + x} ${y}h1v1h-1z`] : [])),
      );
    })
    .join('');
}

/* ------------------------------------------------------------ the grounds */

/** How many grounds there are, and how long the last one is held. */
export const GROUNDS = 6;
export const REACH = GROUNDS + 0.3;

/**
 * Ground `i` (from 1) at the moment `t`: how far it has risen out of its key, how
 * far it has spread to both sides, and how far its own drawing has come.
 */
export function groundAt(t: number, i: number) {
  return {
    up: part(t, i - 0.9, i - 0.5),
    out: part(t, i - 0.6, i - 0.15),
    done: part(t, i - 0.35, i + 0.08),
  };
}
/** The ground the reader is on; 0 is the opening. */
export const groundOn = (t: number): number =>
  Array.from({ length: GROUNDS }, (_, n) => n + 1).filter((i) => groundAt(t, i).out >= 0.5).length;
/** How far through the scene ground `i` stands finished and alone. */
export const restOf = (i: number): number => (i === 0 ? 0 : (i + 0.09) / REACH);

export function initFollow(): void {
  const section = document.querySelector<HTMLElement>('[data-follow]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || still()) return;
  section.dataset.held = '';
  const grounds = [...section.querySelectorAll<HTMLElement>('[data-ground]')];
  const keys = [...section.querySelectorAll<HTMLAnchorElement>('[data-key]')];
  const hold = (): number => section.offsetHeight - pin.offsetHeight;
  const start = (): number =>
    section.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(pin).top);
  let frame = 0;
  let was = -1;
  const draw = (): void => {
    frame = 0;
    const t = along(start() - scrollY, hold()) * REACH;
    grounds.forEach((g, n) => {
      for (const [name, value] of Object.entries(groundAt(t, n + 1)))
        g.style.setProperty(`--${name}`, value.toFixed(4));
    });
    const on = groundOn(t);
    if (on === was) return;
    was = on;
    keys.forEach((k, n) => {
      if (n + 1 === on) k.setAttribute('aria-current', 'true');
      else k.removeAttribute('aria-current');
    });
  };
  const go = (i: number, behavior: ScrollBehavior): void =>
    scrollTo({ top: start() + restOf(i) * hold(), behavior });

  keys.forEach((key, n) =>
    key.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      history.replaceState(null, '', key.hash);
      go(n + 1, 'smooth');
    }),
  );
  /* A ground that is still under its key cannot be read, so a keyboard that
     lands on its link brings it up. */
  grounds.forEach((g, n) =>
    g.addEventListener('focusin', (event) => {
      if (groundOn(along(start() - scrollY, hold()) * REACH) === n + 1) return;
      if ((event.target as Element).matches(':focus-visible')) go(n + 1, 'instant');
    }),
  );
  draw();
  const asked = grounds.findIndex((g) => `#${g.id}` === location.hash);
  if (asked >= 0) requestAnimationFrame(() => go(asked + 1, 'instant'));
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}

/* ------------------------------------------------------------ the choice */

export function initNeed(): void {
  const root = document.querySelector<HTMLElement>('[data-need]');
  if (!root) return;
  const picks = [...root.querySelectorAll<HTMLButtonElement>('[data-pick]')];
  const bars = [...root.querySelectorAll<HTMLElement>('[data-bar]')];
  const answers = [...root.querySelectorAll<HTMLElement>('[data-answer]')];
  for (const pick of picks)
    pick.addEventListener('click', () => {
      const takes = pick.dataset.takes!.split(' ');
      for (const p of picks) p.setAttribute('aria-pressed', String(p === pick));
      for (const b of bars) b.toggleAttribute('data-off', !takes.includes(b.dataset.bar!));
      for (const a of answers) a.hidden = a.dataset.answer !== pick.dataset.pick;
    });
}
