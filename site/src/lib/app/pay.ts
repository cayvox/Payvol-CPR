/**
 * The Pay screen's island: decode a request, describe it, publish it.
 *
 * WHAT IT NO LONGER DOES, and this is the whole of the change. It used to own
 * the connection, the wallet picker and the sign control. Those are now
 * PartyLayer's, in the React island `AppConnect`, which holds the only provider
 * on the page and portals the sign control into this screen (ADR-0056).
 *
 * So this file has one job and no opinion about wallets: it reads what was
 * pasted, computes what a transfer would do, fills the detail rows, and
 * publishes the intent through `intent-store`. The traffic is one way. It never
 * reads the connection, and the control never writes the request, which is the
 * property that keeps two runtimes on one page from disagreeing.
 *
 * IT COMPUTES, IT DOES NOT ASSERT. Every line still comes off the decoded
 * request through `diagnose()` and `simulate()`, the same two functions Verify
 * uses, so Pay cannot form an opinion Verify would not.
 */
import type { TransferPayvol } from '@payvol/core';
import { diagnose, simulate, type Verdict } from './diagnose';
import { publishRequest } from './intent-store';
import { fractionalDigits, knownInstrument, scaleProblem, shortParty } from './instruments';
import type { KnownInstrument } from './instruments';
import { currentReading, readingLine, registryHost, watchRegistry } from './registry';
import type { RegistryReading } from './registry';
import type { PaymentIntent } from './wallet';

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, key: string): T | null =>
  root.querySelector<T>(`[data-pay="${key}"]`);

const set = (root: ParentNode, key: string, text: string): void => {
  const node = el(root, key);
  if (node) node.textContent = text;
};

/**
 * Write a value that CSS may visually truncate, and keep the whole of it
 * reachable.
 *
 * `.pva-bigamt > .pva-note` ellipsises the instrument beside the amount, because
 * a 68-character party id next to a 42px number cannot both fit and stay
 * readable. Truncating text without carrying the full value somewhere is how a
 * screen ends up showing half a party id as if that were the party id.
 */
const setTitled = (root: ParentNode, key: string, text: string): void => {
  const node = el(root, key);
  if (node === null) return;
  node.textContent = text;
  node.setAttribute('title', text);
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
 * "in 2 days" alone hides which day: a request expiring at 06:45 UTC on the
 * 22nd reads "in 2 days" for most of the 19th. The absolute time comes first,
 * in UTC, and says it is UTC.
 */
export function deadlineLine(expiry: string | undefined, now: Date): string {
  const relative = expiresIn(expiry, now);
  if (expiry === undefined || expiry === '') return relative;
  const at = new Date(expiry);
  if (Number.isNaN(at.getTime())) return relative;
  const iso = at.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC · ${relative}`;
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
      text: `“${payvol.label}” is a name the requester typed. Nothing verifies it; the party id under Pay to is who receives the payment.`,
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
      text: 'Not an instrument this app knows, so its registrar and decimal places are not checked here. Compare the identifier below with what the payee gave you.',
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
  return label === undefined || label === ''
    ? 'from a requester who gave no name'
    : `from “${label}”`;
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
 *  5. it states no amount. The profile allows that, and leaves the amount to the
 *     payer (SPEC.md section 6), but this screen has no field to enter one. It
 *     used to publish the request as payable with `amount: ''`, which put an
 *     empty amount in front of a wallet. The rows said "any amount" and "the
 *     amount you enter", about a field that does not exist.
 */
export function payRefusal(
  payvol: TransferPayvol,
  verdict: Pick<Verdict, 'tone' | 'warnings'>,
  scale: string | null = null,
): string | null {
  if (verdict.tone === 'error') return 'This request does not pass its checks against v0.1.';
  const notSettleable = verdict.warnings[0];
  if (notSettleable !== undefined) return notSettleable.message;
  if (scale !== null) return `This amount cannot be paid in this instrument: ${scale}`;
  if (payvol.expiry === undefined || payvol.expiry === '') {
    return 'This request carries no expiry, so it cannot be paid. A request with no deadline stays payable forever, and a conforming wallet refuses one rather than inventing a deadline you never set.';
  }
  if (payvol.amount === undefined || payvol.amount === '') {
    return 'This request states no amount and leaves it to the payer, and this screen has no field to enter one, so it cannot be paid here. Ask the requester for a request that states the amount.';
  }
  return null;
}

export async function initPay(): Promise<void> {
  const found = document.querySelector<HTMLElement>('[data-pay-root]');
  if (!found) return;
  const root: ParentNode = found;

  const input = el<HTMLInputElement>(root, 'input');
  const detail = el(root, 'found');
  const marks = JSON.parse(found.dataset['payMarks'] ?? '{}') as Record<string, string>;

  /*
   * ONE REGISTRY WATCH PER INSTRUMENT, STARTED BY THE FIRST REQUEST THAT NAMES IT.
   *
   * Pay reads CBTC's registry only once a CBTC request is on screen, and every
   * answer re-renders, so the decimal check and the chip move together.
   * Nothing is read for a page with nothing pasted.
   */
  const watched = new Set<string>();
  const ensureWatched = (known: KnownInstrument): void => {
    const host = registryHost(known);
    if (host === null || watched.has(known.key)) return;
    watched.add(known.key);
    watchRegistry(known, () => void render());
    const read = el(root, 'registry-read');
    if (read !== null) {
      read.hidden = false;
      read.textContent =
        `To check ${known.symbol}'s decimal places, your browser reads its public registry ` +
        `metadata from ${host}. No part of this request is sent.`;
    }
  };

  async function render(): Promise<void> {
    const text = input?.value.trim() ?? '';
    if (text === '') {
      if (detail) detail.hidden = true;
      /* Empty box: nothing to judge, and explicitly not a verdict. */
      publishRequest({ kind: 'empty' });
      return;
    }

    const verdict = await diagnose(text);
    const payvol = verdict.payvol;

    if (payvol === null || payvol.type !== 'transfer') {
      if (detail) detail.hidden = true;
      publishRequest({
        kind: 'refused',
        reason: 'This is not a request that can be paid: it did not decode as a transfer.',
      });
      return;
    }

    if (detail) detail.hidden = false;

    const now = new Date();
    const known = knownInstrument(payvol.instrument);
    if (known !== null) ensureWatched(known);
    const reading = known === null ? null : currentReading(known);
    const scale =
      known === null || reading === null || payvol.amount === undefined
        ? null
        : scaleProblem(payvol.amount, reading.decimals, known.symbol);

    set(root, 'who', askingLine(payvol.label));
    const whoTag = el(root, 'who-tag');
    if (whoTag !== null) whoTag.hidden = payvol.label === undefined || payvol.label === '';
    set(root, 'amount', payvol.amount ?? 'not stated');

    /* A known instrument shows its mark and symbol beside the amount; an
       unknown one keeps the raw id, truncated by CSS (`.pva-bigamt > .pva-note`)
       with the whole of it in `title`, which is what a hover and a screen
       reader get. */
    const asset = el(root, 'asset');
    const assetMark = el<HTMLImageElement>(root, 'asset-mark');
    if (asset !== null) asset.hidden = known === null;
    if (known !== null) {
      set(root, 'asset-sym', known.symbol);
      if (assetMark !== null && marks[known.key] !== undefined)
        assetMark.src = marks[known.key] as string;
      set(root, 'instrument-short', '');
      el(root, 'instrument-short')?.removeAttribute('title');
    } else {
      setTitled(root, 'instrument-short', payvol.instrument);
    }

    set(root, 'to', payvol.recipient);
    set(
      root,
      'asset-line',
      known === null
        ? 'Not an instrument this app knows. Its full identifier is below.'
        : `${known.symbol} ${known.subtitle === known.symbol ? '' : `${known.subtitle} `}· ${known.source.network}`,
    );
    const registrarRow = el(root, 'registrar-row');
    if (registrarRow !== null) registrarRow.hidden = known === null;
    if (known !== null) setTitled(root, 'registrar', shortParty(known.source.admin));
    set(
      root,
      'exact',
      payvol.amount === undefined || payvol.amount === ''
        ? 'not stated'
        : `${payvol.amount}${known === null ? '' : ` ${known.symbol}`}`,
    );
    set(root, 'instrument', payvol.instrument);
    set(
      root,
      'decimals-source',
      known === null || reading === null
        ? 'not checked: the app does not read this instrument’s registry'
        : `${reading.decimals}, ${readingLine(known, reading)}`,
    );
    /* Open by default when there is no name to show instead: then the raw
       identifier IS the review, not a detail of it. */
    const ids = el<HTMLDetailsElement>(root, 'ids');
    if (ids !== null) ids.open = known === null;
    set(root, 'reference', payvol.reference ?? 'none');
    set(root, 'expiry', deadlineLine(payvol.expiry, now));

    const checks = el(root, 'checks');
    if (checks !== null) {
      checks.replaceChildren(
        ...reviewChecks(payvol, verdict, known, reading, now).map((check) => {
          const li = document.createElement('li');
          li.dataset['tone'] = check.tone;
          li.textContent = check.text;
          return li;
        }),
      );
    }

    const sim = simulate(payvol);
    set(
      root,
      'closes',
      sim?.reconciles === true
        ? 'yes, by the reference it carries'
        : 'no reference, so the payee matches it another way',
    );

    /* The chip claims what the packages establish and no more. ADR-0053: it
       used to say "signature verified", and nothing verifies a signature. */
    const errored = verdict.tone === 'error';
    /* The chip cannot say "valid" over a control that is refusing. A screen whose
       verdict and whose button disagree is worse than either alone. So both read
       the same decision, `payRefusal`, for every reason, not two of them. */
    const refusal = payRefusal(payvol, verdict, scale);
    const unpayable = refusal !== null;
    /* What leaves is what the control would send, and a refused request sends
       nothing. Showing the claimed figure here beside "Cannot be paid" was the
       contradiction Verify already avoids ("WHAT WOULD LEAVE THE PAYER: nothing"). */
    set(
      root,
      'leaves',
      unpayable
        ? 'nothing, it cannot be paid here'
        : sim?.leaves === null || sim === null
          ? 'not stated'
          : `${sim.leaves}${known === null ? '' : ` ${known.symbol}`}`,
    );
    const chip = el(root, 'verdict');
    if (chip) {
      /* `pva-st-err`, not `pva-st-bad`, which is defined nowhere: the failure
         chip has been rendering with only the base `.pva-st` and no red at all,
         so a refusal did not look like one. Found in the ADR-0063 sweep by
         comparing every `pva-st-*` used in source against those defined in
         `app.css`; that comparison is now a test. */
      chip.className = unpayable ? 'pva-st pva-st-err' : 'pva-st pva-st-ok';
      chip.textContent = unpayable ? 'not payable' : 'well formed';
    }
    set(
      root,
      'checked',
      errored
        ? `Its form fails ${verdict.findings.filter((f) => f.severity === 'error').length} check(s) against profile v0.1`
        : verdict.warnings.length > 0
          ? 'Well formed, and not settleable as written'
          : unpayable
            ? 'Form checked against profile v0.1; it cannot be paid here'
            : 'Form checked against profile v0.1. Who sent it is not checked',
    );

    /*
     * Both reasons below are decided in `payRefusal`; the reasoning stays here,
     * beside the screen it governs.
     *
     * A REQUEST WITH NO DEADLINE IS REFUSED HERE, NOT AT SIGNING TIME.
     *
     * Console refuses a transfer whose intent has no `executeBefore` rather
     * than inventing a deadline the payer would then be shown. On a real run
     * that surfaced only after the payer had committed. ADR-0055 made expiry
     * required; this is the screen half, and the control says so before it can
     * be pressed.
     */
    /*
     * NOT SETTLEABLE IS REFUSED HERE, BEFORE ANY WALLET IS INVOLVED.
     *
     * `validate()` returns `RECIPIENT_NOT_A_PARTY_ID` and
     * `INSTRUMENT_ADMIN_NOT_A_PARTY_ID` as WARNINGS beside `valid: true`, because
     * such a request is well formed -- it just names something no ledger can
     * resolve. Pay gated only on errors and on a missing expiry, so it read the
     * warning-free `valid` and enabled the sign control.
     *
     * The maintainer hit it on payvol.xyz. A recipient Request had corrupted
     * (`paste the party ywalley-anil::1220c054…ou are asking to pay you`) was
     * shown as valid here, and the refusal arrived from his wallet at prepare --
     * the furthest point from the mistake, in the wallet's words rather than in
     * words that say what to do.
     *
     * Every wallet refuses this afterwards and with a worse message, so the
     * screen refuses it first. The reason is the warning's OWN sentence: the
     * package already wrote the rule, the example and the qualifier, and a
     * paraphrase would say something slightly different from what was checked.
     */
    const intent: PaymentIntent = {
      recipient: payvol.recipient,
      instrument: payvol.instrument,
      amount: payvol.amount ?? '',
      ...(payvol.reference === undefined ? {} : { reference: payvol.reference }),
      ...(payvol.expiry === undefined ? {} : { expiry: payvol.expiry }),
      digest: verdict.fixed?.digest ?? verdict.pasted?.digest ?? '',
    };

    publishRequest(
      refusal !== null
        ? { kind: 'refused', reason: refusal }
        : { kind: 'payable', intent, asking: askingLine(payvol.label) },
    );
  }

  input?.addEventListener('input', () => void render());
  await render();
}
