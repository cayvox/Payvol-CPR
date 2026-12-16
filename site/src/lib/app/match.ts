/**
 * What came in, and what the matcher makes of it.
 *
 * WHAT THIS SCREEN MAY AND MAY NOT KNOW, which is the whole design of it.
 *
 * It may know what ARRIVED, because that is read from the payee's own party
 * view: in fixture mode the committed devnet capture, in direct mode the
 * reader's own participant (ADR-0050). One settlement has been captured, so
 * there is exactly one payment here, and its reference, amount and update id
 * are read out of the capture rather than typed.
 *
 * It may NOT know what is OUTSTANDING. A Payvol request is stateless until it
 * is paid: it is created in a browser, handed over as a code, and nothing
 * records it anywhere until a transfer referencing it settles. So "awaiting
 * payment" is not a number this application can compute, and ADR-0052 deleted
 * four screens for assuming otherwise. The card says that rather than showing a
 * zero, because a zero would read as "nothing is outstanding" when the truth is
 * "this cannot be known from here".
 *
 * It may not know about a transfer the payee is not a party to either, which is
 * Canton's privacy model working rather than a limitation to apologise for.
 *
 * THE SCENARIOS ARE NOT PAYMENTS. The second panel runs the real `reconcile()`
 * over the committed conformance cases so a reader can see what the matcher
 * does with a partial, an overpayment or a late arrival. They are labelled as
 * scenarios and they are kept out of the totals, per BUILD-PROMPT section 6:
 * illustrative and fixture values are never mixed in one component.
 */
import { reconcile } from '@payvol/core/draft02';
import cases from '../../../../packages/payvol-conformance/fixtures/reconciliation-cases.json';
import { settlement } from './fixtures';
import { SCOPE } from './observation';

/** One payment that actually arrived. */
export interface ArrivedPayment {
  /** The correlation id it carried, or null when it carried none. */
  reference: string | null;
  updateId: string;
  amount: string;
  instrument: string;
  /** When the ledger recorded it. */
  at: string;
  /** Matched when it carried a reference the payee can correlate. */
  matched: boolean;
}

/**
 * Everything observed, which today is one settlement.
 *
 * Read through `settlement`, which reads every field through `need()`, so a
 * capture that stops carrying one of them fails the build rather than rendering
 * a blank cell.
 */
export const ARRIVED: readonly ArrivedPayment[] = [
  {
    reference: settlement.reference,
    updateId: settlement.updateId,
    amount: settlement.amount,
    instrument: settlement.instrumentId,
    at: settlement.recordTime,
    matched: settlement.reference !== '',
  },
];

export interface MatchSummary {
  matchedTotal: string;
  matchedCount: number;
  unmatchedCount: number;
  network: string;
}

/**
 * The totals, summed rather than typed.
 *
 * Amounts are summed as decimal strings through `Number` and formatted back at
 * two places. That is safe here because it sums what a single capture carried
 * and the screen shows it as a total rather than as a ledger balance; anything
 * that had to be exact would use a decimal library, and this file would be the
 * wrong place for it.
 */
export const SUMMARY: MatchSummary = {
  matchedTotal: ARRIVED.filter((p) => p.matched)
    .reduce((sum, p) => sum + Number(p.amount), 0)
    .toFixed(2),
  matchedCount: ARRIVED.filter((p) => p.matched).length,
  unmatchedCount: ARRIVED.filter((p) => !p.matched).length,
  network: SCOPE.network,
};

/** One committed scenario, with the verdict the real engine reached. */
export interface Scenario {
  name: string;
  why: string;
  /** The five axes, as the engine computed them. */
  amount: string;
  timing: string;
  instrument: string;
  receiver: string;
  policy: string;
  closureReadiness: string;
}

/**
 * The awkward cases, run through the real matcher.
 *
 * Every value comes back from `reconcile()`. If the engine changes its mind
 * about a case, this table changes with it, which is the only way anything can
 * claim to show what an engine does.
 *
 * ITS CONSUMER IS A DOCUMENT NOW, NOT A SCREEN. These rendered on the Spec page
 * until ADR-0097 deleted it, and they are generated into
 * `docs/RECONCILIATION-SCENARIOS.md` by `lib/docs/generate.ts`. The export stays
 * here rather than moving, because it is the app's own matcher view; only the
 * thing that displays it changed.
 */
export const SCENARIOS: readonly Scenario[] = (
  cases.cases as { name: string; why: string; observations: unknown[]; policy: unknown }[]
).map((c) => {
  const record = reconcile(
    cases.request as never,
    cases.digest as string,
    c.observations as never,
    c.policy as never,
  );
  const status = record.status as unknown as Record<string, string>;
  return {
    name: c.name,
    why: c.why,
    amount: String(status.amount),
    timing: String(status.timing),
    instrument: String(status.instrument),
    receiver: String(status.receiver),
    policy: String(status.policy),
    closureReadiness: String(record.closureReadiness),
  };
});

/* A screen that rendered an empty matcher would read as "nothing goes wrong",
   which is the opposite of what these cases exist to show. */
if (SCENARIOS.length === 0) {
  throw new Error('app/match: the committed reconciliation cases resolved to nothing.');
}
