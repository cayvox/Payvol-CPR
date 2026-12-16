/**
 * `pnpm refresh-metadata`: ask the registry what cBTC is on NETWORK, now.
 *
 * Prints the resolved instrument and where it came from: the registry, the
 * last known good answer, or the pinned capture. Every disagreement with what
 * was held is a warning on stderr (ADR-0123).
 */
import { context, warn } from './context.js';

const { network, pinned, resolved } = await context({ forceRefresh: true });
warn(resolved.warnings);
process.stdout.write(
  JSON.stringify(
    {
      network,
      registryUrl: pinned.registryUrl,
      source: resolved.source,
      fetchedAt: resolved.fetchedAt,
      instrument: resolved.metadata,
      pinnedFrom: pinned.source,
    },
    null,
    2,
  ) + '\n',
);
