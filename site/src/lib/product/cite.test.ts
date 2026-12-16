/**
 * A citation must name a value, not a file.
 *
 * WHAT WENT WRONG WITHOUT THIS. `EvidenceRow` used to take `{ label, value,
 * from }` and check only that `from` named a real committed file. Two false
 * citations shipped past it:
 *
 *   1. /products/verify cited `reconciliation-devnet.json` for counts that come
 *      from `validate.json`. Caught in review.
 *   2. / shows `27` conformance vectors and cites `validate.json`, which
 *      contains 12. NOT caught in review, and still on the shipped landing when
 *      this test was written. 27 is the total across all five vector files.
 *
 * Both passed because "the file exists" is not the claim the page is making.
 * The claim is "this number is in that file", so the citation is a triple:
 * the file, the path within it, and the value shown. `cite()` reads the path
 * and refuses to return a value that disagrees with the one the page states.
 *
 * A value that is computed from several readings cites all of them, with the
 * function that combines them, so a cross-file derivation is expressible
 * without loosening anything: `5.7s` reads `requestedAt` from one capture and
 * `recordTime` from another.
 */
import { describe, expect, it } from 'vitest';
import { cite, readAt, EVIDENCE_FILES } from './cite';

describe('readAt', () => {
  it('resolves a dotted path, including array indices', () => {
    expect(readAt('reconciliation-devnet.json', 'matches.0.createArgument.transfer.amount')).toBe(
      '1.5000000000',
    );
  });

  it('resolves a top-level key', () => {
    expect(readAt('reconciliation-devnet.json', 'reference')).toBe('PAYVOL-DEMO-2026-08-01');
  });

  it('resolves `length` on an array file', () => {
    // Derived, not pinned. This assertion used to read `.toBe(12)` and broke the
    // moment the protocol lane grew the v0.1 validate set during M0 hardening.
    // A test that hardcodes a count is the same failure the citation triple
    // exists to prevent, one layer down.
    const file = readAt('validate.json', '$') as unknown[];
    expect(readAt('validate.json', 'length')).toBe(file.length);
    expect(file.length).toBeGreaterThan(0);
  });

  it('throws on a file that is not committed evidence', () => {
    expect(() => readAt('no-such-file.json', 'reference')).toThrow(/no such committed file/i);
  });

  it('throws on a path that does not resolve, naming the path', () => {
    expect(() => readAt('reconciliation-devnet.json', 'matches.0.nope.deeper')).toThrow(
      /matches\.0\.nope\.deeper/,
    );
  });

  it('knows about both fixtures and vectors', () => {
    expect(EVIDENCE_FILES).toContain('reconciliation-devnet.json');
    expect(EVIDENCE_FILES).toContain('validate.json');
    // A verification that cannot fail is worse than none.
    expect(EVIDENCE_FILES.length).toBeGreaterThan(5);
  });
});

describe('cite', () => {
  it('returns the value when the page and the file agree', () => {
    const c = cite({
      label: 'Reference',
      value: 'PAYVOL-DEMO-2026-08-01',
      sources: [{ from: 'reconciliation-devnet.json', path: 'reference' }],
    });
    expect(c.value).toBe('PAYVOL-DEMO-2026-08-01');
    expect(c.sources[0]?.resolved).toBe(
      'packages/payvol-conformance/fixtures/reconciliation-devnet.json',
    );
  });

  /*
   * THE CASE THIS WHOLE MECHANISM EXISTS FOR.
   *
   * The file is real, the path resolves, and the number on the page is not the
   * number in the file. The old check passed this. This one must not.
   */
  it('throws when the value shown is not the value at the path', () => {
    // The shown value is deliberately wrong; the read value is derived, so this
    // keeps testing the mechanism rather than a moment in the vector set.
    const actual = (readAt('validate.json', '$') as unknown[]).length;
    expect(() =>
      cite({
        label: 'Conformance vectors',
        value: '27',
        sources: [{ from: 'validate.json', path: 'length' }],
      }),
    ).toThrow(new RegExp(`shows "27".*read "${actual}"`, 's'));
  });

  it('names the label, the file and the path when it throws', () => {
    let message = '';
    try {
      cite({
        label: 'Conformance vectors',
        value: '27',
        sources: [{ from: 'validate.json', path: 'length' }],
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('Conformance vectors');
    expect(message).toContain('validate.json');
    expect(message).toContain('length');
  });

  it('lets a page show a formatted value, and checks the formatted form', () => {
    const c = cite({
      label: 'Amount',
      value: '1.5',
      sources: [
        { from: 'reconciliation-devnet.json', path: 'matches.0.createArgument.transfer.amount' },
      ],
      show: (raw) =>
        String(raw)
          .replace(/(\.\d*?)0+$/, '$1')
          .replace(/\.$/, ''),
    });
    expect(c.value).toBe('1.5');
  });

  it('still throws when the formatter is what disagrees', () => {
    expect(() =>
      cite({
        label: 'Amount',
        value: '2.5',
        sources: [
          { from: 'reconciliation-devnet.json', path: 'matches.0.createArgument.transfer.amount' },
        ],
        show: (raw) => String(raw),
      }),
    ).toThrow(/Amount/);
  });

  it('combines readings from several files for a computed value', () => {
    const c = cite({
      label: 'Request to record',
      value: '5.7s',
      sources: [
        {
          from: 'reconciliation-devnet.json',
          path: 'matches.0.createArgument.transfer.requestedAt',
        },
        {
          from: 'interactive-submission-execute-devnet.json',
          path: 'response.transaction.recordTime',
        },
      ],
      show: (requestedAt, recordTime) =>
        `${((Date.parse(String(recordTime)) - Date.parse(String(requestedAt))) / 1000).toFixed(1)}s`,
    });
    expect(c.value).toBe('5.7s');
    expect(c.sources).toHaveLength(2);
  });

  it('refuses an item with no sources, which would cite nothing', () => {
    expect(() => cite({ label: 'Anything', value: '1', sources: [] })).toThrow(/no source/i);
  });
});
