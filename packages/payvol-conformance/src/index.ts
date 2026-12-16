/**
 * `@payvol/conformance`: the versioned Canton payment-request test vectors and
 * the runner that executes them.
 *
 * THIS ENTRY IS BROWSER SAFE. It imports no Node builtin, so it bundles. The
 * loaders that read the vector files from disk live at
 * `@payvol/conformance/node`, because reading a directory is the one thing a
 * browser cannot do and it should not cost every other consumer a bundler
 * error.
 *
 * @packageDocumentation
 */

import { SPEC_VERSION } from '@payvol/core';

export type { ConformanceVector, VectorCategory, VectorError } from './types';
export { expectsError } from './types';
export { runAllVectors } from './run-all';
export {
  runVector,
  formatSummary,
  type ConformanceLevel,
  type RunOptions,
  type RunSummary,
  type VectorOutcome,
} from './runner';

/** The spec version the bundled vector set pins (`SPEC.md` section 12). */
export const CONFORMANCE_SPEC_VERSION = SPEC_VERSION;
