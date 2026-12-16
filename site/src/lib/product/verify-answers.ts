/**
 * The seven answers, computed rather than drawn.
 *
 * The mock's hero panel shows seven rows with seven outcomes. Every one of them
 * is a string in the HTML, which is fine for a mock and would be a lie on the
 * site: the whole argument of this module is that a payer should see what was
 * actually established, and a page that types its own verdicts is doing exactly
 * what it accuses a green tick of doing.
 *
 * So the rows come from `draft02Verdicts()` in `lib/app/draft02-verdicts.ts`,
 * the same function the console runs, over the payload that actually settled on
 * devnet. The labels below are display names. The STATES are the library's.
 *
 * THE DIGEST IS CROSS-CHECKED against the committed capture, and the build
 * throws if they disagree. Both values come from the same file, so a mismatch
 * means the library and the recorded settlement have diverged, and neither
 * should be rendered until somebody knows which is wrong. `/app/verify` already
 * does this; there is no reason the product page should be more trusting than
 * the console.
 */
import {
  draft02Verdicts,
  NOT_CHECKABLE_TODAY,
  VERDICT_IDS,
  type VerdictState,
} from '../app/draft02-verdicts';
import capture from '../../../../packages/payvol-conformance/fixtures/metadata-digest-devnet.json';

/** One row of the panel. */
export interface Answer {
  id: string;
  /** The display name. A label, not a claim. */
  label: string;
  /** What the library actually concluded. */
  state: VerdictState;
  /** The word shown for that state, so `pass` never renders as bare "pass". */
  outcome: string;
  /** One line of evidence, from the library. */
  detail: string;
}

/**
 * Display names and the word each row shows when it passes.
 *
 * The affirmative word is per-row because "valid", "match", "bound" and "allow"
 * are not interchangeable: a destination is bound, a digest matches, a policy
 * allows. A failure never reaches these; it renders as the failure.
 */
const ROWS: Record<string, { label: string; passed: string }> = {
  canonicalisation: { label: 'Canonical form', passed: 'valid' },
  digest: { label: 'Identifier', passed: 'match' },
  envelope: { label: 'Signature envelope', passed: 'valid' },
  'signing-key': { label: 'Signing key', passed: 'checked' },
  'payee-identity': { label: 'Payee identity', passed: 'confirmed' },
  destination: { label: 'Destination account', passed: 'bound' },
  policy: { label: 'Wallet policy', passed: 'allow' },
};

const computed = draft02Verdicts({
  artifact: { payload: capture.request as never },
  /* Fixed, and taken from the capture. An expiry check driven by the build
     clock would make this panel a function of when the site was built. */
  now: new Date(capture.provenance.capturedUtc),
});

const digest = computed.find((v) => v.id === 'digest')?.value;
if (digest !== capture.digest) {
  throw new Error(
    `verify-answers: the library computed digest ${String(digest)} and the committed capture ` +
      `carries ${capture.digest}. One of them is wrong, so neither is rendered.`,
  );
}

export const ANSWERS: readonly Answer[] = computed.map((v) => {
  const row = ROWS[v.id];
  if (!row) {
    throw new Error(
      `verify-answers: the library returned verdict "${v.id}" and this file has no label ` +
        `for it. Known: ${Object.keys(ROWS).join(', ')}.`,
    );
  }
  const outcome = v.state === 'pass' ? row.passed : v.state === 'fail' ? 'failed' : 'not checked';
  return { id: v.id, label: row.label, state: v.state, outcome, detail: v.detail };
});

/** Answered means the library reached a conclusion, either way. */
export const ANSWERED = ANSWERS.filter((a) => a.state !== 'not-checked').length;
export const UNANSWERED = ANSWERS.length - ANSWERED;

/* A panel that silently lost a row would still look complete, which is the one
   failure mode a seven-answer argument cannot survive. */
if (ANSWERS.length !== VERDICT_IDS.length) {
  throw new Error(
    `verify-answers: expected ${VERDICT_IDS.length} answers, computed ${ANSWERS.length}.`,
  );
}
if (UNANSWERED !== NOT_CHECKABLE_TODAY.length) {
  throw new Error(
    `verify-answers: ${UNANSWERED} rows are unanswered but only ` +
      `${NOT_CHECKABLE_TODAY.length} are permitted to be (${NOT_CHECKABLE_TODAY.join(', ')}).`,
  );
}
