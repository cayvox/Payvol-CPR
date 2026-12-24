/**
 * The three calls of the developers' section, run again on every key pressed in
 * the sample: what `encode()` makes, what `decode()` reads back out of it, and
 * what `validate()` says. A call that throws leaves the ones after it unrun.
 */
import { referenceInUri, threeCalls } from './product/request-run';
import type { RequestInput } from './product/request-shape';

export interface Told {
  /** What the call returned, that it threw or said no, or that it was never reached. */
  is: 'gives' | 'threw' | 'false' | 'unrun';
  text: string;
  /** A line over the answer: the code behind a `false`, or that the call threw. */
  over: string;
}

/** What the page prints beside each of the three calls. */
export function tellCalls(base: RequestInput, amount: string, reference: string): Told[] {
  const rest: RequestInput = { ...base, amount };
  delete rest.reference;
  const gave = threeCalls({ ...rest, ...(reference === '' ? {} : { reference }) });
  return [0, 1, 2].map((i) => {
    const g = gave[i];
    if (!g) return { is: 'unrun', text: 'not reached', over: '' };
    if (g.ok) return { is: 'gives', text: g.gives === '' ? 'undefined' : g.gives, over: '' };
    return g.threw
      ? { is: 'threw', text: g.code, over: 'throws' }
      : { is: 'false', text: 'false', over: g.code };
  });
}

/** The line cut where the number starts, so the page can set the number apart. */
export function cutAtNumber(uri: string): [string, string] {
  const number = referenceInUri(uri);
  return [number ? uri.slice(0, -number.length) : uri, number];
}

/** How long the giant word is, for the type to be set to its column. */
export const wordWidth = (text: string): string => String(Math.max(6, [...text].length));

export function initCode(): void {
  const root = document.querySelector<HTMLElement>('[data-code-run]');
  if (!root) return;
  const base = JSON.parse(root.dataset.input!) as RequestInput;
  const fields = [...root.querySelectorAll<HTMLInputElement>('input')];
  const cells = [...root.querySelectorAll<HTMLElement>('[data-gave]')];
  const value = (name: string) => fields.find((f) => f.name === name)!.value;

  const run = (): void => {
    for (const f of fields) f.style.setProperty('--ch', String(Math.max(1, f.value.length)));
    tellCalls(base, value('amount'), value('reference')).forEach(({ is, text, over }, i) => {
      const cell = cells[i]!;
      const out = cell.querySelector<HTMLElement>('[data-out]')!;
      cell.dataset.gave = is;
      out.dataset.over = over;
      out.style.setProperty('--len', wordWidth(text));
      if (i === 0 && is === 'gives') {
        const [line, number] = cutAtNumber(text);
        const mark = document.createElement('b');
        mark.textContent = number;
        out.replaceChildren(line, mark);
      } else out.textContent = text;
    });
  };
  for (const f of fields) f.addEventListener('input', run);
  if (fields.some((f) => f.value !== f.defaultValue)) run();
}
