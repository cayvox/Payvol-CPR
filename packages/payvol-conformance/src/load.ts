/**
 * Loading the on-disk conformance vectors (docs/TEST-VECTORS.md). Pure file IO;
 * the behavioural assertions live in the runner (`feat/conformance-cli`) and, for
 * now, in this package's category tests.
 *
 * @packageDocumentation
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ConformanceVector } from './types';

/** Absolute path to the bundled `vectors/` directory (works from source and from `dist`). */
export const VECTORS_DIR = fileURLToPath(new URL('../vectors/', import.meta.url));

/** Load and parse a single vector file (an array of {@link ConformanceVector}). */
export function loadVectorFile(fileName: string): ConformanceVector[] {
  const parsed: unknown = JSON.parse(readFileSync(join(VECTORS_DIR, fileName), 'utf8'));
  if (!Array.isArray(parsed)) {
    throw new Error(`vector file ${fileName} must contain a JSON array`);
  }
  return parsed as ConformanceVector[];
}

/** Load every `*.json` vector file in {@link VECTORS_DIR}, sorted by file name for determinism. */
export function loadAllVectors(): ConformanceVector[] {
  return readdirSync(VECTORS_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .flatMap((name) => loadVectorFile(name));
}
