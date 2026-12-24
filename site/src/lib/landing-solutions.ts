/**
 * The Solutions page in the reader's browser: one question that stays where it
 * is while six places slide past behind it, each with its own answer.
 */
import { along } from './landing-request';
import { part } from './landing-route';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The opening, then six places. The last one is held a little longer. */
export const PLACES = 6;
export const REACH = PLACES + 0.35;

/** Which place is in front at the moment `t`: a whole number while one stands still. */
export function placeAt(t: number): number {
  const from = Math.min(PLACES, Math.floor(t));
  return from === PLACES ? PLACES : from + part(t - from, 0.34, 1);
}
/** How far through the scene place `i` stands still. */
export const stopAt = (i: number): number => (i === 0 ? 0 : (i + 0.17) / REACH);

export function initPlaces(): void {
  const section = document.querySelector<HTMLElement>('[data-places]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || still()) return;
  section.dataset.held = '';
  const places = [...section.querySelectorAll<HTMLElement>('[data-place]')];
  const hold = (): number => section.offsetHeight - pin.offsetHeight;
  const start = (): number =>
    section.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(pin).top);
  const now = (): number => placeAt(along(start() - scrollY, hold()) * REACH);
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const x = now();
    section.style.setProperty('--x', x.toFixed(4));
    /* What is off the screen is not drawn, and keeps its place for a keyboard. */
    places.forEach((p, i) => p.toggleAttribute('data-off', Math.abs(i - x) >= 1));
  };
  const go = (i: number, behavior: ScrollBehavior): void =>
    scrollTo({ top: start() + stopAt(i) * hold(), behavior });
  const placeOf = (hash: string): number => places.findIndex((p) => p.id && `#${p.id}` === hash);

  for (const a of section.querySelectorAll<HTMLAnchorElement>('[data-to]'))
    a.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      history.replaceState(null, '', a.hash);
      go(placeOf(a.hash), 'smooth');
    });
  /* A link in a place that has not come yet brings its place with it. */
  places.forEach((p, i) =>
    p.addEventListener('focusin', (event) => {
      pin.scrollLeft = 0;
      if (Math.round(now()) === i) return;
      if ((event.target as Element).matches(':focus-visible')) go(i, 'instant');
    }),
  );
  draw();
  const asked = placeOf(location.hash);
  if (asked > 0) requestAnimationFrame(() => go(asked, 'instant'));
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}
