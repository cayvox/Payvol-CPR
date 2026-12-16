/**
 * The site's reason code list is the implementation's list.
 *
 * A page that kept its own copy would drift the first time the protocol lane
 * added a code, and a reviewer reading it would have no way to tell. This
 * asserts the two cannot diverge in either direction: no code without a cause,
 * and no cause for a code that does not exist.
 */
import { describe, expect, it } from 'vitest';
import { PayvolReasonCode } from '@payvol/core';
import { Draft02ReasonCode } from '@payvol/core/draft02';
import { REASON_CODES } from './reason-codes';

describe('the reason code list', () => {
  const fromPackages = [...Object.keys(PayvolReasonCode), ...Object.keys(Draft02ReasonCode)];

  it('was read from the packages, so this is not vacuous', () => {
    expect(fromPackages.length).toBeGreaterThan(10);
    expect(fromPackages).toContain('MALFORMED');
  });

  it('covers every code the packages define, and no others', () => {
    expect([...REASON_CODES].map((r) => r.code).sort()).toEqual([...fromPackages].sort());
  });

  it('explains what causes each one', () => {
    for (const r of REASON_CODES) {
      expect(r.cause.length, `${r.code} has a thin cause`).toBeGreaterThan(25);
    }
  });

  it('includes the code the property test produced', () => {
    const invisible = REASON_CODES.find((r) => r.code === 'INVISIBLE_CHARACTER');
    expect(invisible, 'INVISIBLE_CHARACTER is missing').toBeDefined();
    expect(invisible?.profile).toBe('0.2-draft');
    /* The distinction the brief is explicit about: this rule covers characters
       that are INVISIBLE, not characters that merely look alike. */
    expect(invisible?.cause).toContain('invisible');
  });
});
