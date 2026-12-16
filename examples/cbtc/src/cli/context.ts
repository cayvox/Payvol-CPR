/**
 * What every script needs before it does anything: the network, the
 * instrument as the registry says it is today, and the last answer it gave.
 *
 * Configuration comes from the environment, and from `examples/cbtc/.env` when
 * that file exists (gitignored; `.env.example` lists the names). Nothing here
 * takes a secret: the offline scripts read a public registry and nothing else.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNetwork, pinned, type Network, type PinnedInstrument } from '../network.js';
import { isFresh, resolveInstrument, type Resolved } from '../registry.js';
import { Ledger } from '../ledger.js';

/** `examples/cbtc`, from this module's own location (src/cli or dist/cli). */
export const EXAMPLE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Parse `KEY=value` lines. No interpolation and no `export`, as `static-devnet` does. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

/** The environment, with `examples/cbtc/.env` underneath it when present. */
export function loadEnv(): Record<string, string | undefined> {
  const file = join(EXAMPLE, '.env');
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  return { ...fromFile, ...process.env };
}

/** Where the last registry answer is kept between runs (gitignored). */
const cacheFile = (network: Network): string => join(EXAMPLE, 'out', `metadata-${network}.json`);

function readCache(network: Network): Resolved | undefined {
  const file = cacheFile(network);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Resolved;
  } catch {
    return undefined;
  }
}

/** Everything a script runs against. */
export interface Context {
  readonly network: Network;
  readonly pinned: PinnedInstrument;
  readonly resolved: Resolved;
}

/**
 * Resolve the network and the instrument, refreshing from the registry unless
 * the last answer is inside the refresh window. `REGISTRY_URL` and
 * `CBTC_ADMIN` override the pinned values, for a registry that has moved.
 */
export async function context(options: { forceRefresh?: boolean } = {}): Promise<Context> {
  const env = loadEnv();
  const network = parseNetwork(env['NETWORK']);
  const pin = pinned(network);
  const cached = readCache(network);
  const now = new Date();

  if (!options.forceRefresh && cached !== undefined && isFresh(cached, now)) {
    return { network, pinned: pin, resolved: { ...cached, warnings: [] } };
  }
  const resolved = await resolveInstrument({
    pinned: pin,
    ...(env['REGISTRY_URL'] ? { registryUrl: env['REGISTRY_URL'] } : {}),
    ...(env['CBTC_ADMIN'] ? { admin: env['CBTC_ADMIN'] } : {}),
    ...(cached === undefined ? {} : { lastKnownGood: cached }),
    fetch,
    now,
  });
  if (resolved.source === 'registry') {
    mkdirSync(dirname(cacheFile(network)), { recursive: true });
    writeFileSync(
      cacheFile(network),
      JSON.stringify({ ...resolved, warnings: [] }, null, 2) + '\n',
    );
  }
  return { network, pinned: pin, resolved };
}

/** Print warnings to stderr, one per line, so stdout stays the artifact. */
export function warn(lines: readonly string[]): void {
  for (const line of lines) process.stderr.write(`warning: ${line}\n`);
}

/** The participant and the acting party, from the environment. Nothing secret is printed. */
export function ledgerFromEnv(): {
  ledger: Ledger;
  party: string;
  keyFile?: string;
  outDir: string;
} {
  const env = loadEnv();
  const baseUrl = env['LEDGER_API_URL'];
  const party = env['PARTY_ID'];
  if (!baseUrl || !party)
    throw new Error('LEDGER_API_URL and PARTY_ID must be set (see .env.example)');
  const keyFile = env['PARTY_KEY_FILE'] || undefined;
  return {
    ledger: new Ledger({
      baseUrl,
      userId: env['LEDGER_USER_ID'] || 'ledger-api-user',
      ...(env['LEDGER_TOKEN_FILE'] ? { tokenFile: env['LEDGER_TOKEN_FILE'] } : {}),
    }),
    party,
    ...(keyFile ? { keyFile } : {}),
    outDir: env['PAYVOL_OUT_DIR'] || join(EXAMPLE, 'out'),
  };
}

/** Write a JSON record into the output directory (gitignored by default). */
export function record(outDir: string, name: string, data: unknown): string {
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, name);
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  return file;
}
