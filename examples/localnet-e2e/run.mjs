/**
 * The one command: start a private LocalNet, run the merchant-path payment,
 * verify the acceptance independently, and stop the LocalNet again.
 *
 *   node run.mjs            # from examples/localnet-e2e, after pnpm install
 *
 * The flow inside is the September 2026 second review's, adopted from
 * tools/audit-2026-09-b/live/ (see localnet-e2e.mjs for what it proves). This
 * wrapper adds only lifecycle: `docker compose up` on a compose file with its
 * own project name and volumes, a retry loop instead of a health probe, and a
 * guaranteed `down -v` so a clean clone leaves nothing behind.
 *
 * COLD BOOT CRASH-LOOPS, AND THAT IS THE STACK, NOT A FAULT HERE. The
 * reviewer's own first bootstrap log carries 39 crash markers before their
 * healthy run: splice's validator apps fight for their Postgres locks while
 * Canton initialises the domain, exit, and win on a later start. Their
 * procedure absorbed that by hand; this compose absorbs it with uncapped
 * `restart: on-failure` and a 30-minute deadline. A capped restart count was
 * tried first and ran out before the domain was up.
 *
 * WHY A RETRY LOOP AND NOT A READINESS ENDPOINT. Canton's boot takes minutes
 * and no health path is documented in this repository's sources; inventing one
 * is how a wait breaks on the next image. The payment script is resumable — it
 * records every completed step and never re-sends one — so the honest wait is
 * to run it and let the attempts that arrive too early fail cheaply.
 *
 * Requires Docker with the compose plugin. Images (Canton/Splice 0.6.11) are
 * pulled on first run, several GB. Everything binds to 127.0.0.1 only.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const COMPOSE = ['compose', '-p', 'payvol-localnet-e2e', '-f', 'localnet-compose.json'];
const sh = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  return r.status ?? 1;
};

mkdirSync('artifacts', { recursive: true });

const started = sh('docker', [...COMPOSE, 'up', '-d']);
if (started !== 0) {
  console.error('docker compose up failed; is Docker running?');
  process.exit(1);
}

let ok = false;
try {
  if (sh(process.execPath, ['setup-wallets.mjs']) !== 0) throw new Error('key setup failed');

  // Canton boots in minutes; the payment script is resumable, so early
  // attempts fail cheaply and the next one continues where the last stopped.
  const deadline = Date.now() + 30 * 60 * 1000;
  let attempt = 0;
  while (Date.now() < deadline) {
    attempt += 1;
    console.log(`\n--- payment attempt ${attempt} ---`);
    if (sh(process.execPath, ['localnet-e2e.mjs']) === 0) {
      ok = true;
      break;
    }
    spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},15000)'], { stdio: 'ignore' });
  }
  if (!ok) throw new Error('LocalNet payment did not complete within the deadline');

  if (sh(process.execPath, ['verify-accept.mjs']) !== 0) {
    ok = false;
    throw new Error('independent acceptance verification failed');
  }
  console.log('\nPASS: payment settled, accepted, and independently verified on LocalNet.');
} catch (error) {
  console.error(String(error));
} finally {
  // Always torn down, volumes included: a clean clone leaves nothing behind.
  sh('docker', [...COMPOSE, 'down', '-v']);
}
process.exit(ok ? 0 : 1);
