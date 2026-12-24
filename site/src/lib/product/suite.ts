/**
 * Every committed conformance vector, loaded on demand in the browser.
 *
 * The home page's "Run" button imports this only when pressed, so the 230 KB of
 * JSON stays out of the first load. Same files `@payvol/conformance` ships and
 * `pnpm conformance` runs; nothing is filtered, so the count the page prints
 * after a run is the suite's own count.
 */
import type { ConformanceVector } from '@payvol/conformance';

export { runVector } from '@payvol/conformance/runner';

const FILES = import.meta.glob<{ default: ConformanceVector[] }>(
  '../../../../packages/payvol-conformance/vectors/*.json',
);

export async function loadVectors(): Promise<ConformanceVector[]> {
  const mods = await Promise.all(
    Object.keys(FILES)
      .sort()
      .map((k) => FILES[k]!()),
  );
  return mods.flatMap((m) => m.default);
}
