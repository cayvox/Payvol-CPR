/**
 * THE REFERENCE IS FOUND BY KEY, AND COMPARED AGAINST THE REQUEST'S OWN VALUE.
 *
 * WHAT WENT WRONG. On the first real transaction tree this repository ever
 * read, `carriesReference` was `false` while the extracted metadata carried
 * `splice.lfdecentralizedtrust.org/reason` in three positions. The tree was
 * right; the comparison was not. It tested against `MEMO`, a module constant
 * minted from the current minute at page load, while the tree carried the
 * reference of the payment being read -- the app's `INV-ANIL-001`, typed on the
 * Request screen days of runs earlier.
 *
 * So the failure mode was not a path shape and not a missing key. It was a
 * comparison keyed to the wrong side: right value, wrong expectation.
 *
 * WHAT THE TREE BELOW IS, SINCE 2026-10-18. These tests ran against a real
 * capture made through a wallet. That capture also held contract-level detail
 * of a registry whose software Cayvox now licenses under confidentiality terms
 * (ROADMAP Q18), so it was moved out of the repository and kept privately. The
 * fixture read here is SYNTHETIC: built only from the public Token Standard
 * interfaces, with the reference in the two positions the standard itself
 * defines, the transfer's `meta` in the choice argument and the result's `meta`.
 * The bug this file pins was never about the walk, so the synthetic tree pins
 * it as well; it no longer pins a particular wallet's layout.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * The extractor under test, kept in step with `examples/wallet-memo/src/main.ts`.
 *
 * Duplicated deliberately rather than imported: the example is a browser module
 * with side effects at import time (it patches `fetch`, `XMLHttpRequest` and
 * `WebSocket` and reads `document`), so importing it into a node test would run
 * all of that. The function is four lines and `keeps-in-step` below asserts the
 * example still contains it.
 */
function referencesIn(metadataFound: Record<string, string>): string[] {
  return Object.entries(metadataFound)
    .filter(([key]) => key.endsWith('splice.lfdecentralizedtrust.org/reason'))
    .map(([, value]) => value);
}

/**
 * The synthetic read-back, with its paths stated once in the fixture rather
 * than typed here. `the fixture is internally consistent` below proves every
 * path in `metadataFound` resolves, in the fixture's own tree, to the value it
 * names, so the map cannot drift from the tree it describes.
 */
const CAPTURE = JSON.parse(
  readFileSync(
    join(
      fileURLToPath(new URL('../..', import.meta.url)),
      'payvol-conformance/fixtures/app-payment-readback-synthetic.json',
    ),
    'utf8',
  ),
) as {
  memoAsked: string;
  readBack: Record<
    string,
    { metadataFound?: Record<string, string>; payload?: { attempts?: { raw?: unknown }[] } }
  >;
};

const READ_BACK = CAPTURE.readBack['synthetic/ledger-api'];
const LIVE_TREE_METADATA: Record<string, string> = READ_BACK?.metadataFound ?? {};
const TREE: unknown = READ_BACK?.payload?.attempts?.[0]?.raw;

describe('finding the reference in a transaction tree', () => {
  it('reads a fixture that actually contains a tree, so it cannot pass vacuously', () => {
    expect(Object.keys(LIVE_TREE_METADATA).length).toBeGreaterThan(0);
    expect(TREE).toBeDefined();
    expect(CAPTURE.memoAsked).toBe('INV-SYNTH-0001');
  });

  it('the fixture is internally consistent: every path resolves to its value', () => {
    for (const [path, value] of Object.entries(LIVE_TREE_METADATA)) {
      /* Paths are dotted, but the keys themselves contain dots, so resolve by
         walking and joining the remainder until a key matches. */
      let node: unknown = TREE;
      let rest = path.split('.');
      while (rest.length > 0) {
        const obj = node as Record<string, unknown>;
        let taken = 0;
        for (let n = 1; n <= rest.length; n++) {
          const key = rest.slice(0, n).join('.');
          if (obj !== null && typeof obj === 'object' && key in obj) {
            node = obj[key];
            taken = n;
            break;
          }
        }
        expect(taken, `path ${path} does not resolve`).toBeGreaterThan(0);
        rest = rest.slice(taken);
      }
      expect(node, path).toBe(value);
    }
  });

  it('finds it in both positions the standard defines', () => {
    /* The transfer's meta in the choice argument, and the result's meta. */
    expect(referencesIn(LIVE_TREE_METADATA)).toEqual(['INV-SYNTH-0001', 'INV-SYNTH-0001']);
  });

  it('ignores the keys the wallet and the standard write beside ours', () => {
    /* `/tx-kind` ends with a different suffix and must not be mistaken for a
       reference merely because it shares the namespace. */
    expect(referencesIn(LIVE_TREE_METADATA)).not.toContain('transfer');
    expect(referencesIn(LIVE_TREE_METADATA)).not.toContain('user');
  });

  it('matches the run’s own reference, which is the defect this pins', () => {
    /* The verdict that was wrong: the tree carries the request's reference, and
       comparing against a freshly minted PAYVOL-TEST memo returns false. */
    const found = referencesIn(LIVE_TREE_METADATA);
    expect(found.includes(CAPTURE.memoAsked)).toBe(true);
    expect(found.includes('PAYVOL-TEST-202609051204')).toBe(false);
  });

  it('reports a DIFFERENT reference rather than only absence', () => {
    /* A bare boolean cannot tell "no reference here" from "someone else's
       reference here", and those are opposite findings. */
    const found = referencesIn({
      'a.meta.values.splice.lfdecentralizedtrust.org/reason': 'SOMEONE-ELSES-REF',
    });
    expect(found).toEqual(['SOMEONE-ELSES-REF']);
    expect(found.includes('INV-SYNTH-0001')).toBe(false);
  });

  it('returns nothing for a flat view, which legitimately carries none', () => {
    expect(
      referencesIn({ 'transaction.events.0.CreatedEvent.createArgument.amount': '0.01' }),
    ).toEqual([]);
  });
});

describe('the duplicate stays in step with the example', () => {
  it('the example still defines referencesIn with the same suffix test', () => {
    const source = readFileSync(
      join(fileURLToPath(new URL('../../..', import.meta.url)), 'examples/wallet-memo/src/main.ts'),
      'utf8',
    );
    /* If the example's copy is renamed or its key test changes, this fails and
       the duplication above stops being safe. */
    expect(source).toContain('export function referencesIn(');
    expect(source).toContain("endsWith('splice.lfdecentralizedtrust.org/reason')");
  });
});
