/**
 * The Route page, run in the reader's own browser: gates that open with the
 * scroll, an identifier that moves only when the terms do, and what a payment
 * says once somebody has given evidence.
 */
import { along } from './landing-request';
import {
  readOwed,
  readPaid,
  readTerms,
  withNeeds,
  writeChoice,
  type Terms,
} from './product/route-terms';

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

/* ------------------------------------------------------------ the gates */

/** How far `k` is between two moments, eased at both ends. */
export const part = (k: number, from: number, to: number): number => {
  const t = Math.min(1, Math.max(0, (k - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Where every gate and arrow stands once the scene is `k` of the way through. */
export function gatesAt(k: number) {
  return {
    first: part(k, 0.08, 0.26),
    standard: part(k, 0.18, 0.46),
    toSecond: part(k, 0.18, 0.4),
    second: part(k, 0.52, 0.68),
    sameDay: part(k, 0.6, 0.84),
  };
}
/** How many ways are open: an arrow has arrived. */
export const openAt = (k: number): 0 | 1 | 2 => {
  const g = gatesAt(k);
  return g.sameDay > 0.96 ? 2 : g.standard > 0.96 ? 1 : 0;
};

export function initGates(): void {
  const section = document.querySelector<HTMLElement>('[data-gates]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || still()) return;
  section.dataset.held = '';
  const says = [...section.querySelectorAll<HTMLElement>('[data-says]')];
  let frame = 0;
  let was = -1;
  const draw = (): void => {
    frame = 0;
    const top = section.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
    const k = along(top, section.offsetHeight - pin.offsetHeight);
    for (const [name, value] of Object.entries(gatesAt(k)))
      section.style.setProperty(`--${name}`, value.toFixed(4));
    const open = openAt(k);
    if (open === was) return;
    was = open;
    section.dataset.open = String(open);
    says.forEach((s, i) => s.toggleAttribute('data-on', i === open));
  };
  draw();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(draw).observe(pin);
}

/* ------------------------------------------------------------ the identifier */

/** How high each of the 64 characters stands, from 0 to 1. */
export const heightsOf = (digest: string): number[] =>
  [...digest].map((c) => Number.parseInt(c, 16) / 15);

export const changed = (a: string, b: string): number => [...a].filter((c, i) => c !== b[i]).length;

export interface Moved {
  same: boolean;
  head: string;
  why: string;
}
/** What the page says after a choice, or after the terms were rewritten. */
export function movedOf(original: string, now: string, choice?: { code: string }): Moved {
  const n = changed(original, now);
  if (choice)
    return {
      same: n === 0,
      head: 'Nothing moved.',
      why: `A request has no field for the way you pay. Written on it, the package answers ${choice.code}.`,
    };
  return n === 0
    ? {
        same: true,
        head: 'The same request again.',
        why: 'The terms are back as they were, and so is every character.',
      }
    : {
        same: false,
        head: `${n} of ${original.length} changed.`,
        why: 'Other terms make another request, with its own identifier.',
      };
}

export function initIdentifier(): void {
  const root = document.querySelector<HTMLElement>('[data-identifier]');
  if (!root) return;
  const original = JSON.parse(root.dataset.identifier!) as Terms;
  const read = (t: Terms): string => {
    const r = readTerms(t);
    if (!r.ok) throw new Error(`route: ${r.message}`);
    return r.digest;
  };
  const first = read(original);
  let terms = original;
  const bars = [...root.querySelectorAll<HTMLElement>('[data-bars] i')];
  const ways = [...root.querySelectorAll<HTMLButtonElement>('[data-way]')];
  const needs = [...root.querySelectorAll<HTMLButtonElement>('[data-need]')];
  const said = root.querySelector<HTMLElement>('[data-said]')!;

  const show = (moved: Moved): void => {
    const digest = read(terms);
    heightsOf(digest).forEach((h, i) => {
      bars[i]!.style.setProperty('--h', h.toFixed(3));
      bars[i]!.textContent = digest[i]!;
    });
    root.querySelector('[data-digest]')!.textContent = digest;
    root.toggleAttribute('data-other', digest !== first);
    said.querySelector('[data-head]')!.textContent = moved.head;
    said.querySelector('[data-why]')!.textContent = moved.why;
    again(said, 'data-new');
  };
  for (const b of ways)
    b.addEventListener('click', () => {
      for (const o of ways) o.setAttribute('aria-pressed', String(o === b));
      const answer = writeChoice(terms, b.dataset.way!);
      if (answer.ok) throw new Error('route: a choice was accepted on a request.');
      const now = read(terms);
      show(movedOf(now, now, answer));
    });
  for (const b of needs)
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      const way = b.dataset.of!;
      const on = needs.filter(
        (n) => n.dataset.of === way && n.getAttribute('aria-pressed') === 'true',
      );
      terms = withNeeds(
        terms,
        way,
        on.map((n) => n.dataset.need!),
      );
      show(movedOf(first, read(terms)));
    });
}

/* ------------------------------------------------------------ the words */

/** Each word is struck by the reader's own scroll, while it is in the middle of the screen. */
export function initWords(): void {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-word]')];
  if (!rows.length || still()) return;
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    for (const row of rows) {
      const { top, height } = row.getBoundingClientRect();
      const at = (top + height / 2) / innerHeight;
      row.style.setProperty('--struck', part(0.8 - at, 0, 0.26).toFixed(4));
    }
  };
  draw();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  addEventListener('resize', draw);
}

/* ------------------------------------------------------------ after it is paid */

export interface PaidTold {
  ground: 'close' | 'look';
  word: string;
  code: string;
  why: string;
}
/** What one exact payment says, given who has vouched for what. `missing` names what nobody has said. */
export function paidTold(
  terms: Terms,
  at: string,
  given: readonly string[],
  names: Record<string, string>,
): PaidTold {
  const { readiness, status } = readPaid(terms, at, given);
  const missing = Object.keys(names).filter((id) => !given.includes(id));
  if (readiness === 'eligible-for-closure')
    return {
      ground: 'close',
      word: 'Yours to close',
      code: readiness,
      why: 'Right amount, right account, on time, and both conditions vouched for.',
    };
  if (readiness !== 'requires-review')
    throw new Error(`route: an exact payment reads ${readiness}.`);
  const why = [
    missing.length ? `Nobody has vouched for ${missing.map((id) => names[id]).join(' or ')}.` : '',
    status.timing === 'late' ? 'It came a day late, and no yes makes up for that.' : '',
  ];
  return {
    ground: 'look',
    word: 'Look first',
    code: readiness,
    why: why.filter(Boolean).join(' '),
  };
}

export function initVouch(): void {
  const root = document.querySelector<HTMLElement>('[data-vouch]');
  if (!root) return;
  const terms = JSON.parse(root.dataset.vouch!) as Terms;
  const names = JSON.parse(root.dataset.names!) as Record<string, string>;
  const doors = [...root.querySelectorAll<HTMLButtonElement>('[data-door]')];
  const days = [...root.querySelectorAll<HTMLButtonElement>('[data-at]')];
  const answer = root.querySelector<HTMLElement>('[data-answer]')!;
  const show = (): void => {
    const on = (b: HTMLElement): boolean => b.getAttribute('aria-pressed') === 'true';
    const told = paidTold(
      terms,
      days.find(on)!.dataset.at!,
      doors.filter(on).map((d) => d.dataset.door!),
      names,
    );
    root.dataset.ground = told.ground;
    for (const key of ['word', 'code', 'why'] as const)
      answer.querySelector(`[data-${key}]`)!.textContent = told[key];
    again(answer, 'data-new');
  };
  for (const d of doors)
    d.addEventListener('click', () => {
      d.setAttribute('aria-pressed', String(d.getAttribute('aria-pressed') !== 'true'));
      show();
    });
  for (const d of days)
    d.addEventListener('click', () => {
      for (const o of days) o.setAttribute('aria-pressed', String(o === d));
      show();
    });
}

/* ------------------------------------------------------------ two amounts */

export function initOwed(): void {
  const root = document.querySelector<HTMLElement>('[data-owed]');
  if (!root) return;
  const terms = JSON.parse(root.dataset.owed!) as Terms;
  const { value, currency } = JSON.parse(root.dataset.amount!) as {
    value: string;
    currency: string;
  };
  const button = root.querySelector<HTMLButtonElement>('[data-currency]')!;
  button.addEventListener('click', () => {
    const off = !root.hasAttribute('data-off');
    const answer = readOwed(terms, value, off ? undefined : currency);
    root.toggleAttribute('data-off', !answer.ok);
    button.setAttribute('aria-pressed', String(off));
    root.querySelector('[data-code]')!.textContent = answer.ok ? 'valid' : answer.code;
    root.querySelector('[data-why]')!.textContent = answer.ok ? root.dataset.fine! : answer.message;
    root.querySelector('[data-do]')!.textContent = off ? 'Put it back' : 'Take it off';
  });
}
