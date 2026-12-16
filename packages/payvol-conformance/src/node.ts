/**
 * `@payvol/conformance/node`: the parts that read the vector files from disk.
 *
 * WHY A SEPARATE ENTRY. Everything else in this package is pure and bundles for
 * a browser. These three import `node:fs`, `node:path` and `node:url`, and
 * having them in the main entry meant no browser build could use the runner at
 * all. They are the same functions, at a subpath that names its requirement.
 *
 * @packageDocumentation
 */
export { loadAllVectors, loadVectorFile, VECTORS_DIR } from './load';

import { loadAllVectors } from './load';
import { runAllVectors } from './run-all';
import type { RunOptions, RunSummary } from './runner';

/**
 * Load the bundled vector set from disk and run it. The one-line Node path.
 *
 * @example
 * ```js
 * import { runBundledVectors } from '@payvol/conformance/node';
 * import { formatSummary } from '@payvol/conformance';
 *
 * console.log(formatSummary(runBundledVectors()));
 * ```
 */
export function runBundledVectors(options?: RunOptions): RunSummary {
  return runAllVectors(loadAllVectors(), options);
}
