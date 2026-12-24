/**
 * The Request page, run on the reader's own request.
 *
 * Everything the page shows is one line: the squares of the code, the tape that
 * runs across the screen, the message, the tag's bytes. The packages write that
 * line from the two fields at the top, and `carriersOf` refuses to go on if the
 * three carriers do not hold it exactly.
 */
import { followLit, type LitField } from './front-qr';
import { NO_NUMBER, REF_CAP, groupAmount, isTooLongReference, referenceNote } from './front-ref';
import { requestWith } from './landing-end';
import { carriersOf } from './product/request-carriers';
import { amountAdvice, firstSentence, runRequest } from './product/request-run';
import type { RequestInput } from './product/request-shape';
import { countOf, fieldsOf, spell, symbolOf, symbolSvg } from './product/request-squares';

/** One letter of the number, and its own squares as they stand in the code. */
export interface Letter {
  char: string;
  /** Two halves of four squares for each character of the line, true for dark. */
  halves: boolean[][];
}

/**
 * The squares of each letter, taken out of the finished symbol. A half is laid
 * out by its squares' own rows and columns there, so it looks as it does in it.
 */
export function lettersOf(uri: string, reference: string): Letter[] {
  const { at, cells } = symbolOf(uri);
  return spell(uri, reference).map(({ char, range: [from, to] }) => ({
    char,
    halves: at
      .slice(from, to)
      .flatMap((squares) => [squares.slice(0, 4), squares.slice(4)])
      .map((half) => [...half].sort((a, b) => a - b).map((c) => cells[c] === 1)),
  }));
}

/** The line cut into the four things it says: what names each, and what it is. */
export function said(
  uri: string,
): Record<'payee' | 'asset' | 'amount' | 'number', [string, string]> {
  const { payee, asset, amount, reference } = fieldsOf(uri);
  let from = 0;
  const cut = ([start, end]: [number, number]): [string, string] => {
    if (start < from || end <= start) throw new Error('request: the line lacks a field.');
    const two: [string, string] = [uri.slice(from, start), uri.slice(start, end)];
    from = end;
    return two;
  };
  const parts = {
    payee: cut(payee),
    asset: cut(asset),
    amount: cut(amount),
    number: cut(reference),
  };
  if (from !== uri.length) throw new Error('request: the line says more than the page shows.');
  return parts;
}

export type Made =
  | {
      ok: true;
      uri: string;
      reference: string;
      amount: string;
      letters: Letter[];
      header: string[];
      bytes: string[];
      /** How many of the last bytes are the number. */
      own: number;
      count: string;
    }
  | { ok: false; field: 'amount' | 'reference'; code: string; why: string };

/** The page for one amount and one number, or the library's reason against it. */
export function made(base: RequestInput, amount: string, reference: string): Made {
  if (!amount) return { ok: false, field: 'amount', code: 'No amount', why: 'Write one here.' };
  /* A number is taken whole or refused whole, in the words of every number field. */
  if (!reference) return { ok: false, field: 'reference', code: '', why: NO_NUMBER };
  for (const [field, text] of [
    ['reference', reference],
    ['amount', amount],
  ] as const)
    if (isTooLongReference(text)) return { ok: false, field, code: '', why: referenceNote(text) };
  const out = runRequest({ ...base, amount, reference });
  if (!out.ok) {
    /* The number is only at fault if the same request stands without it. */
    const alone = runRequest({ ...base, amount, reference: base.reference! });
    return {
      ok: false,
      field: alone.ok ? 'reference' : 'amount',
      code: out.code,
      why: (!alone.ok && amountAdvice(amount)) || firstSentence(out.message),
    };
  }
  const { uri } = out.artifact;
  const { header, bytes } = carriersOf(uri);
  const [from, to] = fieldsOf(uri).reference;
  return {
    ok: true,
    uri,
    reference: out.artifact.reference,
    amount,
    letters: lettersOf(uri, out.artifact.reference),
    header,
    bytes,
    own: to - from,
    count: countOf([from, to], [...out.artifact.reference].length),
  };
}

/**
 * How far along the tape the hand is, from 0 to 1, for a section that starts at
 * `top` (from the top of the window) and holds for `hold` pixels of scroll.
 */
export const along = (top: number, hold: number): number =>
  hold <= 0 ? 0 : Math.min(1, Math.max(0, -top / hold));

/* ------------------------------------------------------------ in the page */

const el = (tag: string, text: string, cls?: string): HTMLElement => {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

export function letterNode({ char, halves }: Letter): HTMLElement {
  const node = el('li', '');
  const squares = el('span', '', 'rq-squares');
  for (const half of halves) {
    const box = el('i', '');
    for (const dark of half) box.append(el('b', '', dark ? 'is-dark' : undefined));
    squares.append(box);
  }
  node.append(squares, el('em', char));
  return node;
}

export function initRequest(): void {
  const root = document.querySelector<HTMLElement>('[data-request]');
  if (!root) return;
  const base = JSON.parse(root.dataset.input!) as RequestInput;
  const all = (name: string): HTMLElement[] => [
    ...document.querySelectorAll<HTMLElement>(`[data-rq="${name}"]`),
  ];
  const fields = {
    amount: root.querySelector<HTMLInputElement>('[name=amount]')!,
    reference: root.querySelector<HTMLInputElement>('[name=reference]')!,
  };
  const status = root.querySelector<HTMLElement>('[data-status]')!;
  const qr = followLit(root.querySelector<SVGSVGElement>('[data-code] svg')!, root.dataset.uri!, 4);
  const paper = document.querySelector<SVGSVGElement>('[data-paper] svg');
  const printed = paper && followLit(paper, root.dataset.uri!, 4);
  let uri = root.dataset.uri!;
  let file = '';

  const run = (): void => {
    for (const f of Object.values(fields))
      f.style.setProperty('--ch', String(Math.max(3, f.value.length)));
    const now = made(base, fields.amount.value.trim(), fields.reference.value.trim());
    for (const [name, f] of Object.entries(fields))
      f.setAttribute('aria-invalid', String(!now.ok && now.field === name));
    root.toggleAttribute('data-refused', !now.ok);
    /* Nothing to take away while there is no code for what is written. */
    root.querySelector<HTMLElement>('[data-acts]')!.inert = !now.ok;
    if (!now.ok) {
      status.replaceChildren(...(now.code ? [el('b', now.code), ' '] : []), now.why);
      return;
    }
    status.textContent = now.count;
    for (const a of all('make')) a.setAttribute('href', requestWith(now.reference, now.amount));
    if (now.uri === uri) return;
    uri = now.uri;
    qr.show(uri);
    printed?.show(uri);
    for (const n of all('number')) n.textContent = now.reference;
    for (const n of all('sum')) {
      n.textContent = groupAmount(now.amount);
      n.style.setProperty('--c', String(n.textContent.length));
    }
    const parts = said(uri);
    for (const n of all('amount-part')) n.textContent = parts.amount[1];
    for (const n of all('number-part')) n.textContent = parts.number[1];
    for (const n of all('letters')) {
      n.style.setProperty('--n', String(Math.min(REF_CAP, now.letters.length)));
      n.replaceChildren(...now.letters.map(letterNode));
    }
    for (const n of all('line'))
      n.replaceChildren(uri.slice(0, -now.own), el('b', parts.number[1]));
    for (const n of all('bytes')) {
      n.style.setProperty('--b', String(now.header.length + now.bytes.length));
      n.replaceChildren(
        ...[...now.header, ...now.bytes].map((b, i, list) =>
          el('i', b, i >= list.length - now.own ? 'is-no' : undefined),
        ),
      );
    }
    for (const n of all('copy-line')) n.dataset.copy = uri;
    for (const n of all('copy-bytes')) n.dataset.copy = [...now.header, ...now.bytes].join(' ');
    give();
  };
  /** The code as a file to print: plain ink, with the clear ground it needs. */
  const give = (): void => {
    URL.revokeObjectURL(file);
    file = URL.createObjectURL(new Blob([symbolSvg(symbolOf(uri))], { type: 'image/svg+xml' }));
    for (const a of all('save')) {
      a.setAttribute('href', file);
      a.setAttribute('download', 'payment-request.svg');
      a.hidden = false;
    }
  };

  for (const [name, f] of Object.entries(fields)) {
    f.addEventListener('input', run);
    f.addEventListener('focus', () => {
      qr.light(name as LitField);
      if (f.value === f.defaultValue) f.select();
    });
    f.addEventListener('blur', () => qr.light(null));
  }
  root.querySelector('form')?.addEventListener('submit', (e) => e.preventDefault());
  give();
  /* A browser may bring back what was typed before the page was left. */
  run();
}

/**
 * The tape: the window onto it scrolls sideways by itself without a script. With
 * one, the page holds and the reader's own scroll carries the line past.
 */
export function initTape(): void {
  const section = document.querySelector<HTMLElement>('[data-tape]');
  const pin = section?.querySelector<HTMLElement>('[data-pin]');
  if (!section || !pin || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  section.dataset.held = '';
  pin.removeAttribute('tabindex');
  let far = 0;
  let hold = 0;
  let frame = 0;
  const draw = (): void => {
    frame = 0;
    pin.scrollLeft = far * along(section.getBoundingClientRect().top, hold);
  };
  const measure = (): void => {
    far = pin.scrollWidth - pin.clientWidth;
    /* The hand goes half as far as the line does. */
    section.style.setProperty('--hold', `${Math.round(far * 0.5)}px`);
    hold = section.offsetHeight - pin.offsetHeight;
    draw();
  };
  measure();
  addEventListener('scroll', () => (frame ||= requestAnimationFrame(draw)), { passive: true });
  new ResizeObserver(measure).observe(pin);
  new ResizeObserver(measure).observe(pin.firstElementChild!);
}
