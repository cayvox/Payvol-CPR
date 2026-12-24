/**
 * Verify, in the browser.
 *
 * Renders whatever `diagnose()` returned and nothing more. This module decides
 * where things go on the page; it never decides whether a request is valid.
 */
import { diagnose } from './diagnose';
import type { Finding, Verdict } from './diagnose';
import type { Payvol } from '@payvol/core';
import { VECTOR_COUNT } from './vectors';
import { EXAMPLES } from './examples';
import { payLink, pastedRequest } from './link';
import { lineParts } from '../product/line-parts';
import { knownInstrument, scaleProblem } from './instruments';
import { payRefusal } from './pay';
import { pinnedReading } from './registry';

const esc = (s: string): string =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string,
  );

function el<T extends Element>(key: string): T | null {
  return document.querySelector<T>(`[data-verify="${key}"]`);
}

export interface Headline {
  readonly tone: 'none' | 'error' | 'refused' | 'advisory' | 'pass';
  readonly title: string;
  readonly detail: string;
}

/** Why Pay would refuse this one, or `null`. Asked of Pay's own decision. */
function refusal(v: Verdict): string | null {
  if (v.payvol === null || v.payvol.type !== 'transfer' || v.tone === 'error') return null;
  const known = knownInstrument(v.payvol.instrument);
  const scale =
    known === null || v.payvol.amount === undefined
      ? null
      : scaleProblem(v.payvol.amount, pinnedReading(known).decimals, known.symbol);
  return payRefusal(v.payvol, v, scale);
}

/**
 * The verdict in words.
 *
 * IT CANNOT DISAGREE WITH PAY. This screen said "A conforming wallet would
 * accept this request" about a recipient that is not a party id, a request with
 * no deadline and one with no amount, while Pay refused all three: it counted
 * the package's errors and dropped its warnings. Well formed and payable are two
 * questions, so there are two answers, and the second is `payRefusal`'s.
 */
export function headline(v: Verdict): Headline {
  const errors = v.findings.filter((f) => f.severity === 'error').length;
  const notes = v.findings.filter((f) => f.severity === 'advisory').length;
  const plural = (n: number, one: string, many: string): string => (n === 1 ? one : `${n} ${many}`);

  if (v.tone === 'none') {
    return {
      tone: 'none',
      title: 'Paste a request to check it.',
      detail: 'Nothing leaves your browser.',
    };
  }
  if (v.payvol === null) {
    return {
      tone: 'error',
      title: 'This is not a payment request.',
      detail: 'It could not be read as a canton: line, a payment link or a request in JSON.',
    };
  }
  if (errors > 0) {
    const also = notes > 0 ? `, and ${plural(notes, 'one note applies', 'notes apply')}` : '';
    return {
      tone: 'error',
      title: 'A conforming wallet would refuse this request.',
      detail: `It can be read, but ${plural(errors, 'one rule fails', 'rules fail')}${also}.`,
    };
  }
  const why = refusal(v);
  if (why !== null) {
    return {
      tone: 'refused',
      title: 'Well formed, but it cannot be paid as written.',
      detail: why,
    };
  }
  const open = v.payvol.type === 'transfer' && (v.payvol.amount ?? '') === '';
  return {
    tone: v.tone === 'advisory' ? 'advisory' : 'pass',
    title: 'Well formed, and Pay would take it.',
    detail:
      (notes > 0
        ? `Every rule passes, with ${plural(notes, 'one note', 'notes')} about how it is written.`
        : 'Every rule passes.') +
      (open ? ' The payer enters the amount.' : '') +
      ' Who wrote it is not checked.',
  };
}

function findingMarkup(
  f: Pick<Finding, 'severity' | 'title' | 'rule' | 'detail'>,
  by: string,
): string {
  return (
    `<li data-tone="${f.severity === 'error' ? 'err' : f.severity === 'pass' ? 'ok' : 'warn'}">` +
    `<strong>${esc(f.title)}</strong><p>${esc(f.detail)}</p>` +
    `<small><code>${esc(f.rule)}</code> ${esc(by)}</small></li>`
  );
}
const pinned = (f: Finding): string =>
  f.vectors.length > 0 ? `pinned by ${f.vectors.join(', ')}` : 'no committed test case covers this';

/**
 * The app's own decimal-places note, kept apart from the package's findings.
 *
 * `diagnose()` reports only what `@payvol/core` returns, and core accepts any
 * number of decimal places (ADR-0123 keeps it instrument-agnostic). The
 * instrument's registry does not, so Verify WARNS -- Request and Pay refuse --
 * and the note says whose check it is. It never moves the verdict, which stays
 * the package's.
 *
 * PINNED, NOT LIVE. This screen says "Nothing leaves your browser", and a live
 * registry read would make that false. So it uses the committed capture and
 * names its date; Pay, which reads live, is where a payer gets today's answer.
 */
export function registryNote(payvol: Payvol | null): string | null {
  if (payvol === null || payvol.type !== 'transfer' || payvol.amount === undefined) return null;
  const known = knownInstrument(payvol.instrument);
  if (known === null) return null;
  const reading = pinnedReading(known);
  const problem = scaleProblem(payvol.amount, reading.decimals, known.symbol);
  if (problem === null) return null;
  /* Not `readingLine`: its pinned sentence promises a live read, and this
     screen makes none. */
  return `${problem} The decimal places are from the committed registry capture of ${reading.at.slice(0, 10)}; this screen reads nothing live. Request and Pay refuse this amount; @payvol/core accepts it, because it does not know the instrument.`;
}

/** Each field of a request in its own words and its own colour. */
const FIELD_NAMES: Record<string, string> = {
  payee: 'Paid to',
  instrument: 'Asset',
  amount: 'Amount',
  reference: 'Invoice number',
  expiry: 'Pay by',
  label: 'Name',
  message: 'Message',
};

/** The line as it was given, with each value named, so it can be read by eye. */
function lineMarkup(line: string): string {
  if (!/^(web\+)?canton:/i.test(line)) return '';
  return lineParts(line)
    .map((p) =>
      p.field === null
        ? `<span>${esc(p.text)}</span>`
        : `<b data-of="${esc(p.field)}">${esc(p.text)}</b>`,
    )
    .join('');
}

function fieldsMarkup(payvol: Payvol): string {
  const of = payvol as unknown as Record<string, unknown>;
  return Object.entries({ ...of, payee: of['recipient'] })
    .filter(([k, v]) => FIELD_NAMES[k] !== undefined && typeof v === 'string' && v !== '')
    .sort(([a], [b]) => Object.keys(FIELD_NAMES).indexOf(a) - Object.keys(FIELD_NAMES).indexOf(b))
    .map(
      ([k, v]) => `<div data-of="${k}"><dt>${FIELD_NAMES[k]}</dt><dd>${esc(String(v))}</dd></div>`,
    )
    .join('');
}

function paint(v: Verdict, text: string): void {
  const said = headline(v);
  const main = document.querySelector<HTMLElement>('main');
  if (main) main.dataset['tone'] = said.tone;
  const set = (key: string, words: string): void => {
    const node = el(key);
    if (node) node.textContent = words;
  };
  set('vtitle', said.title);
  set('vsub', said.detail);

  const line = el('line');
  if (line) line.innerHTML = lineMarkup(pastedRequest(text));
  const fields = el('fields');
  if (fields) fields.innerHTML = v.payvol === null ? '' : fieldsMarkup(v.payvol);

  const findings = el('findings');
  if (findings) {
    const note = registryNote(v.payvol);
    findings.innerHTML =
      v.findings.map((f) => findingMarkup(f, pinned(f))).join('') +
      (note === null
        ? ''
        : findingMarkup(
            {
              severity: 'advisory',
              title: 'More decimal places than the asset has',
              rule: 'registry decimals',
              detail: note,
            },
            'this app’s own check, not a rule of the profile',
          ));
  }
  set(
    'further',
    v.payvol === null
      ? ''
      : `${v.rulesConsidered} rules can fail here, and ${VECTOR_COUNT} committed test cases pin what they say.`,
  );
  set('canonical', v.canonical?.text ?? '');
  set('digest', v.canonical?.digest ?? '—');

  const fix = el<HTMLButtonElement>('fix');
  if (fix) fix.hidden = !v.findings.some((f) => f.fix !== undefined);
  const pay = el<HTMLAnchorElement>('pay');
  if (pay) {
    const line = pastedRequest(text);
    pay.hidden = !['pass', 'advisory'].includes(said.tone) || !/^(web\+)?canton:/i.test(line);
    if (!pay.hidden) pay.href = payLink(line, '');
  }
}

export async function initVerify(): Promise<void> {
  const input = el<HTMLTextAreaElement>('input');
  if (!input) return;

  let current: Verdict | null = null;
  let newest = 0;

  const run = async (): Promise<void> => {
    const mine = ++newest;
    const verdict = await diagnose(input.value);
    if (mine !== newest) return;
    current = verdict;
    paint(current, input.value);
  };

  input.addEventListener('input', () => void run());

  // Load an example: one of the entries in `examples.ts`, cycled.
  //
  // NOT hand-written copy, and not a random pick. Every example there is run
  // through the packages by `examples.test.ts` on every commit, which asserts
  // it produces exactly the codes it claims. So this button cannot show a
  // scenario the packages would not produce, which is the whole reason the
  // rule exists: the design source's original example displayed three failing
  // rules for a request the packages accept.
  let nextExample = 0;
  el('example')?.addEventListener('click', () => {
    const chosen = EXAMPLES[nextExample % EXAMPLES.length];
    nextExample += 1;
    if (chosen) input.value = chosen.uri;
    void run();
  });

  el('fix')?.addEventListener('click', () => {
    const spelled = current?.findings.find((f) => f.fix !== undefined)?.fix;
    if (spelled === undefined) return;
    input.value = spelled;
    void run();
  });

  await run();
}
