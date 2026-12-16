/**
 * Run a set of vectors that the caller already holds.
 *
 * THIS FILE READS NO FILES, and that is the point of it. It used to call
 * `loadAllVectors()` itself, which put `node:fs`, `node:path` and `node:url`
 * into the package's main entry and made the whole thing impossible to bundle
 * for a browser. esbuild reported three unresolvable builtins, while the site
 * invited developers to "run it against the same vectors we run, in your own
 * browser".
 *
 * So vectors are DATA now: pass them in, from disk in Node through
 * `@payvol/conformance/node`, or from a fetch, an import, or a literal
 * anywhere else. `runVector` was always pure; this is the last thing that was
 * not.
 */
import { runVector } from './runner';
import type { ConformanceVector } from './types';
import type { RunOptions, RunSummary } from './runner';

/**
 * Run every vector given, and summarise.
 *
 * @param vectors - the set to run. In Node, `loadAllVectors()` from
 *   `@payvol/conformance/node` returns exactly this.
 * @param options - `level` defaults to `L2`.
 */
export function runAllVectors(
  vectors: readonly ConformanceVector[],
  options?: RunOptions,
): RunSummary {
  if (!Array.isArray(vectors)) {
    throw new TypeError(
      'runAllVectors(vectors, options?) expects an array of vectors as its first argument. ' +
        "In Node, get them with: import { loadAllVectors } from '@payvol/conformance/node'",
    );
  }
  const level = options?.level ?? 'L2';
  const outcomes = vectors.map((vector) => runVector(vector, level));
  const passed = outcomes.filter((o) => o.status === 'passed').length;
  const failed = outcomes.filter((o) => o.status === 'failed').length;
  const skipped = outcomes.filter((o) => o.status === 'skipped').length;
  return { total: outcomes.length, passed, failed, skipped, outcomes, ok: failed === 0 };
}
