/**
 * The mark taken apart and drawn again by the scroll, in the only way the brand
 * kit lets it move: the legs draw in, the block lands, the hole opens.
 */
import { along } from './landing-request';
import { part } from './landing-route';

/** One leg, from its end to the block: (26,30) to (50,62) on the kit's grid. */
export const LEG = { across: 50 - 26, down: 62 - 30, long: Math.hypot(50 - 26, 62 - 30) };

/** What stands at the moment `k`, and which of the three lines tells of it. */
export function markAt(k: number) {
  const plan = part(k, 0.04, 0.16) * (1 - part(k, 0.84, 0.97));
  /* The whole mark goes, and its parts come back one after another. */
  const gone = part(k, 0.04, 0.14);
  const drawn = (from: number, to: number): number => (gone < 1 ? 1 - gone : part(k, from, to));
  return {
    plan,
    /** Until this is 1 the legs fade; after it they are drawn. */
    gone,
    out: drawn(0.18, 0.36),
    back: drawn(0.4, 0.56),
    block: drawn(0.62, 0.78),
    on: k < 0.12 || k > 0.94 ? 0 : k < 0.38 ? 1 : k < 0.59 ? 2 : 3,
  };
}

export function initMark(): void {
  const section = document.querySelector<HTMLElement>('[data-mark]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  section.dataset.held = '';
  const lines = [...section.querySelectorAll<HTMLElement>('[data-line]')];
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
    const { on, ...now } = markAt(along(top, section.offsetHeight - pin.offsetHeight));
    for (const [name, value] of Object.entries(now))
      section.style.setProperty(`--${name}`, value.toFixed(4));
    section.toggleAttribute('data-told', on > 0);
    lines.forEach((l, i) => l.toggleAttribute('data-on', i + 1 === on));
  };
  draw();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}
