/**
 * The Observe page in the reader's browser: a sum that falls into an account
 * with the scroll, seven real seconds played at their own speed, and a history
 * that starts on the day the reader picks.
 */
import { along } from './landing-request';
import { part } from './landing-route';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

/* ------------------------------------------------------------ the fall */

/**
 * Where things stand once the scene is `k` of the way through, in hundredths of
 * its height: the middle of the sum, the edge of the account, and the middle of
 * the nought the sum pushes out.
 */
export function fallAt(k: number) {
  const t = Math.min(1, Math.max(0, (k - 0.18) / 0.4));
  const drop = t * t; /* It falls, so it gathers speed. */
  const flood = part(k, 0.62, 0.88);
  return {
    sum: 22 + 53 * drop - 25 * flood,
    rim: 50 - 50 * flood,
    nought: 75 + 62 * drop,
    where: 50 - 25 * flood,
  };
}
/** Whether the whole sum is inside the account. */
export const landed = (k: number): boolean => k >= 0.58;

export function initFall(): void {
  const section = document.querySelector<HTMLElement>('[data-fall]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || still()) return;
  section.dataset.held = '';
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  let frame = 0;
  let was: boolean | null = null;
  const draw = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
    const k = along(top, section.offsetHeight - pin.offsetHeight);
    for (const [name, value] of Object.entries(fallAt(k)))
      section.style.setProperty(`--${name}`, value.toFixed(3));
    section.toggleAttribute('data-falling', k > 0.24 && !landed(k));
    const now = landed(k);
    if (now === was) return;
    was = now;
    section.toggleAttribute('data-landed', now);
    says.forEach((s, i) => s.toggleAttribute('data-on', i === Number(now)));
  };
  draw();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}

/* ------------------------------------------------------------ seven seconds */

export interface Step {
  at: number;
  offered: string;
  arrived: string;
}
/** The two totals `at` seconds in. */
export const totalsAt = (steps: readonly Step[], at: number): Step =>
  [...steps].reverse().find((s) => s.at <= at) ?? { at: 0, offered: '0.00', arrived: '0.00' };

export function initSeconds(): void {
  const root = document.querySelector<HTMLElement>('[data-seconds]');
  if (!root || still()) return;
  const whole = Number(root.dataset.seconds);
  const steps = JSON.parse(root.dataset.steps!) as Step[];
  const rows = [...root.querySelectorAll<HTMLElement>('[data-ends]')];
  const out = (name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!;
  let run = 0;
  const show = (at: number): void => {
    root.style.setProperty('--now', (at / whole).toFixed(4));
    const t = totalsAt(steps, at);
    out('offered').textContent = t.offered;
    out('arrived').textContent = t.arrived;
    out('clock').textContent = `${Math.min(at, whole).toFixed(2)} s`;
    for (const r of rows) r.toggleAttribute('data-over', at >= Number(r.dataset.ends));
  };
  const play = (): void => {
    const mine = ++run;
    const from = performance.now();
    const tick = (now: number): void => {
      if (mine !== run) return;
      const at = Math.min(whole, Math.max(0, now - from) / 1000);
      show(at);
      if (at < whole) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  show(0);
  const seen = new IntersectionObserver(
    ([e]) => {
      if (!e!.isIntersecting) return;
      seen.disconnect();
      play();
    },
    { rootMargin: '-30% 0px -30% 0px' },
  );
  seen.observe(root.querySelector('[data-strip]')!);
  root.querySelector('[data-again]')!.addEventListener('click', play);
}

/* ------------------------------------------------------------ the history */

export function initHistory(): void {
  const root = document.querySelector<HTMLElement>('[data-history]');
  if (!root) return;
  const days = [...root.querySelectorAll<HTMLButtonElement>('[data-day]')];
  const answers = [...root.querySelectorAll<HTMLElement>('[data-answer]')];
  days.forEach((day, i) =>
    day.addEventListener('click', () => {
      days.forEach((d, j) => {
        d.setAttribute('aria-pressed', String(i === j));
        d.toggleAttribute('data-kept', j >= i);
      });
      root.dataset.covers = day.dataset.day;
      for (const a of answers) {
        const on = a.dataset.answer === day.dataset.day;
        a.hidden = !on;
        if (on) again(a, 'data-new');
      }
    }),
  );
}

/* ------------------------------------------------------------ the refusals */

export function initRefused(): void {
  const root = document.querySelector<HTMLElement>('[data-refused]');
  if (!root) return;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-case]')];
  const cases = [...root.querySelectorAll<HTMLElement>('[data-said]')];
  for (const b of buttons)
    b.addEventListener('click', () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      for (const c of cases) c.hidden = c.dataset.said !== b.dataset.case;
    });
}
