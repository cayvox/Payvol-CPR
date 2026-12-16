/**
 * Real reconciliation records, produced by running the library over its own
 * committed fixtures.
 *
 * The Reconcile page's whole argument is that a payment does not have one
 * status. It has five, they are independent, and collapsing them into a single
 * verdict is the thing that loses the reason. So the panel that argues it may
 * not be a drawing of statuses; it has to be statuses, produced by handing a
 * committed fixture scenario to `reconcile()` from `@payvol/core/draft02` and
 * printing what came back.
 *
 * Same three properties `verdicts.ts` gets for Verify:
 *
 *   - the axis values are the library's own, not a vocabulary someone typed
 *   - each row names the fixture scenario it came from, so it can be checked
 *   - if the library changed an axis, this page would change with it, or the
 *     assertions below would fail the build
 *
 * WHAT IS INVENTED AND WHAT IS NOT. The fixture's own provenance says it plainly:
 * these seventeen scenarios are AUTHORED INPUTS, not devnet captures. They
 * exercise the model. The devnet capture lives in `metadata-digest-devnet.json`
 * and is cited separately. Keeping that line visible matters more here than
 * anywhere else on the site, because a table of exception classes looks exactly
 * like a table of things that happened.
 */
import { reconcile } from '@payvol/core/draft02';
import type {
  PayvolPayload,
  ReconciliationPolicy,
  ReconciliationRecord,
  SettlementObservation,
} from '@payvol/core/draft02';
import fixture from '../../../../packages/payvol-conformance/fixtures/reconciliation-cases.json';

interface RawCase {
  name: string;
  why: string;
  request?: PayvolPayload;
  observations: SettlementObservation[];
  policy: ReconciliationPolicy;
}

interface RawFixture {
  provenance: { note: string; profile: string; authored: string };
  request: PayvolPayload;
  digest: string;
  cases: RawCase[];
}

const RAW = fixture as unknown as RawFixture;

/** One row of the exception table: a scenario and what the library said about it. */
export interface Outcome {
  /** The fixture scenario's own name, e.g. `partial-violation`. */
  name: string;
  /** What the scenario is, in the fixture's own words. */
  why: string;
  record: ReconciliationRecord;
}

/**
 * Run every fixture scenario through the library and keep what it returned.
 *
 * No `now` is passed. The library computes timing from the effective settlement
 * time carried in each observation and the request's own due date, never from
 * the wall clock, so a build in six months returns exactly these records. That
 * is the same property the fixtures assert; relying on it here rather than
 * pinning a date keeps the page honest about which rule is doing the work.
 */
export const OUTCOMES: readonly Outcome[] = RAW.cases.map((scenario) => ({
  name: scenario.name,
  why: scenario.why,
  record: reconcile(
    scenario.request ?? RAW.request,
    RAW.digest,
    scenario.observations,
    scenario.policy,
  ),
}));

/** The five axes, in the order the page shows them. Named by the library's type. */
export const AXES = ['amount', 'timing', 'instrument', 'receiver', 'policy'] as const;

export type Axis = (typeof AXES)[number];

/**
 * Every distinct value the library produced on each axis, sorted.
 *
 * Built key by key rather than through `Object.fromEntries`, which widens the
 * key type to `string` and would need a cast to get back to `Axis`. A cast here
 * would be the one place this module stopped being checked.
 */
export const AXIS_VALUES: Record<Axis, readonly string[]> = {
  amount: distinct('amount'),
  timing: distinct('timing'),
  instrument: distinct('instrument'),
  receiver: distinct('receiver'),
  policy: distinct('policy'),
};

function distinct(axis: Axis): readonly string[] {
  return [...new Set(OUTCOMES.map((o) => o.record.status[axis] as string))].sort();
}

/** Every distinct closure readiness the library produced, sorted. */
export const READINESS: readonly string[] = [
  ...new Set(OUTCOMES.map((o) => o.record.closureReadiness)),
].sort();

/** Every distinct flag the library raised across the scenarios, sorted. */
export const FLAGS: readonly string[] = [
  ...new Set(OUTCOMES.flatMap((o) => o.record.flags)),
].sort();

/** How many scenarios the fixture covers. Derived, never typed. */
export const SCENARIO_COUNT = OUTCOMES.length;

/**
 * The fixture's own statement that its inputs are authored rather than captured.
 * Rendered on the page so the distinction travels with the table.
 */
export const PROVENANCE_NOTE = RAW.provenance.note;

/*
 * A verification that cannot fail is worse than none. Each of these would pass
 * silently if the import resolved to an empty file or the library started
 * returning a single collapsed status, which are exactly the two failures that
 * would make this page a drawing again.
 */
if (SCENARIO_COUNT === 0) {
  throw new Error(
    'reconciliation: no fixture scenarios resolved, so the page would render an empty table ' +
      'that reads as "no exceptions" rather than as a broken import.',
  );
}

for (const axis of AXES) {
  if (AXIS_VALUES[axis].length === 0) {
    throw new Error(`reconciliation: axis "${axis}" produced no values across the fixtures.`);
  }
}

/*
 * The page's central claim, asserted rather than trusted: the axes are
 * independent. If every scenario agreed on every axis, five columns would be
 * one column wearing a costume, and the page would be arguing something the
 * data does not show.
 */
const VARYING = AXES.filter((axis) => AXIS_VALUES[axis].length > 1);
if (VARYING.length < AXES.length) {
  const flat = AXES.filter((a) => !VARYING.includes(a));
  throw new Error(
    `reconciliation: axes ${flat.join(', ')} take only one value across all ${SCENARIO_COUNT} ` +
      'scenarios, so the page cannot claim they are independent.',
  );
}

if (READINESS.length < 3) {
  throw new Error(
    `reconciliation: closureReadiness took ${READINESS.length} distinct values; the page ` +
      'describes three, so one of them is unreachable and should not be described.',
  );
}
