/**
 * The Merchant and POS page: a queue the scroll moves along past one code, a
 * till that rings up what the reader presses, and two plugs to pull.
 */
import { followLit } from './front-qr';
import { along } from './landing-request';
import { part } from './landing-route';
import { QUEUE, YOURS, decimal, goodOf, lineFor, orderOf, totalOf } from './product/counter-sales';
import type { RequestInput } from './product/request-shape';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

/* ------------------------------------------------------------ the queue */

export const REACH = QUEUE.length - 1 + 0.45;
/** How far customer `i` has come up to the counter, and how far they have gone. */
export function customerAt(t: number, i: number) {
  return {
    here: i === 0 ? 1 : part(t, i - 0.3, i),
    gone: i === QUEUE.length - 1 ? 0 : part(t, i + 0.46, i + 0.68),
  };
}
/** Whose sale is on the stand. It changes while nobody stands at it. */
export const servedAt = (t: number): number =>
  Math.min(QUEUE.length - 1, Math.max(0, Math.floor(t + 0.31)));

export function initQueue(): void {
  const section = document.querySelector<HTMLElement>('[data-queue]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || still()) return;
  section.dataset.held = '';
  const lines = JSON.parse(section.dataset.queue!) as string[];
  const customers = [...section.querySelectorAll<HTMLElement>('[data-customer]')];
  const goods = [...section.querySelectorAll<HTMLElement>('[data-good]')];
  const facts = [...section.querySelectorAll<HTMLElement>('[data-sale]')];
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  const qr = followLit(section.querySelector<SVGSVGElement>('[data-code] svg')!, lines[0]!, 3);
  let frame = 0;
  let was = 0;
  const draw = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
    const t = along(top, section.offsetHeight - pin.offsetHeight) * REACH;
    [customers, goods].forEach((set) =>
      set.forEach((el, i) => {
        const { here, gone } = customerAt(t, i);
        el.style.setProperty('--here', here.toFixed(4));
        el.style.setProperty('--gone', gone.toFixed(4));
      }),
    );
    const on = servedAt(t);
    const { here, gone } = customerAt(t, on);
    section.toggleAttribute('data-read', here === 1 && gone === 0);
    if (on === was) return;
    was = on;
    qr.show(lines[on]!);
    for (const set of [facts, says])
      set.forEach((el) =>
        el.toggleAttribute('data-on', Number(el.dataset.sale ?? el.dataset.says) === on),
      );
  };
  draw();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}

/* ------------------------------------------------------------ the till */

/** A receipt of this many lines still fits its place; then a new order is due. */
export const MOST = 7;

export function initTill(): void {
  const root = document.querySelector<HTMLElement>('[data-till]');
  if (!root) return;
  const base = JSON.parse(root.dataset.till!) as RequestInput;
  let rung = JSON.parse(root.dataset.rung!) as string[];
  let order = YOURS;
  const list = root.querySelector<HTMLElement>('[data-list]')!;
  const keys = [...root.querySelectorAll<HTMLButtonElement>('[data-key]')];
  const next = root.querySelector<HTMLButtonElement>('[data-next]')!;
  const note = root.querySelector<HTMLElement>('[data-note]')!;
  const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)];
  const qr = followLit(
    root.querySelector<SVGSVGElement>('[data-code] svg')!,
    lineFor(base, totalOf(rung), order),
    3,
  );
  const show = (): void => {
    const cents = totalOf(rung);
    root.toggleAttribute('data-empty', !cents);
    for (const el of all('total')) el.textContent = decimal(cents);
    for (const el of all('order')) el.textContent = orderOf(order);
    for (const k of keys) k.disabled = rung.length >= MOST;
    note.textContent = !cents
      ? 'Nothing rung up, so there is nothing to ask for.'
      : rung.length >= MOST
        ? 'The receipt is full. Start the next order.'
        : note.dataset.note!;
    if (cents) qr.show(lineFor(base, cents, order));
  };
  for (const k of keys)
    k.addEventListener('click', () => {
      const good = goodOf(k.dataset.key!);
      rung = [...rung, good.id];
      const row = document.createElement('li');
      for (const text of [good.name, decimal(good.cents)])
        row.append(Object.assign(document.createElement('span'), { textContent: text }));
      list.append(row);
      again(row, 'data-new');
      show();
    });
  next.addEventListener('click', () => {
    order += 1;
    rung = [];
    list.replaceChildren();
    show();
    keys[0]!.focus({ preventScroll: true });
  });
  root.removeAttribute('data-shut');
  for (const b of [...keys, next]) b.disabled = false;
}

/* ------------------------------------------------------------ the plugs */

export type Line = 'shop' | 'customer';
/** What happens at the counter with these lines pulled. */
export function pulled(out: readonly Line[]): { word: string; why: string; pays: boolean } {
  const shop = out.includes('shop');
  if (out.includes('customer'))
    return {
      word: 'No payment.',
      why: shop
        ? 'The code still reads. Nothing moves until the customer’s wallet can reach the ledger.'
        : 'The code still reads, with nothing fetched. But the customer’s wallet has to reach the ledger to pay.',
      pays: false,
    };
  return shop
    ? {
        word: 'It still pays.',
        why: 'The code is the request, not a link to a page of yours. Your till hears about it when your line is back.',
        pays: true,
      }
    : {
        word: 'It pays.',
        why: 'Both lines are in. Now pull one, and see which of the two the payment needs.',
        pays: true,
      };
}

export function initPlugs(): void {
  const root = document.querySelector<HTMLElement>('[data-plugs]');
  if (!root) return;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-line]')];
  const answer = root.querySelector<HTMLElement>('[data-answer]')!;
  for (const b of buttons) {
    b.disabled = false;
    b.addEventListener('click', () => {
      const out = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(out));
      root.toggleAttribute(`data-${b.dataset.line}`, out);
      const told = pulled(
        buttons
          .filter((o) => o.getAttribute('aria-pressed') === 'true')
          .map((o) => o.dataset.line as Line),
      );
      root.toggleAttribute('data-stopped', !told.pays);
      answer.querySelector('[data-word]')!.textContent = told.word;
      answer.querySelector('[data-why]')!.textContent = told.why;
      again(answer, 'data-new');
    });
  }
}
