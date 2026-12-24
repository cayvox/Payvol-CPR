/**
 * Pay, in the browser: read a request, show it whole, publish it.
 *
 * It has one job and no opinion about wallets (ADR-0056): it reads what was
 * opened, fills the card, and publishes the intent through `intent-store`. The
 * traffic is one way. It never reads the connection, and the wallet control never
 * writes the request.
 *
 * IT COMPUTES, IT DOES NOT ASSERT. Every line comes off the decoded request
 * through `diagnose()`, the function Verify uses, so the two cannot disagree.
 */
import type { TransferPayvol } from '@payvol/core';
import { diagnose, type Verdict } from './diagnose';
import { fit, keepFitted } from './fit';
import { amountProblem, dayInWords, isZero } from './form';
import { publishRequest } from './intent-store';
import { pastedRequest, requestInHash } from './link';
import { fractionalDigits, knownInstrument, scaleProblem, shortParty } from './instruments';
import type { KnownInstrument } from './instruments';
import { currentReading, readingLine, registryHost, watchRegistry } from './registry';
import type { RegistryReading } from './registry';
import { hasCamera, readPicture, watchCamera } from './scan';
import type { PaymentIntent } from './wallet';

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, key: string): T | null =>
  root.querySelector<T>(`[data-pay="${key}"]`);

const set = (root: ParentNode, key: string, text: string): void => {
  const node = el(root, key);
  if (node) node.textContent = text;
};

/**
 * "in 26 days", the way the source writes an expiry.
 *
 * Returns the date itself when the difference is not a whole number of days a
 * person would say out loud, because "in 0 days" is worse than the date.
 */
export function expiresIn(expiry: string | undefined, now: Date): string {
  if (expiry === undefined || expiry === '') return 'no deadline, so it cannot be paid';
  const at = new Date(expiry);
  if (Number.isNaN(at.getTime())) return expiry;
  const ms = at.getTime() - now.getTime();
  if (ms <= 0) return 'expired';
  const days = Math.floor(ms / 86_400_000);
  if (days >= 1) return `in ${days} day${days === 1 ? '' : 's'}`;
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  return 'in under an hour';
}

/**
 * The deadline as a date a payer can compare, then how far off it is.
 *
 * "in 2 days" alone hides which day. The date comes first, with its time, and
 * says it is UTC.
 */
export function deadlineLine(expiry: string | undefined, now: Date): string {
  const relative = expiresIn(expiry, now);
  if (expiry === undefined || expiry === '') return relative;
  const at = new Date(expiry);
  if (Number.isNaN(at.getTime())) return relative;
  const iso = at.toISOString();
  return `${dayInWords(iso)}, ${iso.slice(11, 16)} UTC, ${relative}`;
}

/** One line of the review's checks. `none` is a check this screen did not make. */
export interface ReviewCheck {
  readonly tone: 'ok' | 'warn' | 'err' | 'none';
  readonly text: string;
}

/**
 * What Pay checked before a payer signs, one sentence each.
 *
 * Every line restates a decision made elsewhere -- `validate()`'s warnings, the
 * registry's decimals, the deadline -- so it cannot disagree with the chip or
 * the control. What it adds is that the payer can see WHICH checks passed,
 * rather than one word for all of them.
 */
export function reviewChecks(
  payvol: TransferPayvol,
  verdict: Pick<Verdict, 'warnings'>,
  known: KnownInstrument | null,
  reading: RegistryReading | null,
  now: Date,
): ReviewCheck[] {
  const checks: ReviewCheck[] = [];
  const warned = (code: string): string | undefined =>
    verdict.warnings.find((w) => w.code === code)?.message;

  /* First, because it is the one a phishing request leans on. */
  if (payvol.label !== undefined && payvol.label !== '') {
    checks.push({
      tone: 'warn',
      text: `“${payvol.label}” is a name the requester typed. Nobody has checked it. The party id under Paid to is who receives the money.`,
    });
  }

  const recipient = warned('RECIPIENT_NOT_A_PARTY_ID');
  checks.push(
    recipient === undefined
      ? { tone: 'ok', text: 'The recipient is a complete party id.' }
      : { tone: 'err', text: recipient },
  );

  const admin = warned('INSTRUMENT_ADMIN_NOT_A_PARTY_ID');
  if (admin !== undefined) {
    checks.push({ tone: 'err', text: admin });
  } else if (known === null) {
    checks.push({
      tone: 'none',
      text: 'Not an instrument this app knows, so its registrar and decimal places are not checked here. Compare its id, under Technical details, with what the payee gave you.',
    });
  } else {
    checks.push({
      tone: 'ok',
      text: `The registrar is the one the ${known.source.network} registry names for ${known.symbol}.`,
    });
    if (reading !== null && reading.changed.length > 0) {
      checks.push({
        tone: 'warn',
        text: `The registry has changed since this app captured it: ${reading.changed.join('; ')}.`,
      });
    }
  }

  if (known !== null && reading !== null && payvol.amount !== undefined && payvol.amount !== '') {
    const problem = scaleProblem(payvol.amount, reading.decimals, known.symbol);
    const digits = fractionalDigits(payvol.amount);
    checks.push(
      problem === null
        ? {
            tone: 'ok',
            text: `The amount uses ${digits} decimal place${digits === 1 ? '' : 's'}; ${known.symbol} takes up to ${reading.decimals}.`,
          }
        : { tone: 'err', text: problem },
    );
  }

  const left = expiresIn(payvol.expiry, now);
  checks.push(
    left === 'expired' || payvol.expiry === undefined || payvol.expiry === ''
      ? { tone: 'err', text: `The deadline: ${left}.` }
      : { tone: 'ok', text: `The deadline has not passed; it closes ${left}.` },
  );
  return checks;
}

/**
 * Who the request says is asking, in the requester's own words, in quotes.
 *
 * It was "${label} is asking to be paid": the label as a statement of fact.
 * The label is whatever the requester typed (SPEC section 5, "who is
 * requesting (display)"), nothing checks it, and a request can name anyone.
 * So it is quoted, attributed to the request, and shown beside a tag saying it
 * is not verified (`pay.astro`).
 */
export function askingLine(label: string | undefined): string {
  return label === undefined || label === '' ? 'A requester who gave no name' : `“${label}”`;
}

/**
 * Why this request cannot be paid from this screen, or `null` when it can.
 *
 * ONE DECISION, read by three things that used to decide separately: the chip,
 * the "checked" line, and the request published to the sign control. The chip
 * said "valid" over a control refusing an expiry-less request, because the chip
 * counted errors and warnings and the control also counted the deadline. The
 * comment above the chip already said why that is wrong; it applied the rule to
 * two reasons out of three.
 *
 * THE ORDER IS THE PRECEDENCE, most fundamental first, and the first reason is
 * the one shown:
 *
 *  1. it fails its checks against v0.1;
 *  2. it is well formed but names something no ledger can resolve, in the
 *     warning's own sentence (see `recipient-paste.test.ts`);
 *  3. its amount has more decimal places than the instrument's registry gives
 *     it (ADR-0123). Core accepts any number; the instrument cannot carry them,
 *     and rounding would pay a different amount from the one requested;
 *  4. it has no deadline (ADR-0055);
 *  5. it asks for zero, which is not a payment;
 *
 * A request that states no amount is not refused. The profile leaves the amount
 * to the payer (SPEC.md section 6), and this page asks for it before anything
 * reaches a wallet (`needs-amount` in `intent-store.ts`).
 */
export function payRefusal(
  payvol: TransferPayvol,
  verdict: Pick<Verdict, 'tone' | 'warnings'> & Partial<Pick<Verdict, 'findings'>>,
  scale: string | null = null,
): string | null {
  if (verdict.tone === 'error') {
    /* The package's own first reason, so the button says what is wrong. */
    const first = verdict.findings?.find((f) => f.severity === 'error');
    if (first?.rule === 'EXPIRED')
      return 'Its date has passed, so no wallet should pay it. Ask for a new one.';
    return `This request does not pass its checks. ${first?.detail ?? ''}`.trim();
  }
  const notSettleable = verdict.warnings[0];
  if (notSettleable !== undefined) return notSettleable.message;
  if (scale !== null) return `This amount cannot be paid in this instrument: ${scale}`;
  if (payvol.expiry === undefined || payvol.expiry === '') {
    return 'This request carries no expiry, so it cannot be paid. A request with no deadline stays payable forever, and a conforming wallet refuses one rather than inventing a deadline you never set.';
  }
  if (payvol.amount !== undefined && isZero(payvol.amount)) {
    return 'This request asks for 0, so there is nothing to pay.';
  }
  return null;
}

export async function initPay(): Promise<void> {
  const page = document.querySelector<HTMLElement>('[data-pay-root]');
  const input = document.querySelector<HTMLTextAreaElement>('[data-pay="input"]');
  if (!page || !input) return;
  const root: ParentNode = document;
  const marks = JSON.parse(page.dataset['payMarks'] ?? '{}') as Record<string, string>;
  const main = page.closest<HTMLElement>('main') ?? page;
  const amountIn = el<HTMLInputElement>(root, 'your-amount');
  const sumRow = el(root, 'sum');
  const refRow = el(root, 'ref-row');
  keepFitted(sumRow);
  keepFitted(refRow);

  /*
   * One registry watch per asset, started by the first request that names it, so
   * nothing is read for a page with nothing open. The page says that it reads.
   */
  const watched = new Set<string>();
  const ensureWatched = (known: KnownInstrument): void => {
    const host = registryHost(known);
    if (host === null || watched.has(known.key)) return;
    watched.add(known.key);
    watchRegistry(known, () => void render());
    set(
      root,
      'registry-read',
      `To check ${known.symbol}’s decimal places, your browser reads its public registry at ${host}. No part of this request is sent.`,
    );
  };

  /** `empty`, `unread` or `found`. The page's CSS shows one of the three. */
  const show = (state: 'empty' | 'unread' | 'found', said = ''): void => {
    main.dataset['state'] = state;
    set(root, 'unread', said);
  };

  /* Reading is asynchronous, so a slow answer about the last request could land
     after a quick one about this. Only the newest is shown. */
  let newest = 0;

  async function render(): Promise<void> {
    const mine = ++newest;
    const text = input!.value.trim();
    if (text === '') {
      show('empty');
      publishRequest({ kind: 'empty' });
      return;
    }
    const verdict = await diagnose(text);
    if (mine !== newest) return;
    const payvol = verdict.payvol;

    if (payvol === null || payvol.type !== 'transfer') {
      show(
        'unread',
        payvol === null
          ? 'This is not a payment request. A request starts with canton: or comes as a payvol.xyz link.'
          : 'This request asks for its details from a server, and this page does not open that kind.',
      );
      /* Nothing was decoded, so there is nothing to refuse: the words by the
         field say what is wrong with what was pasted. */
      publishRequest({ kind: 'empty' });
      return;
    }

    const now = new Date();
    const known = knownInstrument(payvol.instrument);
    if (known !== null) ensureWatched(known);
    const reading = known === null ? null : currentReading(known);
    const scaleOf =
      reading === null || known === null
        ? null
        : { decimals: reading.decimals, symbol: known.symbol };

    /* The amount is the request's, or the payer's when it states none. */
    const asks = payvol.amount === undefined || payvol.amount === '';
    const typed = amountIn?.value.trim() ?? '';
    const wrong = asks ? amountProblem(typed, scaleOf) : null;
    const amount = asks ? (wrong === null ? typed : '') : payvol.amount!;
    const paid: TransferPayvol = { ...payvol, ...(amount === '' ? {} : { amount }) };
    const scale =
      known === null || reading === null || asks
        ? null
        : scaleProblem(payvol.amount!, reading.decimals, known.symbol);
    const refusal = payRefusal(payvol, verdict, scale);

    show('found');
    set(root, 'who', askingLine(payvol.label));
    const tag = el(root, 'who-tag');
    if (tag !== null) tag.hidden = payvol.label === undefined || payvol.label === '';

    /* ---- the amount, and what it is an amount of ---- */
    const amountOut = el(root, 'amount');
    const amountBox = el(root, 'your-amount-box');
    if (amountOut !== null) {
      amountOut.hidden = asks;
      amountOut.toggleAttribute('data-fit', !asks);
      amountOut.textContent = payvol.amount ?? '';
    }
    if (amountBox !== null) {
      amountBox.hidden = !asks;
      amountBox.toggleAttribute('data-fit', asks);
      amountBox.dataset['value'] = amountIn?.value || amountIn?.placeholder || '';
    }
    const amountSaid = el(root, 'your-amount-said');
    if (amountSaid !== null) {
      amountSaid.hidden = !asks;
      amountSaid.dataset['tone'] = wrong === null ? '' : 'err';
      amountSaid.textContent =
        wrong === null
          ? 'The request leaves the amount to you.'
          : [wrong.text, wrong.offers.join(' or ')].filter(Boolean).join(' ');
    }
    const markOut = el<HTMLImageElement>(root, 'asset-mark');
    const mark = known === null ? undefined : marks[known.key];
    if (markOut !== null) {
      markOut.hidden = mark === undefined;
      if (mark !== undefined) markOut.src = mark;
      markOut.classList.toggle('is-round', known?.key === 'cc');
    }
    set(root, 'asset-sym', known?.symbol ?? '');
    fit(sumRow);

    set(root, 'reference', payvol.reference ?? '');
    refRow?.toggleAttribute('data-none', payvol.reference === undefined || payvol.reference === '');
    fit(refRow);
    set(root, 'message', payvol.message ?? '');
    const messageRow = el(root, 'message-row');
    if (messageRow !== null) messageRow.hidden = (payvol.message ?? '') === '';

    set(root, 'to', payvol.recipient);
    set(
      root,
      'asset-line',
      known === null
        ? 'An asset this app does not know'
        : `${known.subtitle.startsWith('by ') ? `${known.symbol} ${known.subtitle}` : known.subtitle}`,
    );
    set(root, 'expiry', deadlineLine(payvol.expiry, now));
    set(root, 'instrument', payvol.instrument);
    set(
      root,
      'registrar',
      known === null ? 'not one this app knows' : shortParty(known.source.admin),
    );
    set(
      root,
      'decimals-source',
      known === null || reading === null
        ? 'not checked: this app does not read this asset’s registry'
        : `up to ${reading.decimals}, ${readingLine(known, reading)}`,
    );
    set(root, 'digest', verdict.canonical?.digest ?? '—');
    set(root, 'line', pastedRequest(text));

    /* ---- the checks: the ones that need a look stand out, the rest are counted ---- */
    const checks = reviewChecks(paid, verdict, known, reading, now);
    const list = (key: string, of: readonly ReviewCheck[]): void =>
      el(root, key)?.replaceChildren(
        ...of.map((check) => {
          const li = document.createElement('li');
          li.dataset['tone'] = check.tone;
          li.textContent = check.text;
          return li;
        }),
      );
    const passed = checks.filter((c) => c.tone === 'ok');
    list(
      'checks',
      checks.filter((c) => c.tone !== 'ok'),
    );
    list('passed', passed);
    set(root, 'passed-count', `${passed.length} check${passed.length === 1 ? '' : 's'} passed`);

    /* One decision behind the chip and the button (`payRefusal`). It says what
       was checked, the form, and never who sent it (ADR-0053). */
    const chip = el(root, 'verdict');
    if (chip !== null) {
      chip.className = `pva-st ${refusal === null ? 'pva-st-ok' : 'pva-st-err'}`;
      chip.textContent = refusal === null ? 'well formed' : 'not payable';
    }
    main.toggleAttribute('data-expired', expiresIn(payvol.expiry, now) === 'expired');

    if (refusal !== null) {
      publishRequest({ kind: 'refused', reason: refusal });
      return;
    }
    if (amount === '') {
      publishRequest({ kind: 'needs-amount' });
      return;
    }
    const intent: PaymentIntent = {
      recipient: payvol.recipient,
      instrument: payvol.instrument,
      amount,
      ...(payvol.reference === undefined ? {} : { reference: payvol.reference }),
      ...(payvol.expiry === undefined ? {} : { expiry: payvol.expiry }),
      digest: verdict.canonical?.digest ?? '',
    };
    publishRequest({ kind: 'payable', intent, asking: askingLine(payvol.label) });
  }

  /** Open a request, whichever way it arrived. */
  const open = (text: string): void => {
    input.value = text;
    if (amountIn !== null) amountIn.value = '';
    void render();
  };

  /*
   * THE REQUEST IN THE ADDRESS. A link that ends in `#canton:…` opens here with
   * the request already read. The part after `#` stays in the browser: the server
   * that hands out this page is never sent it.
   */
  const fromAddress = (): boolean => {
    const held = requestInHash(location.hash);
    if (held !== '') open(held);
    /* A link that broke on its way says so, rather than opening an empty page.
       `#main` is the skip link, not a request. */ else if (
      location.hash.length > 1 &&
      document.getElementById(location.hash.slice(1)) === null
    )
      show(
        'unread',
        'The link that opened this page holds no request. Ask for it again, or paste it here.',
      );
    return held !== '';
  };
  window.addEventListener('hashchange', fromAddress);
  input.addEventListener('input', () => void render());
  amountIn?.addEventListener('input', () => void render());
  el(root, 'another')?.addEventListener('click', () => {
    if (location.hash !== '') history.replaceState(null, '', location.pathname + location.search);
    open('');
    input.focus();
  });

  /* ---- a picture of the code: chosen, dropped or pasted ---- */
  const picture = async (file: Blob): Promise<void> => {
    show('unread', 'Reading the picture…');
    const said = await readPicture(file);
    if (said !== null) open(said);
    else
      show(
        'unread',
        'No code could be read in that picture. Try one where the whole code is sharp.',
      );
  };
  const file = el<HTMLInputElement>(root, 'file');
  file?.addEventListener('change', () => {
    const chosen = file.files?.[0];
    file.value = '';
    if (chosen) void picture(chosen);
  });
  const dropped = (list: DataTransfer | null): File | undefined =>
    [...(list?.files ?? [])].find((f) => f.type.startsWith('image/'));
  document.addEventListener('dragover', (event) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    main.toggleAttribute('data-over', true);
  });
  document.addEventListener('dragleave', (event) => {
    if (event.relatedTarget === null) main.removeAttribute('data-over');
  });
  document.addEventListener('drop', (event) => {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    main.removeAttribute('data-over');
    const image = dropped(event.dataTransfer);
    if (image) void picture(image);
  });
  document.addEventListener('paste', (event) => {
    const image = dropped(event.clipboardData);
    if (image === undefined) return;
    event.preventDefault();
    void picture(image);
  });

  /* ---- the camera ---- */
  const scan = el<HTMLButtonElement>(root, 'scan');
  const camera = el<HTMLDialogElement>(root, 'camera');
  const video = camera?.querySelector('video') ?? null;
  if (scan !== null && camera !== null && video !== null && hasCamera()) {
    scan.hidden = false;
    let stop: (() => void) | null = null;
    scan.addEventListener('click', () => {
      camera.showModal();
      set(root, 'camera-said', 'Hold the code in front of the camera.');
      watchCamera(video, (text) => {
        camera.close();
        open(text);
      }).then(
        (end) => {
          stop = end;
          if (!camera.open) end();
        },
        () =>
          set(
            root,
            'camera-said',
            'The camera could not be used. You can choose a picture instead.',
          ),
      );
    });
    el(root, 'camera-close')?.addEventListener('click', () => camera.close());
    camera.addEventListener('close', () => {
      stop?.();
      stop = null;
    });
  }

  if (!fromAddress() && main.dataset['state'] !== 'unread') await render();
}
