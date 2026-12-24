/**
 * The Verify page, run in the reader's own browser: which of two numbers is
 * the false one, what a spoiled line answers, and what the library says of a
 * signature made of any words at all.
 */
import { along } from './landing-request';
import {
  answerFor,
  answerWithSignature,
  asSignature,
  lineOf,
  partsOf,
  shortIds,
  type LineAnswer,
  type PartOfLine,
} from './product/verify-line';
import {
  HIDDEN,
  checkReference,
  checkReference01,
  type HiddenCharacter,
} from './product/verify-twins';
import type { RequestInput } from './product/request-shape';
import type { PayvolPayload } from '@payvol/core/draft02';

/* ------------------------------------------------------------ the two numbers */

export interface Twin {
  /** Exactly what stands in the number, the character that draws nothing included. */
  number: string;
  ground: 'close' | 'open' | 'look';
  word: string;
  code: string;
  says: string;
}

/** What the draft's check says of the number, and of the same one with something hidden after it. */
export function twinsOf(payload: PayvolPayload, hidden: HiddenCharacter, now: Date): [Twin, Twin] {
  const good = payload.reference;
  if (!good) throw new Error('verify: the invoice carries no number.');
  const copy = good + hidden.char;
  if (checkReference01(payload, copy, now) !== 'valid')
    throw new Error('verify: the 0.1 check now sees the copy, and the page says it does not.');
  const real = checkReference(payload, good, now);
  if (!real.valid) throw new Error(`verify: the invoice is refused with ${real.code}.`);
  const answer = checkReference(payload, copy, now);
  const count = [...good].length;
  const name = hidden.name.toLowerCase();
  return [
    {
      number: good,
      ground: 'close',
      word: 'Passes',
      code: 'valid',
      says: `${count} characters, all of them drawn.`,
    },
    answer.valid
      ? {
          number: copy,
          ground: 'look',
          word: 'Passes too',
          code: 'valid',
          says: `Character ${count + 1} is a ${name}, ${hidden.point}. No rule stops this one.`,
        }
      : {
          number: copy,
          ground: 'open',
          word: 'Refused',
          code: answer.code,
          says: `Character ${count + 1} is a ${name}, ${hidden.point}. It draws nothing.`,
        },
  ];
}

const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
const again = (el: HTMLElement, name: string): void => {
  el.removeAttribute(name);
  void el.offsetWidth;
  el.setAttribute(name, '');
};

export function initTwins(): void {
  const root = document.querySelector<HTMLElement>('[data-twins]');
  if (!root) return;
  const payload = JSON.parse(root.dataset.payload!) as PayvolPayload;
  const now = new Date(root.dataset.now!);
  const rows = [...root.querySelectorAll<HTMLElement>('[data-pick]')];
  const said = root.querySelector<HTMLElement>('[data-said]')!;
  const more = [...root.querySelectorAll<HTMLButtonElement>('[data-hide]')];
  /* Which of the two is the copy is drawn when the page opens. */
  const falseAt = Math.random() < 0.5 ? 0 : 1;
  let hidden = HIDDEN[0]!;

  const write = (): void => {
    const [real, copy] = twinsOf(payload, hidden, now);
    rows.forEach((row, i) => {
      const twin = i === falseAt ? copy : real;
      row.dataset.ground = twin.ground;
      row.querySelector('[data-number]')!.textContent = twin.number;
      for (const key of ['word', 'code', 'says'] as const)
        row.querySelector(`[data-${key}]`)!.textContent = twin[key];
    });
  };
  const open = (picked: number | null): void => {
    if (root.dataset.state === 'open') return;
    root.dataset.state = 'open';
    const which = falseAt === 0 ? 'first' : 'second';
    said.textContent =
      picked === null
        ? `It is the ${which} one. Nothing on the screen could have told you.`
        : picked === falseAt
          ? 'Right, and by luck. Nothing on the screen could have told you.'
          : `It is the ${which} one. Nothing on the screen could have told you.`;
    for (const row of rows) {
      row.setAttribute('aria-disabled', 'true');
      row.removeAttribute('aria-label');
      row.querySelector('.vy-this')!.setAttribute('aria-hidden', 'true');
    }
    removeEventListener('scroll', passed);
  };
  /* A reader who goes on without choosing is told on the way. */
  const passed = (): void => {
    if (scrollY > innerHeight * 0.22) open(null);
  };
  rows.forEach((row, i) => {
    row.setAttribute('aria-label', `Refuse the ${i ? 'second' : 'first'} one`);
    row.addEventListener('click', () => open(i));
  });
  for (const b of more)
    b.addEventListener('click', () => {
      hidden = HIDDEN.find((h) => h.id === b.dataset.hide)!;
      for (const o of more) o.setAttribute('aria-pressed', String(o === b));
      open(null);
      write();
      again(rows[falseAt]!, 'data-new');
    });
  write();
  addEventListener('scroll', passed, { passive: true });
}

/* ------------------------------------------------------------ the line */

export interface Told {
  ground: 'close' | 'open' | 'look';
  word: string;
  code: string;
  why: string;
}
const GROUND = { valid: 'close', warned: 'look', refused: 'open' } as const;
const WORD = { valid: 'Passes', warned: 'Passes, with a warning', refused: 'Refused' } as const;

/** What the page says of a line. The reason is the library's; where it has none, the page's own. */
export function toldOf(answer: LineAnswer, spoiled: PartOfLine | null): Told {
  return {
    ground: GROUND[answer.outcome],
    word: WORD[answer.outcome],
    code: answer.code,
    why:
      answer.message ||
      (spoiled === 'number'
        ? 'Another number is still a number. It cannot know which invoice you sent.'
        : 'Nothing is wrong with how it is written.'),
  };
}

export function initLine(): void {
  const root = document.querySelector<HTMLElement>('[data-line]');
  if (!root) return;
  const uri = root.dataset.line!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-part]')];
  const verdict = root.querySelector<HTMLElement>('[data-verdict]')!;
  let spoiled: PartOfLine | null = null;

  const show = (): void => {
    const parts = partsOf(uri, spoiled);
    buttons.forEach((b, i) => {
      const { value } = parts[i]!;
      const bad = b.dataset.part === spoiled;
      b.setAttribute('aria-pressed', String(bad));
      b.querySelector('[data-value]')!.textContent = shortIds(value) || b.dataset.none!;
      b.toggleAttribute('data-gone', !value);
      b.querySelector('[data-do]')!.textContent = bad ? 'Put it back' : b.dataset.do!;
    });
    const told = toldOf(answerFor(lineOf(parts)), spoiled);
    root.dataset.ground = told.ground;
    for (const key of ['word', 'code', 'why'] as const)
      verdict.querySelector(`[data-${key}]`)!.textContent = told[key];
    again(verdict, 'data-new');
  };
  for (const b of buttons)
    b.addEventListener('click', () => {
      const part = b.dataset.part as PartOfLine;
      spoiled = spoiled === part ? null : part;
      show();
    });
}

/* ------------------------------------------------------------ the sign */

/** The sign is drawn aside by the reader's own scroll. Without a script, and on
 * a screen too low to hold the account, it stands above it. */
export function initSign(): void {
  const section = document.querySelector<HTMLElement>('[data-sign]');
  if (!section || still()) return;
  const pin = section.querySelector<HTMLElement>('[data-pin]')!;
  const under = pin.querySelector<HTMLElement>('.vy-under .vy-in')!;
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    const k = along(section.getBoundingClientRect().top, section.offsetHeight - pin.offsetHeight);
    /* It stands a moment before it goes, and what is under it stands a moment after. */
    section.style.setProperty('--k', String(Math.min(1, Math.max(0, (k - 0.12) / 0.62))));
  };
  const fit = (): void => {
    section.dataset.held = '';
    if (under.offsetHeight > pin.offsetHeight) delete section.dataset.held;
    draw();
  };
  fit();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  addEventListener('resize', fit);
  void document.fonts.ready.then(fit);
}

/* ------------------------------------------------------------ the signature */

export function initSignature(): void {
  const root = document.querySelector<HTMLElement>('[data-signature]');
  if (!root) return;
  const base = JSON.parse(root.dataset.signature!) as RequestInput;
  const input = root.querySelector<HTMLInputElement>('input')!;
  const run = (): void => {
    const signature = asSignature(input.value);
    const answer = answerWithSignature(base, signature);
    input.style.setProperty('--len', String(Math.max(8, input.value.length)));
    root.querySelector('[data-bytes]')!.textContent = signature || 'No signature';
    root.querySelector('[data-verified]')!.textContent = answer.signatureVerified;
    root.querySelector('[data-valid]')!.textContent = String(answer.valid);
  };
  input.addEventListener('input', run);
  run();
}

/** The codes it refuses with: one is read at a time. */
export function initCodes(): void {
  const root = document.querySelector<HTMLElement>('[data-codes]');
  if (!root) return;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-cause]')];
  for (const b of buttons)
    b.addEventListener('click', () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      root.querySelector('[data-code]')!.textContent = b.textContent;
      root.querySelector('[data-why]')!.textContent = b.dataset.cause!;
    });
}
