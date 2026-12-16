/**
 * The wallet's decision, which is NOT one of the seven verdicts.
 *
 * THE DISTINCTION THIS FILE EXISTS TO KEEP. A verdict is a fact about the
 * artifact: the bytes canonicalise, the identifier matches, the destination is
 * bound. A decision is what a wallet does about those facts, and it depends on
 * policy the wallet holds rather than on anything in the request.
 *
 * The console's demonstration loop turns on that difference. Change the review
 * threshold in Settings and NO verdict moves, because none of them was ever a
 * function of the threshold; the decision moves. If a threshold could change a
 * verdict, the request would be carrying the wallet's policy, which is exactly
 * the coupling the profile refuses.
 *
 * `console-contract.test.ts` asserts both halves: the verdicts are identical
 * across thresholds, and the decision is not.
 */
import type { Draft02Verdict } from './draft02-verdicts';

export type Decision = 'allow' | 'review' | 'reject';

export interface DecisionInput {
  verdicts: readonly Draft02Verdict[];
  /** The amount the request asks for, as a decimal string. */
  amount: string;
  /**
   * The wallet's review threshold, as a decimal string. At or above it, a
   * payment a wallet would otherwise allow is held for a person to look at.
   */
  reviewThreshold: string;
}

export interface DecisionResult {
  decision: Decision;
  /** Why, in one line, naming the rule rather than the feeling. */
  reason: string;
  /** Verdict ids that could not be answered, reported rather than absorbed. */
  unanswered: string[];
}

/** Decimal compare without float error: pad both sides and compare as integers. */
function atOrAbove(value: string, threshold: string): boolean {
  const split = (s: string): [string, string] => {
    const [whole = '0', frac = ''] = s.split('.');
    return [whole, frac];
  };
  const [aw, af] = split(value);
  const [bw, bf] = split(threshold);
  const width = Math.max(af.length, bf.length);
  const a = BigInt(aw + af.padEnd(width, '0'));
  const b = BigInt(bw + bf.padEnd(width, '0'));
  return a >= b;
}

/**
 * Decide, from verdicts the wallet did not choose and policy it did.
 *
 * A failed verdict is a rejection: the artifact is not acceptable and no
 * threshold makes it so. Otherwise the threshold decides, and an unanswered
 * verdict is REPORTED alongside the decision rather than silently treated as a
 * pass, because "we could not check this" is not "this is fine".
 */
export function decide(input: DecisionInput): DecisionResult {
  const failed = input.verdicts.filter((v) => v.state === 'fail').map((v) => v.id);
  const unanswered = input.verdicts.filter((v) => v.state === 'not-checked').map((v) => v.id);

  if (failed.length > 0) {
    return {
      decision: 'reject',
      reason: `Rejected on ${failed.join(', ')}. No policy threshold makes a failed check pass.`,
      unanswered,
    };
  }

  if (atOrAbove(input.amount, input.reviewThreshold)) {
    return {
      decision: 'review',
      reason: `${input.amount} is at or above the review threshold of ${input.reviewThreshold}, so a person looks at it.`,
      unanswered,
    };
  }

  return {
    decision: 'allow',
    reason:
      unanswered.length > 0
        ? `Below the review threshold of ${input.reviewThreshold}. ${unanswered.join(', ')} could not be checked, and that gap is shown rather than absorbed.`
        : `Below the review threshold of ${input.reviewThreshold}.`,
    unanswered,
  };
}
