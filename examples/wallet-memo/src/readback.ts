/**
 * THE READ-BACK: what the ledger actually stored, verbatim.
 *
 * Run after the browser half returns an updateId:
 *
 *   pnpm --filter @payvol/example-wallet-memo readback <updateId>
 *
 * It fetches the update AS THE PAYEE and prints every metadata key and value it
 * finds, unedited and uninterpreted, then writes the whole response to a fixture
 * with a provenance block in the shape the other devnet captures use.
 *
 * WHY `POST /v2/updates/update-by-id` AND NOT THE ACTIVE CONTRACT SET. Accepting
 * a transfer consumes the `TransferInstruction`, and what the payee is left
 * holding carries no metadata; the metadata lives in the update history. The
 * route is not assumed: `docs/spike/00-ENVIRONMENT.md` records it probed on this
 * participant, and `metadata-digest-devnet.json` and `visibility-devnet.json`
 * were both captured through it.
 *
 * NOTHING IS INTERPRETED HERE. The point of the experiment is to find out where
 * a wallet's memo lands, so this prints what is there rather than looking for
 * what we hoped would be there. If no metadata exists at all, that is the
 * finding, and it is reported as such.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

/**
 * THE POST IS INLINE, AND THAT IS A CORRECTION.
 *
 * The first cut imported `ledgerClient` from `examples/static-devnet/dist`. It
 * type-checked locally and failed on CI with "Cannot find module", because
 * `dist/` is gitignored: my machine had a stale build from an earlier run and
 * the runner had nothing. Same shape as the stale dev server and the stale
 * `main` worktree earlier this week, and CI was right each time.
 *
 * So this script depends on no other example's build output. `node:http`
 * rather than `fetch` for the same reason the demo gives: the tunnelled Ledger
 * API is reached through an nginx host-header route, and fetch forbids
 * overriding `Host`.
 */
function post(baseUrl: string, path: string, body: unknown, hostHeader?: string): Promise<unknown> {
  const url = baseUrl + path;
  const u = new URL(url);
  const isHttps = u.protocol === 'https:';
  const fn = isHttps ? httpsRequest : httpRequest;
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = fn(
      {
        host: u.hostname,
        port: u.port || (isHttps ? 443 : 80),
        path: u.pathname + u.search,
        method: 'POST',
        timeout: 120_000,
        headers: {
          'Content-Type': 'application/json',
          ...(hostHeader ? { Host: hostHeader } : {}),
        },
      },
      (res) => {
        let text = '';
        res.on('data', (chunk: Buffer) => (text += chunk.toString()));
        res.on('end', () => {
          if (!res.statusCode || res.statusCode >= 400) {
            reject(new Error(`HTTP ${res.statusCode} ${url}: ${text.slice(0, 500)}`));
            return;
          }
          try {
            resolve(text === '' ? {} : JSON.parse(text));
          } catch {
            reject(new Error(`non-JSON response from ${url}: ${text.slice(0, 200)}`));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error(`timeout: ${url}`)));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

const updateId = process.argv[2];
if (!updateId) {
  console.error('usage: pnpm --filter @payvol/example-wallet-memo readback <updateId>');
  process.exit(1);
}

/** The same `.env` the static-devnet demo reads. Nothing new to configure. */
function env(): Record<string, string> {
  const path = join(REPO, 'examples', 'static-devnet', '.env');
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    /* An ENOENT here reads as a broken script when it is a missing credential.
       Say which, since the file is deliberately not in the repository. */
    throw new Error(
      `No devnet credentials found at examples/static-devnet/.env\n` +
        `  This script talks to YOUR validator and the file is deliberately not in the repository.\n` +
        `  It needs at least PAYVOL_LEDGER_JSON_API_BASE_URL, PAYVOL_LEDGER_HOST_HEADER and\n` +
        `  PAYVOL_RECIPIENT_PARTY; see examples/static-devnet/RUNBOOK.md for how the first capture\n` +
        `  was configured.`,
    );
  }
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m?.[1] && m[2] !== undefined) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

/** Every string-valued leaf under any key that looks like a metadata map. */
function metadataEntries(node: unknown, path: string[] = []): [string, string][] {
  const found: [string, string][] = [];
  if (Array.isArray(node)) {
    node.forEach((v, i) => found.push(...metadataEntries(v, [...path, String(i)])));
    return found;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      /* `meta.values` is the shape the settled capture carries. Any other map is
         reported too, because the question is where the memo went, not whether
         it went where we expected. */
      if ((k === 'values' || k === 'meta' || k === 'metadata') && v && typeof v === 'object') {
        for (const [mk, mv] of Object.entries(v as Record<string, unknown>)) {
          if (typeof mv === 'string') found.push([[...path, k, mk].join('.'), mv]);
        }
      }
      found.push(...metadataEntries(v, [...path, k]));
    }
  }
  return found;
}

async function main(): Promise<void> {
  const e = env();
  const payee = e['PAYVOL_RECIPIENT_PARTY'];
  if (!payee) throw new Error('PAYVOL_RECIPIENT_PARTY is not set in examples/static-devnet/.env');

  console.log(`reading update ${updateId} as the payee ${payee}\n`);
  const update = await post(
    e['PAYVOL_LEDGER_JSON_API_BASE_URL']!,
    '/v2/updates/update-by-id',
    {
      updateId,
      updateFormat: {
        includeTransactions: {
          eventFormat: { filtersByParty: { [payee]: {} }, verbose: true },
          transactionShape: 'TRANSACTION_SHAPE_ACS_DELTA',
        },
      },
    },
    e['PAYVOL_LEDGER_HOST_HEADER'],
  );

  const entries = metadataEntries(update);
  console.log('=== every metadata key and value in the update, verbatim ===');
  if (entries.length === 0) {
    console.log('  NONE. The update carries no metadata map at all.');
  } else {
    for (const [k, v] of entries) console.log(`  ${k}\n    = ${JSON.stringify(v)}`);
  }

  const dir = join(REPO, 'packages', 'payvol-conformance', 'fixtures');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'wallet-memo-devnet.json');
  writeFileSync(
    file,
    JSON.stringify(
      {
        provenance: {
          network: 'DevNet',
          method:
            'transfer sent BY A WALLET through PartyLayer requestTransfer with meta:{memo}; update read back as the payee via POST /v2/updates/update-by-id',
          script: 'examples/wallet-memo (browser half, then src/readback.ts)',
          parties: 'dedicated demo parties only',
          capturedUtc: new Date().toISOString(),
          note: 'THE FIRST EVIDENCE IN THIS REPOSITORY OF WHERE A WALLET PUTS A MEMO. Every earlier metadata capture was produced by our own script building the command directly, not by any wallet.',
          updateId,
        },
        metadataFound: Object.fromEntries(entries),
        response: update,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`\nwritten: ${file.replace(REPO + '/', '')}`);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
