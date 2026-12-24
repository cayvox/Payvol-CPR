/**
 * The B2B invoicing page: a wall of open invoices that slides under one payment
 * until the right one lies beneath it, a paper that takes the reader's own
 * number, and a morning's payments that fold away until only the ones to read
 * are left.
 */
import { followLit } from './front-qr';
import { requestWith } from './landing-end';
import { along, made } from './landing-request';
import { part } from './landing-route';
import type { RequestInput } from './product/request-shape';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------ the wall */

/** The open invoices, twelve to a row from INV-0001. */
export const WALL = { across: 12, down: 6 } as const;
export const cellOf = (n: number): [x: number, y: number] => [
  (n - 1) % WALL.across,
  Math.floor((n - 1) / WALL.across),
];
export const numberOf = (n: number): string => `INV-${String(n).padStart(4, '0')}`;

/** The invoices the payment is held over: two that ask for the same sum, then its own. */
export const HELD_OVER = [31, 53, 45] as const;
/** When the number is written on the payment. */
export const WRITTEN = 0.5;

/** The cell under the payment once the scene is `k` of the way through. */
export function under(k: number): [x: number, y: number] {
  const [a, b, c] = HELD_OVER.map(cellOf) as [number, number][];
  const first = part(k, 0.12, 0.32);
  const last = part(k, 0.58, 0.82);
  return [0, 1].map((i) => a![i]! + (b![i]! - a![i]!) * first + (c![i]! - b![i]!) * last) as [
    number,
    number,
  ];
}
/** 0 and 1: the sum fits, and so what. 2: the number is written. 3: found. */
export const foundAt = (k: number): 0 | 1 | 2 | 3 =>
  k >= 0.82 ? 3 : k >= WRITTEN ? 2 : k >= 0.3 ? 1 : 0;

interface Held {
  section: HTMLElement;
  draw: (k: number) => void;
}
function hold({ section, draw }: Held): void {
  const pin = section.querySelector<HTMLElement>('[data-pin]')!;
  section.dataset.held = '';
  let frame = 0;
  const run = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
    draw(along(top, section.offsetHeight - pin.offsetHeight));
  };
  run();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(run)), { passive: true });
  new ResizeObserver(run).observe(pin);
}

export function initWall(): void {
  const section = document.querySelector<HTMLElement>('[data-wall]');
  if (!section || still()) return;
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  hold({
    section,
    draw: (k) => {
      const [x, y] = under(k);
      section.style.setProperty('--cx', x.toFixed(4));
      section.style.setProperty('--cy', y.toFixed(4));
      const step = foundAt(k);
      section.dataset.step = String(step);
      says.forEach((s, i) => s.toggleAttribute('data-on', i === step));
    },
  });
}

/* ------------------------------------------------------------ the paper */

export function initPaper(): void {
  const root = document.querySelector<HTMLElement>('[data-bill]');
  if (!root) return;
  const base = JSON.parse(root.dataset.bill!) as RequestInput;
  const field = root.querySelector<HTMLInputElement>('input')!;
  const why = root.querySelector<HTMLElement>('[data-why]')!;
  const make = root.querySelector<HTMLAnchorElement>('[data-make]')!;
  const qr = followLit(root.querySelector<SVGSVGElement>('[data-code] svg')!, root.dataset.uri!, 4);
  field.readOnly = false;
  field.addEventListener('input', () => {
    field.style.setProperty('--ch', String(Math.max(3, field.value.length)));
    const now = made(base, base.amount!, field.value.trim());
    field.setAttribute('aria-invalid', String(!now.ok));
    root.toggleAttribute('data-refused', !now.ok);
    make.inert = !now.ok;
    why.textContent = now.ok ? '' : [now.code, now.why].filter(Boolean).join(' ');
    if (!now.ok) return;
    qr.show(now.uri);
    make.href = requestWith(now.reference);
    for (const n of root.querySelectorAll<HTMLElement>('[data-own]')) {
      n.textContent = now.reference;
      n.style.setProperty('--ch', String(Math.max(8, now.reference.length)));
    }
  });
}

/* ------------------------------------------------------------ the morning */

/** How far the answers have come down the list, and how far it has folded. */
export function morningAt(k: number) {
  return { told: part(k, 0.06, 0.4), fold: part(k, 0.48, 0.82) };
}

export function initMorning(): void {
  const section = document.querySelector<HTMLElement>('[data-morning]');
  if (!section || still()) return;
  const rows = [...section.querySelectorAll<HTMLElement>('[data-row]')];
  hold({
    section,
    draw: (k) => {
      const { told, fold } = morningAt(k);
      section.style.setProperty('--fold', fold.toFixed(4));
      rows.forEach((r, i) => r.toggleAttribute('data-told', told * rows.length > i + 0.5));
      section.toggleAttribute('data-folded', fold > 0.75);
    },
  });
}
