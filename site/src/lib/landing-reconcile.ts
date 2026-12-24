/**
 * The Reconcile page in the reader's browser: two halves the scroll slides
 * together, a due day that ends between two milliseconds, one payment reported
 * twice, and a sum that waits for a rate.
 */
import { along } from './landing-request';
import { part } from './landing-route';
import { rated, type Asked } from './product/reconcile-run';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

/* ------------------------------------------------------------ the two halves */

/** When each half has arrived under its other half. */
export const MEETS = [0.28, 0.48, 0.66] as const;
const SETS_OUT = [0.02, 0.2, 0.4] as const;
/** How far off each half starts, in hundredths of the screen's width. */
const FAR = [40, -34, 46] as const;

/**
 * Where the lower halves stand once the scene is `k` of the way through, and how
 * far the pair that does not fit has opened again.
 */
export function halvesAt(k: number) {
  const [sum, who, day] = FAR.map((far, i) => far * (1 - part(k, SETS_OUT[i]!, MEETS[i]!)));
  return { sum: sum!, who: who!, day: day!, open: part(k, 0.72, 0.9) };
}
export const OPENS = 0.72;

export function initFit(): void {
  const section = document.querySelector<HTMLElement>('[data-fit]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || still()) return;
  section.dataset.held = '';
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  const bands = [...section.querySelectorAll<HTMLElement>('[data-band]')];
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
    const k = along(top, section.offsetHeight - pin.offsetHeight);
    for (const [name, value] of Object.entries(halvesAt(k)))
      section.style.setProperty(`--${name}`, value.toFixed(4));
    bands.slice(0, 2).forEach((b, i) => b.toggleAttribute('data-fits', k >= MEETS[i]!));
    const over = k >= OPENS;
    section.toggleAttribute('data-shut', !over);
    says.forEach((s, i) => s.toggleAttribute('data-on', i === Number(over)));
  };
  draw();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}

/* ------------------------------------------------------------ midnight */

/** The last millisecond of the due day, and the one after it. */
export const EDGE = ['2026-08-31T23:59:59.999Z', '2026-09-01T00:00:00.000Z'] as const;

/** An instant as a clock in `zone` shows it, to the millisecond. */
export function clockIn(zone: string, iso: string): { time: string; day: string } {
  const at = new Date(iso);
  const of = (options: Intl.DateTimeFormatOptions): Record<string, string> =>
    Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...options })
        .formatToParts(at)
        .map((p) => [p.type, p.value]),
    );
  const t = of({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const d = of({ day: 'numeric', month: 'numeric' });
  const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[Number(d.month) - 1];
  const ms = String(at.getUTCMilliseconds()).padStart(3, '0');
  return { time: `${t.hour}:${t.minute}:${t.second}.${ms}`, day: `${Number(d.day)} ${month}` };
}
/** The same without the milliseconds, for the small clocks. */
export const wholeClock = ({ time, day }: { time: string; day: string }) => ({
  time: time.slice(0, 8),
  day,
});

export function initEdge(): void {
  const root = document.querySelector<HTMLElement>('[data-edge]');
  const button = root?.querySelector<HTMLButtonElement>('[data-tick]');
  if (!root || !button) return;
  const yours = root.querySelector<HTMLElement>('[data-yours]')!;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (zone) {
    const [a, b] = EDGE.map((iso) => wholeClock(clockIn(zone, iso)));
    const time = yours.querySelector('b')!;
    const day = yours.querySelector<HTMLElement>('span:last-child')!;
    Object.assign(time.dataset, { a: a!.time, b: b!.time });
    Object.assign(day.dataset, { a: a!.day, b: b!.day });
    time.textContent = a!.time;
    day.textContent = a!.day;
    yours.hidden = false;
    const same = root.querySelector<HTMLElement>(`[data-zone="${CSS.escape(zone)}"]`);
    if (same) same.hidden = true;
  }
  button.addEventListener('click', () => {
    const late = !root.hasAttribute('data-late');
    root.toggleAttribute('data-late', late);
    for (const p of root.querySelectorAll<HTMLElement>('[data-when]'))
      p.hidden = p.dataset.when !== String(Number(late));
    for (const c of root.querySelectorAll<HTMLElement>('[data-a]'))
      c.textContent = late ? c.dataset.b! : c.dataset.a!;
  });
}

/* ------------------------------------------------------------ twice */

export function initTwice(): void {
  const root = document.querySelector<HTMLElement>('[data-twice]');
  if (!root) return;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-times]')];
  const cases = [...root.querySelectorAll<HTMLElement>('[data-case]')];
  const id = root.querySelector<HTMLElement>('[data-second-id]')!;
  const slab = root.querySelector<HTMLElement>('[data-second-slab]')!;
  for (const b of buttons)
    b.addEventListener('click', () => {
      const times = b.dataset.times!;
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      root.dataset.twice = times;
      id.textContent = b.dataset.second!;
      slab.toggleAttribute('aria-hidden', false);
      if (times === 'once') slab.setAttribute('aria-hidden', 'true');
      for (const c of cases) {
        c.hidden = c.dataset.case !== times;
        if (!c.hidden) again(c, 'data-new');
      }
    });
}

/* ------------------------------------------------------------ the rate */

export function initRate(): void {
  const root = document.querySelector<HTMLElement>('[data-rate]');
  const field = root?.querySelector<HTMLElement>('[data-rate-field]');
  if (!root || !field) return;
  const asked = JSON.parse(root.dataset.rate!) as Asked;
  const input = field.querySelector('input')!;
  const total = root.querySelector<HTMLElement>('[data-total]')!;
  const says = root.querySelector<HTMLElement>('[data-rate-says]')!;
  const none = says.textContent!;
  const show = (): void => {
    const typed = input.value.trim();
    const answer = rated(asked, typed);
    const text = answer.total ?? 'No total';
    if (total.textContent !== text) again(total, 'data-new');
    total.textContent = text;
    total.style.setProperty('--len', String(Math.max(8, text.length)));
    says.textContent = typed === '' ? none : answer.says;
    input.setAttribute('aria-invalid', String(typed !== '' && answer.total === null));
  };
  field.hidden = false;
  input.addEventListener('input', show);
  if (input.value) show();
}

/* ------------------------------------------------------------ the records */

export function initKept(): void {
  const root = document.querySelector<HTMLElement>('[data-kept]');
  if (!root) return;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-part]')];
  const records = [...root.querySelectorAll<HTMLElement>('[data-record]')];
  for (const b of buttons)
    b.addEventListener('click', () => {
      root.dataset.kept = b.dataset.part;
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      for (const r of records) r.hidden = r.dataset.record !== b.dataset.part;
    });
}
