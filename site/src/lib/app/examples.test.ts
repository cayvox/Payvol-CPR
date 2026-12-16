/**
 * Every example the app shows is run through the packages, here, in CI.
 *
 * This is the check behind the rule in site/README: "Every example the app
 * shows of its own behaviour is produced by running the packages". It exists
 * because the Verify design source displayed three failing rules for a request
 * the packages accept. A verification tool whose example does not produce the
 * findings it displays is worse than no example.
 *
 * The test asserts three things, and the third is the one that would have
 * caught the original fiction:
 *
 *  1. the example decodes at all;
 *  2. the reason codes the diagnostic walk produces are EXACTLY the ones the
 *     example claims, in order, with no extras and none missing;
 *  3. every cited reason code is a real `PayvolReasonCode` with at least one
 *     committed conformance vector behind it, so a citation is a lookup rather
 *     than a claim.
 */
import { describe, expect, it } from 'vitest';
import { decode, encode, validate, PayvolReasonCode } from '@payvol/core';
import type { Payvol, TransferPayvol } from '@payvol/core';
import { EXAMPLES } from './examples';
import { VECTORS_BY_CODE, VECTOR_COUNT } from './vectors';

/**
 * The same walk `diagnose.ts` runs: ask the package, record the answer, apply
 * the smallest repair for that code to a probe, ask again.
 *
 * Duplicated here on purpose. If the test imported the walk it would prove the
 * walk agrees with itself; written out, it proves the EXAMPLES agree with the
 * packages, which is what the rule is about.
 */
const REPAIR: Record<string, ((p: Payvol) => Payvol) | undefined> = {
  BAD_AMOUNT: (p) => {
    if (p.type !== 'transfer') return p;
    const next: TransferPayvol = { ...p };
    delete next.amount;
    return next;
  },
  EXPIRED: (p) => {
    if (p.type !== 'transfer') return p;
    const next: TransferPayvol = { ...p };
    delete next.expiry;
    return next;
  },
};

function walkCodes(start: Payvol): string[] {
  const codes: string[] = [];
  let current = start;
  for (let step = 0; step < 8; step += 1) {
    const result = validate(current);
    if (result.valid) break;
    codes.push(result.code as string);
    const repair = REPAIR[result.code as string];
    if (!repair) break;
    const next = repair(current);
    const after = validate(next);
    if (!after.valid && after.code === result.code) break;
    current = next;
  }
  return codes;
}

describe('every example the app shows', () => {
  // A verification that cannot fail is worse than none: assert the input set
  // before asserting anything about its contents.
  it('has examples to check', () => {
    expect(EXAMPLES.length).toBeGreaterThan(0);
    expect(VECTOR_COUNT).toBeGreaterThan(0);
  });

  for (const example of EXAMPLES) {
    describe(`${example.screen}: ${example.id}`, () => {
      it('decodes', () => {
        expect(() => decode(example.uri)).not.toThrow();
      });

      it('produces exactly the reason codes it claims', () => {
        const codes = walkCodes(decode(example.uri));
        // toEqual, not a subset check: an example that claims two failures and
        // produces three is as wrong as one that claims two and produces none.
        expect(codes).toEqual(example.expectCodes);
      });

      it('is or is not the canonical spelling, as it claims', () => {
        const canonical = encode(decode(example.uri));
        expect(canonical === example.uri).toBe(example.expectCanonicalSpelling);
      });

      it('cites only real reason codes, each pinned by a committed vector', () => {
        for (const code of example.expectCodes) {
          expect(Object.keys(PayvolReasonCode)).toContain(code);
          expect(VECTORS_BY_CODE.get(code) ?? []).not.toHaveLength(0);
        }
      });
    });
  }
});

describe('the reason codes Verify can cite', () => {
  it('are all real, and every one is now pinned by a committed vector', () => {
    const codes = Object.keys(PayvolReasonCode);
    expect(codes.length).toBeGreaterThan(0);

    const unpinned = codes.filter((code) => (VECTORS_BY_CODE.get(code) ?? []).length === 0);

    /*
     * THIS USED TO EXPECT EXACTLY `['INPUT_TOO_LARGE']`, and said so: the code
     * had no committed vector, Verify said so on screen rather than inventing
     * one, and the assertion was written to fail the day a vector appeared so
     * the screen's wording would be updated in the same change.
     *
     * That day is here. `uri-encode-0006` pins it, from the September 2026
     * independent review (audit F04): a request that validates but whose URI
     * exceeds the transport bound. Nothing on screen needed changing after all,
     * because `verify.ts` renders the "no committed vector covers this yet"
     * line from the data rather than from a hard-coded exception.
     */
    expect(unpinned).toEqual([]);
  });
});
