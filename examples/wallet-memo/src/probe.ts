/**
 * DOES THE RECIPIENT PARTY STILL EXIST?
 *
 *   pnpm --filter @payvol/example-wallet-memo probe
 *
 * The recipient in this experiment comes from a fixture our own devnet script
 * captured on 2026-08-01. If that party was never known to this participant, or
 * has since been reset away, then BOTH wallets would fail at prepare time with
 * exactly the uninformative messages we saw, and nothing about the amount or
 * the instrument would be at fault. So it is checked before anything else is
 * suspected.
 *
 * WHAT THIS DOES NOT DO. There is no verified party-lookup route in this
 * repository: `docs/spike/00-ENVIRONMENT.md` records `/v2/state/*`,
 * `/v2/interactive-submission/*`, `/v2/updates/*` and
 * `/v2/events/events-by-contract-id`, and no `/v2/parties`. Rather than invent
 * one, this uses `POST /v2/state/active-contracts` filtered by the party, which
 * the shipped demo already exercises, and REPORTS WHAT COMES BACK. A participant
 * that does not know a party says so in the error; one that does returns a list,
 * possibly empty. Neither outcome is interpreted here beyond printing it.
 *
 * It reads the same `.env` as the read-back and carries its own POST, so nothing
 * needs building first.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

/** The two parties the 2026-08-01 capture recorded. */
const PARTIES = {
  recipient:
    'payvol-demo-recipient::122013babe3c9a7ed315a3e8f8181bbcf85aaa0bfd0e3efbaf2e166f31ab80e4f9f5',
  payer: 'payvol-demo-payer::1220e404020f1a5c565610773a1ef0fb10a642151ba6bedc5d31965ae18b921093c9',
};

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

/** Returns the status and body of every call, including failures: both are evidence. */
function call(
  baseUrl: string,
  path: string,
  body: unknown,
  hostHeader?: string,
): Promise<{ status: number; body: unknown }> {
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
        timeout: 60_000,
        headers: {
          'Content-Type': 'application/json',
          ...(hostHeader ? { Host: hostHeader } : {}),
        },
      },
      (res) => {
        let text = '';
        res.on('data', (c: Buffer) => (text += c.toString()));
        res.on('end', () => {
          let parsed: unknown = text;
          try {
            parsed = JSON.parse(text);
          } catch {
            /* not JSON: the text is the evidence */
          }
          resolve({ status: res.statusCode ?? 0, body: parsed });
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error(`timeout: ${url}`)));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function main(): Promise<void> {
  const e = env();
  const base = e['PAYVOL_LEDGER_JSON_API_BASE_URL'];
  const host = e['PAYVOL_LEDGER_HOST_HEADER'];
  if (!base) throw new Error('PAYVOL_LEDGER_JSON_API_BASE_URL is not set');

  const end = await call(base, '/v2/state/ledger-end', {}, host);
  console.log(`ledger-end: HTTP ${end.status} ${JSON.stringify(end.body).slice(0, 120)}\n`);
  const offset = (end.body as { offset?: number }).offset;

  for (const [label, party] of Object.entries(PARTIES)) {
    const r = await call(
      base,
      '/v2/state/active-contracts',
      { filter: { filtersByParty: { [party]: {} } }, verbose: false, activeAtOffset: offset },
      host,
    );
    const body = JSON.stringify(r.body);
    console.log(`--- ${label} ---`);
    console.log(`  ${party}`);
    console.log(`  HTTP ${r.status}`);
    console.log(`  contracts returned: ${Array.isArray(r.body) ? r.body.length : 'not a list'}`);
    console.log(`  body: ${body.slice(0, 700)}${body.length > 700 ? ' …' : ''}\n`);
  }

  console.log(
    'Read this rather than conclude from it: a 200 with a list means the participant knows the\n' +
      'party; an error naming the party means it does not. Anything else is a third thing and\n' +
      'should be reported as it stands.',
  );
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
