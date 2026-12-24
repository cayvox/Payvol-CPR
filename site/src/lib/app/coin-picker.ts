/**
 * The asset picker: a display over one field.
 *
 * It writes the canonical `admin/id` string into `#c-instrument` and nothing
 * else (`instruments.test.ts`). The admin is never a literal here: a truncated
 * one cost four days, so `instruments.ts` reads it from the connected wallet's
 * own holdings or from the committed registry scan, and the technical details
 * say which.
 */
import {
  CANTON_COIN,
  KNOWN_INSTRUMENTS,
  customAdminProblem,
  customIdProblem,
  instrumentSource,
  instrumentString,
  knownInstrument,
} from './instruments';
import type { KnownInstrument } from './instruments';
import { currentReading, readingLine, watchRegistry } from './registry';

declare global {
  interface Window {
    __payvolHoldings?: unknown;
  }
}

export function initCoinPicker(): void {
  const field = document.querySelector<HTMLInputElement>('#c-instrument');
  const q = <T extends Element>(name: string): T | null =>
    document.querySelector<T>(`[data-coin="${name}"]`);
  const dialog = q<HTMLDialogElement>('dialog');
  if (field === null || dialog === null) return;

  const sym = q<HTMLElement>('sym');
  const mark = q<HTMLImageElement>('mark');
  const unknown = q<HTMLElement>('unknown');
  const adminIn = q<HTMLInputElement>('admin');
  const idIn = q<HTMLInputElement>('id');
  const customSaid = q<HTMLElement>('custom-said');
  const use = q<HTMLButtonElement>('use');
  const rows = [...document.querySelectorAll<HTMLButtonElement>('[data-coin="option"]')];
  const say = (name: string, text: string): void => {
    const node = q<HTMLElement>(name);
    if (node !== null) node.textContent = text;
  };

  const wallet = instrumentSource(window.__payvolHoldings ?? null);
  /** Canton Coin's admin may come from the wallet; every other from its registry. */
  const sourceOf = (known: KnownInstrument) =>
    known.key === CANTON_COIN.key ? wallet : known.source;

  let unwatch: () => void = () => undefined;

  /** Put an asset in the field, and everything that names it on the page with it. */
  const choose = (value: string, provenance: string): void => {
    const known = knownInstrument(value);
    field.value = value;
    if (sym !== null) sym.textContent = known?.symbol ?? value.split('/').slice(1).join('/');
    const row = rows.find((r) => r.dataset['coinKey'] === known?.key);
    const img = row?.querySelector('img');
    if (mark !== null) {
      mark.hidden = img === undefined || img === null;
      if (img) {
        mark.src = img.src;
        mark.className = img.className;
      }
    }
    for (const r of rows) r.setAttribute('aria-pressed', String(r === row));
    if (unknown !== null) unknown.hidden = known !== null;
    say('cc-id', value);
    say('cc-src', provenance);

    unwatch();
    unwatch = () => undefined;
    if (known === null) {
      say('scale', 'not checked: this app does not read its registry');
    } else {
      const show = (reading = currentReading(known)): void =>
        say(
          'scale',
          `up to ${reading.decimals}, ${readingLine(known, reading)}` +
            (reading.changed.length > 0
              ? `. The registry has changed since it was captured: ${reading.changed.join('; ')}`
              : ''),
        );
      show();
      /* The form's own check reads the same answer, so it runs again with it. */
      unwatch = watchRegistry(known, (reading) => {
        show(reading);
        field.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };

  choose(instrumentString(wallet), wallet.provenance);

  /* A real dialog: it keeps the focus while open and gives it back after. */
  q<HTMLButtonElement>('toggle')?.addEventListener('click', () => dialog.showModal());
  q<HTMLButtonElement>('close')?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  for (const row of rows) {
    const known = KNOWN_INSTRUMENTS.find((k) => k.key === row.dataset['coinKey']);
    if (known === undefined) continue;
    row.addEventListener('click', () => {
      choose(instrumentString(sourceOf(known)), sourceOf(known).provenance);
      dialog.close();
    });
  }

  /* A half-typed asset cannot be used: a truncated admin fails much later, in a
     wallet, as "insufficient balance". */
  const problem = (): string | null =>
    customAdminProblem(adminIn?.value ?? '') ?? customIdProblem(idIn?.value ?? '');
  const check = (): void => {
    const wrong = problem();
    if (use !== null) use.disabled = wrong !== null;
    const typed = (adminIn?.value ?? '') !== '';
    if (customSaid !== null)
      customSaid.textContent = typed && wrong !== null ? `Not yet: ${wrong}.` : '';
  };
  adminIn?.addEventListener('input', check);
  idIn?.addEventListener('input', check);
  const useIt = (): void => {
    if (problem() !== null) return;
    choose(
      `${(adminIn?.value ?? '').trim()}/${(idIn?.value ?? '').trim()}`,
      'what you entered here',
    );
    dialog.close();
  };
  use?.addEventListener('click', useIt);
  /* Enter inside the dialog uses the asset; it must not submit the request. */
  for (const input of [adminIn, idIn])
    input?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      useIt();
    });
}
