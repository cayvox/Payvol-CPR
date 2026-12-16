/**
 * THE INSTRUMENT SELECTOR: A DISPLAY AFFORDANCE OVER ONE FIELD.
 *
 * It writes the canonical `admin/id` string into `#c-instrument` and does
 * nothing else. Picking Canton Coin and pasting the full string produce
 * identical bytes -- `instruments.test.ts` asserts it against this UI.
 *
 * WHY THE ADMIN IS NEVER A LITERAL HERE. A truncated one cost four days: it
 * looked plausible, and the server's "insufficient balance" pointed everywhere
 * except at it. `instruments.ts` reads it from the connected wallet's own Amulet
 * holdings when there is one, and from the committed registry scan otherwise --
 * and the info popover says which, because an admin without its provenance is
 * the value that caused the problem.
 *
 * THE SHAPE IS RELAY'S, THE DATA RULES ARE OURS. A pill trigger, a modal with a
 * search field and rows of mark-symbol-name, the reader's own figure on the
 * right. What differs is what our data supports: one network so no chain
 * column, and a balance only when a wallet is connected -- nothing rather than a
 * zero, because a zero is a claim about someone's holdings.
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
import type { InstrumentSource, KnownInstrument } from './instruments';
import { currentReading, readingLine, watchRegistry, type RegistryReading } from './registry';

declare global {
  interface Window {
    __payvolHoldings?: unknown;
    __payvolBalance?: string;
  }
}

export function initCoinPicker(): void {
  const field = document.querySelector<HTMLInputElement>('#c-instrument');
  const modal = document.querySelector<HTMLElement>('[data-coin="modal"]');
  if (field === null || modal === null) return;

  const q = <T extends Element>(name: string): T | null =>
    document.querySelector<T>(`[data-coin="${name}"]`);

  const sym = q<HTMLElement>('sym');
  const pop = q<HTMLElement>('pop');
  const idOut = q<HTMLElement>('cc-id');
  const netOut = q<HTMLElement>('cc-net');
  const srcOut = q<HTMLElement>('cc-src');
  const balOut = q<HTMLElement>('cc-bal');
  const search = q<HTMLInputElement>('search');
  const empty = q<HTMLElement>('empty');
  const fields = q<HTMLElement>('fields');
  const adminIn = q<HTMLInputElement>('admin');
  const idIn = q<HTMLInputElement>('id');
  const said = q<HTMLElement>('custom-said');
  const use = q<HTMLButtonElement>('use');
  const infoBtn = q<HTMLButtonElement>('info');
  const mark = q<HTMLImageElement>('mark');
  const markNone = q<HTMLElement>('mark-none');
  const decimalsOut = q<HTMLElement>('decimals');
  const scaleOut = q<HTMLElement>('scale');

  /**
   * Set the field and tell the form, so the encoder re-runs as on a keystroke.
   *
   * The pill's mark is the chosen row's own image, or none for a custom
   * instrument: a mark beside an instrument it does not belong to is a claim
   * about which asset this is.
   */
  const write = (value: string, symbol: string, markSrc: string | null): void => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    if (sym !== null) sym.textContent = symbol;
    if (mark !== null && markSrc !== null) mark.src = markSrc;
    if (mark !== null) mark.hidden = markSrc === null;
    if (markNone !== null) markNone.hidden = markSrc !== null;
  };

  /**
   * Say how many decimal places the chosen instrument takes, and from where.
   *
   * The refusal itself is `create.ts`'s, which reads the same `currentReading`.
   * This is the sentence that tells a reader the rule before they break it.
   */
  const showScale = (known: KnownInstrument | null, reading: RegistryReading | null): void => {
    if (known === null || reading === null) {
      const said =
        'A custom instrument: its registry is not one this app reads, so no decimal check is made.';
      if (scaleOut !== null) scaleOut.textContent = said;
      if (decimalsOut !== null) decimalsOut.textContent = said;
      return;
    }
    const places = `${known.symbol} takes up to ${reading.decimals} decimal places`;
    const changed =
      reading.changed.length > 0
        ? ` The registry has changed since it was captured: ${reading.changed.join('; ')}.`
        : '';
    if (scaleOut !== null)
      scaleOut.textContent = `${places}, ${readingLine(known, reading)}.${changed}`;
    if (decimalsOut !== null)
      decimalsOut.textContent = `${places}, ${readingLine(known, reading)}.`;
  };

  /* One registry watch at a time: the chosen instrument's. When an answer
     arrives the form re-renders, because its decimal check reads it. */
  let unwatch: () => void = () => undefined;
  let chosen: KnownInstrument | null = null;
  const watch = (known: KnownInstrument | null): void => {
    unwatch();
    unwatch = () => undefined;
    chosen = known;
    if (known === null) {
      showScale(null, null);
      return;
    }
    showScale(known, currentReading(known));
    unwatch = watchRegistry(known, (reading) => {
      if (chosen !== known) return;
      showScale(known, reading);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  const source: InstrumentSource = instrumentSource(window.__payvolHoldings ?? null);

  const describe = (id: string, network: string, provenance: string): void => {
    if (idOut !== null) idOut.textContent = id;
    if (netOut !== null) netOut.textContent = network;
    if (srcOut !== null) srcOut.textContent = `Admin read from ${provenance}.`;
  };

  /** The source for a known instrument: Canton Coin may come from the wallet. */
  const sourceOf = (known: KnownInstrument): InstrumentSource =>
    known.key === CANTON_COIN.key ? source : known.source;

  /** Each known instrument's mark, read off its own row, so the pill can follow. */
  const marks = new Map<string, string>();
  for (const row of document.querySelectorAll<HTMLElement>('[data-coin="option"]')) {
    const src = row.querySelector('img')?.getAttribute('src');
    if (src != null && row.dataset['coinKey'] !== undefined) marks.set(row.dataset['coinKey'], src);
  }

  describe(instrumentString(source), source.network, source.provenance);
  write(instrumentString(source), CANTON_COIN.symbol, marks.get(CANTON_COIN.key) ?? null);
  watch(CANTON_COIN);

  /*
   * THE PILL FOLLOWS THE FIELD, WHOEVER SET IT.
   *
   * "Use the example" refills the form, instrument included, without passing
   * through this picker. With one instrument that could not show the wrong
   * mark; with two, the pill said CBTC over a Canton Coin request. `create.ts`
   * signals `change` when it sets the field, and this re-reads it.
   */
  field.addEventListener('change', () => {
    const known = knownInstrument(field.value);
    const parts = field.value.split('/');
    if (sym !== null) sym.textContent = known?.symbol ?? parts.slice(1).join('/');
    const src = known === null ? null : (marks.get(known.key) ?? null);
    if (mark !== null && src !== null) mark.src = src;
    if (mark !== null) mark.hidden = src === null;
    if (markNone !== null) markNone.hidden = src !== null;
    describe(
      field.value,
      known?.source.network ?? source.network,
      known?.source.provenance ?? 'the example on this screen',
    );
    if (known !== chosen) watch(known);
  });

  /* A balance only when a wallet reported one. Nothing, never a zero: a zero is
     a claim about someone's holdings and we have not read them. */
  if (balOut !== null && typeof window.__payvolBalance === 'string') {
    balOut.textContent = window.__payvolBalance;
  }

  const open = (): void => {
    modal.hidden = false;
    search?.focus();
  };
  const close = (): void => {
    modal.hidden = true;
    if (fields !== null) fields.hidden = true;
  };

  q<HTMLButtonElement>('toggle')?.addEventListener('click', open);
  q<HTMLButtonElement>('close')?.addEventListener('click', close);
  q<HTMLElement>('scrim')?.addEventListener('click', close);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.hidden) close();
  });

  /* The info popover is the pill's, not the modal's: it describes what is
     already chosen rather than helping choose. */
  infoBtn?.addEventListener('click', () => {
    if (pop === null) return;
    pop.hidden = !pop.hidden;
    infoBtn.setAttribute('aria-expanded', String(!pop.hidden));
  });
  document.addEventListener('click', (event) => {
    const target = event.target as Node;
    if (pop === null || pop.hidden) return;
    if (!pop.contains(target) && infoBtn?.contains(target) !== true) {
      pop.hidden = true;
      infoBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  /** Filter on the row's own search terms, so a row owns what matches it. */
  search?.addEventListener('input', () => {
    const needle = (search.value ?? '').trim().toLowerCase();
    let shown = 0;
    for (const row of document.querySelectorAll<HTMLElement>('[data-coin-search]')) {
      const hit = needle === '' || (row.dataset['coinSearch'] ?? '').includes(needle);
      row.hidden = !hit;
      if (hit) shown += 1;
    }
    if (empty !== null) empty.hidden = shown > 0;
  });

  for (const row of document.querySelectorAll<HTMLButtonElement>('[data-coin="option"]')) {
    const known = KNOWN_INSTRUMENTS.find((k) => k.key === row.dataset['coinKey']);
    if (known === undefined) continue;
    row.addEventListener('click', () => {
      const chosenSource = sourceOf(known);
      write(
        instrumentString(chosenSource),
        known.symbol,
        row.querySelector('img')?.getAttribute('src') ?? null,
      );
      describe(instrumentString(chosenSource), chosenSource.network, chosenSource.provenance);
      watch(known);
      close();
    });
  }

  q<HTMLButtonElement>('custom')?.addEventListener('click', () => {
    if (fields !== null) fields.hidden = false;
    adminIn?.focus();
  });

  /**
   * A custom instrument cannot be used half-typed.
   *
   * The same 68-hex rule the recipient field applies, for the same reason: a
   * value between "obviously a placeholder" and "actually complete" is where a
   * truncation hides, and an instrument nobody holds fails as "insufficient
   * balance" rather than as a bad identifier.
   */
  const check = (): void => {
    const problem = customAdminProblem(adminIn?.value ?? '') ?? customIdProblem(idIn?.value ?? '');
    if (use !== null) use.disabled = problem !== null;
    if (said !== null) {
      said.textContent =
        problem === null ? 'Complete. Encoded exactly as typed.' : `Not ready: ${problem}.`;
    }
  };
  adminIn?.addEventListener('input', check);
  idIn?.addEventListener('input', check);
  check();

  use?.addEventListener('click', () => {
    const admin = (adminIn?.value ?? '').trim();
    const id = (idIn?.value ?? '').trim();
    if (customAdminProblem(admin) !== null || customIdProblem(id) !== null) return;
    write(`${admin}/${id}`, id, null);
    describe(`${admin}/${id}`, source.network, 'what you entered on this screen');
    /* Typed by hand is still that instrument if it is exactly one the app
       knows, and the decimal check follows the bytes, not the route taken. */
    watch(knownInstrument(`${admin}/${id}`));
    close();
  });
}
