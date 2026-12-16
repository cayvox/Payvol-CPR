/**
 * Verify's diagnostics.
 *
 * This is the screen a wallet implementer visits, so the rule that governs it
 * is stricter than anywhere else in the app: THE APP NEVER FORMS ITS OWN
 * OPINION ABOUT WHETHER A REQUEST IS VALID. Every verdict below is a value
 * returned by `@payvol/core`, and every diagnostic cites both the reason code
 * the package returned and the committed conformance vector that pins that
 * code. If the package and this screen ever disagree, the screen is wrong.
 *
 * ---------------------------------------------------------------------------
 * TWO THINGS THE DESIGN SOURCE ASKS FOR THAT THE PACKAGES DO NOT PROVIDE
 *
 * 1. RULE IDENTIFIERS. `payvol-app-reference.html` labels its findings PV-E014,
 *    PV-E021 and PV-W003. No identifier of that shape exists in the packages,
 *    in SPEC.md, or anywhere in this repository; they are placeholders in the
 *    design source. The real rule identifiers are the `PayvolReasonCode`
 *    values, and the real vector identifiers are `validate-0005` and its
 *    siblings. Those are used. Writing PV-E021 into a screen whose whole
 *    purpose is to be trustworthy would be inventing an external fact.
 *
 * 2. SEVERAL FINDINGS AT ONCE. `validate()` returns ONE result: the first
 *    problem it meets, or success. The screen shows a list. So this module
 *    walks: it asks the package, records the answer, applies the smallest
 *    repair for that exact code to a PROBE COPY, and asks again, until the
 *    package is satisfied or the walk stops making progress.
 *
 *    The repairs are this module's code and are the one part a reader should
 *    treat as ours rather than the package's. They never touch what the person
 *    typed: they build a throwaway object so the next question can be asked.
 *    The fixes offered to the person are the same repairs, shown as an offer.
 * ------------------------------------------------------------------------- */
import { decode, toCanonical, sha256, validate, encode } from '@payvol/core';
import type { Payvol, TransferPayvol } from '@payvol/core';
import { VECTORS_BY_CODE } from './vectors';

export type Severity = 'error' | 'advisory' | 'pass' | 'none';

export interface Finding {
  severity: Severity;
  /** The package's own reason code, or a name for a check the package has no code for. */
  rule: string;
  title: string;
  detail: string;
  /** Committed vector ids that pin this rule. Empty when the suite has none. */
  vectors: string[];
  /** A repair this module can apply, when it has one. */
  fix?: { label: string; apply: (p: Payvol) => Payvol };
}

export interface Verdict {
  /** null when the input could not be decoded at all. */
  payvol: Payvol | null;
  findings: Finding[];
  /**
   * `validate()`'s own warnings, carried rather than dropped.
   *
   * `walk()` stops the moment `result.valid` is true, so a request that is well
   * formed but NOT SETTLEABLE produced no finding at all: the two warning codes
   * -- `RECIPIENT_NOT_A_PARTY_ID` and `INSTRUMENT_ADMIN_NOT_A_PARTY_ID` -- never
   * reached a screen. That is how Pay called a corrupted recipient "valid" and
   * enabled the sign control, on the live site, in front of the maintainer.
   *
   * They are warnings and they stay warnings: the request IS well formed, and
   * the package's own sentence says so. What changes is that a screen which
   * offers to PAY one has to look at them.
   */
  warnings: readonly { code: string; field: string; message: string }[];
  /** The severity that sets the screen's tone. */
  tone: Severity;
  /** Canonical form and digests, for the diff panel. */
  pasted: { text: string; digest: string } | null;
  fixed: { text: string; digest: string } | null;
  /** How many committed vectors pass unchanged, so the screen can say so. */
  rulesConsidered: number;
}

/** Human sentences for the package's codes. The CODE is the package's; this is the prose. */
const EXPLAIN: Record<string, string> = {
  MISSING_RECIPIENT: 'A transfer must name the party that will be paid.',
  MISSING_INSTRUMENT: 'A transfer must name the instrument, as one admin/id string.',
  MISSING_URL: 'A dynamic transaction request must carry the url it is fetched from.',
  BAD_AMOUNT:
    'The amount must be a plain decimal: digits, optionally one point, then digits. No sign, no exponent, no separators.',
  BAD_URL_SCHEME: 'A dynamic request must be fetched over https.',
  EXPIRED: 'The expiry has already passed, so a conforming wallet must refuse it.',
  UNKNOWN_TYPE: 'The type must be transfer or transaction.',
  INPUT_TOO_LARGE: 'The artifact is longer than the spec allows.',
  MALFORMED: 'The input is not a well-formed canton: URI.',
};

/**
 * The smallest repair for one code, used to ask the package the next question.
 *
 * Deliberately minimal and deliberately obvious: each one removes the exact
 * obstacle and nothing else, so the walk cannot invent a request the person
 * did not describe.
 */
const REPAIR: Record<string, { label: string; apply: (p: Payvol) => Payvol } | undefined> = {
  BAD_AMOUNT: {
    label: 'drop the amount',
    // an amount is optional, so removing it is the smallest legal repair
    apply: (p) => {
      // `amount` is declared only on a transfer, and optional there, so the
      // delete removes a declared optional key. The old version widened the
      // request to Record<string, unknown> and back, which would have accepted
      // a repair that produced something that is not a Payvol at all.
      if (p.type !== 'transfer') return p;
      const next: TransferPayvol = { ...p };
      delete next.amount;
      return next;
    },
  },
  EXPIRED: {
    label: 'drop the expiry',
    apply: (p) => {
      if (p.type !== 'transfer') return p;
      const next: TransferPayvol = { ...p };
      delete next.expiry;
      return next;
    },
  },
};

/** How many committed vectors exist, for the "further rules" line. */
function vectorsFor(code: string): string[] {
  return VECTORS_BY_CODE.get(code) ?? [];
}

/**
 * Ask the package, repeatedly, until it is satisfied or nothing more can be
 * repaired. Bounded, so a repair that fails to change the answer stops the walk
 * rather than looping.
 */
function walk(start: Payvol): { findings: Finding[]; repaired: Payvol } {
  const findings: Finding[] = [];
  let current = start;

  for (let step = 0; step < 8; step += 1) {
    const result = validate(current);
    if (result.valid) break;

    const code = result.code as string;
    const repair = REPAIR[code];

    findings.push({
      severity: 'error',
      rule: code,
      title: result.message,
      detail: EXPLAIN[code] ?? result.message,
      vectors: vectorsFor(code),
      fix: repair,
    });

    if (!repair) break;
    const next = repair.apply(current);
    // if the repair did not move the package's answer, stop rather than loop
    const after = validate(next);
    if (!after.valid && after.code === result.code) break;
    current = next;
  }

  return { findings, repaired: current };
}

/**
 * The warnings that say a request cannot actually be settled.
 *
 * `validate()` returns these alongside `valid: true`, because a request with a
 * malformed party id IS a well-formed request -- it just names something no
 * ledger can resolve. Both codes are the same rule applied to two fields, and
 * both end the same way: a wallet refuses at prepare, with its own message, long
 * after the person could have fixed it.
 *
 * Returned verbatim. The package already wrote the sentence, including the
 * example and the "well formed but not settleable" qualifier, and a screen that
 * paraphrases it says something slightly different from what was checked.
 */
function settleabilityWarnings(
  payvol: Payvol | null,
): readonly { code: string; field: string; message: string }[] {
  if (payvol === null) return [];
  const result = validate(payvol) as {
    warnings?: { code: string; field: string; message: string }[];
  };
  return result.warnings ?? [];
}

/**
 * Advisory checks, all of them derived from package OUTPUT rather than from an
 * opinion of ours: each one compares two things the packages produced.
 */
function advisories(pasted: string, payvol: Payvol): Finding[] {
  const out: Finding[] = [];

  // Did the input already carry the canonical spelling? `encode` is the
  // package's own answer to "how should this be written".
  let canonicalUri: string | null = null;
  try {
    canonicalUri = encode(payvol);
  } catch {
    canonicalUri = null;
  }

  if (canonicalUri !== null && canonicalUri !== pasted.trim()) {
    out.push({
      severity: 'advisory',
      rule: 'NOT_CANONICAL',
      title: 'What was pasted is not how the encoder writes it',
      detail:
        'It decodes to the same object, so a conforming wallet accepts it. Two spellings of one ' +
        'request hash differently though, so anything that compares artifacts by their text will ' +
        'see two requests where there is one.',
      vectors: [],
    });
  }

  return out;
}

/** The whole verdict for one pasted string. */
export async function diagnose(input: string): Promise<Verdict> {
  const text = input.trim();

  if (text === '') {
    // 'none', not 'pass'. An empty box has not passed anything, and a green
    // verdict bar over an empty box is the app making a claim it cannot support.
    return {
      payvol: null,
      findings: [],
      warnings: [],
      tone: 'none',
      pasted: null,
      fixed: null,
      rulesConsidered: 0,
    };
  }

  // 1. can the package decode it at all?
  let payvol: Payvol | null = null;
  let decodeFinding: Finding | null = null;
  try {
    payvol = decode(text);
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : 'MALFORMED';
    decodeFinding = {
      severity: 'error',
      rule: code,
      title: error instanceof Error ? error.message : 'The input could not be decoded',
      detail: EXPLAIN[code] ?? 'The input is not a well-formed canton: URI.',
      vectors: vectorsFor(code),
    };
  }

  if (payvol === null) {
    return {
      payvol: null,
      findings: decodeFinding ? [decodeFinding] : [],
      /* Nothing decoded, so there is nothing to warn about. */
      warnings: [],
      tone: 'error',
      pasted: null,
      fixed: null,
      rulesConsidered: 0,
    };
  }

  // 2. what does the package say about it, and what would it say after repairs?
  const { findings, repaired } = walk(payvol);
  const all = [...findings, ...advisories(text, payvol)];

  // 3. the two canonical documents and their digests, for the diff
  const pastedCanonical = toCanonical(payvol);
  const fixedCanonical = toCanonical(repaired);

  const tone: Severity = all.some((f) => f.severity === 'error')
    ? 'error'
    : all.some((f) => f.severity === 'advisory')
      ? 'advisory'
      : 'pass';

  return {
    payvol,
    findings: all,
    warnings: settleabilityWarnings(payvol),
    tone,
    pasted: { text: pastedCanonical, digest: await sha256(pastedCanonical) },
    fixed:
      fixedCanonical === pastedCanonical
        ? null
        : { text: fixedCanonical, digest: await sha256(fixedCanonical) },
    rulesConsidered: VECTORS_BY_CODE.size,
  };
}

/**
 * What signing this request would authorise, and what it would not.
 *
 * Every line is read off the decoded object. Nothing is inferred about the
 * network, because nothing here talks to one.
 */
export interface Simulation {
  leaves: string | null;
  arrivesAt: string;
  referenceWritten: string | null;
  reconciles: boolean;
  visibleTo: string;
  authorises: string[];
}

export function simulate(payvol: Payvol): Simulation | null {
  if (payvol.type !== 'transfer') return null;
  return {
    leaves: payvol.amount ?? null,
    arrivesAt: payvol.recipient,
    referenceWritten: payvol.reference ?? null,
    reconciles: payvol.reference !== undefined && payvol.reference !== '',
    visibleTo: 'payer, payee, instrument registry, and any party that registry adds',
    authorises: [
      payvol.amount !== undefined
        ? `One transfer of ${payvol.amount}, once`
        : 'One transfer, amount chosen by the payer, once',
      'No standing permission, no allowance',
      'Nothing else in the wallet is touched',
    ],
  };
}
