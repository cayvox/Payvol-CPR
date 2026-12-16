/**
 * Warn about dev servers that are still running from an earlier session.
 *
 * WHY THIS EXISTS, and it is a real morning rather than a hypothetical one. On
 * 2026-09-06 the app at `localhost:4321` rendered "needs JavaScript" in the top
 * bar and an unencoded artifact: the island had not hydrated, and the console
 * said `Cannot read properties of null (reading 'useState')` inside
 * `useShellTheme`, plus React error #423. That is the signature of two React
 * instances -- the module rendering and the module supplying hooks are not the
 * same one.
 *
 * NOTHING WAS WRONG WITH THE CODE. The built output hydrated perfectly at the
 * same commit. `:4321` was being served by an `astro dev` process started at
 * 16:41 the PREVIOUS DAY, which had survived roughly twenty branch switches and
 * several installs; its module graph and its Vite dep cache no longer described
 * the files on disk. Eight more servers from the same day were alive on 4322 to
 * 4328, so every fresh `npm run dev` climbed to the next free port and the
 * bookmarked tab kept showing the oldest one.
 *
 * THE FAILURE IS THAT NOBODY IS TOLD. Astro prints the port it actually got, but
 * a developer returning to a bookmarked `:4321` never reads that line. So this
 * prints what is already running, how old it is, and what to do about it.
 *
 * IT DOES NOT KILL ANYTHING. Somebody may be running two servers deliberately,
 * and a build script that terminates another process because it looked old is a
 * worse failure than the one it prevents. It warns; the developer decides.
 *
 * ALWAYS EXITS 0. A guard that blocks `dev` over a warning would be reached for
 * once and then removed.
 */
import { execSync } from 'node:child_process';

/** Older than this and it almost certainly predates the work in the tree. */
const STALE_MINUTES = 30;

/**
 * `etime`, not `etimes`. macOS `ps` has no `etimes` -- the first draft used it
 * and the guard printed `ps: etimes: keyword not found` on the machine it was
 * written for. `etime` is portable and formatted `[[dd-]hh:]mm:ss`, so it costs
 * one parse.
 */
function seconds(etime) {
  const [days, rest] = etime.includes('-') ? etime.split('-') : ['0', etime];
  const parts = rest.split(':').map(Number);
  while (parts.length < 3) parts.unshift(0);
  return Number(days) * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function running() {
  let out = '';
  try {
    out = execSync('ps -eo pid=,etime=,command=', { encoding: 'utf8' });
  } catch {
    /* No `ps` (or a platform that spells it differently). A guard that cannot
       look is silent rather than wrong. */
    return [];
  }
  return out
    .split('\n')
    .map((line) => line.trim().match(/^(\d+)\s+([\d:-]+)\s+(.*)$/))
    .filter((m) => m !== null)
    .map((m) => ({ pid: m[1], seconds: seconds(m[2]), command: m[3] }))
    .filter((p) => /astro(\.js)?\s+dev/.test(p.command) && p.command.includes('/site/'))
    .map((p) => ({ ...p, port: portOf(p) }));
}

/**
 * The port a server is actually LISTENING on.
 *
 * `--port` is not on the command line: `npm run dev` passes none and Astro picks
 * 4321, then climbs when it is taken -- which is the whole problem this guard is
 * about, so reading the flag would print `?` exactly when the number matters
 * most. `lsof` on the pid answers what the process really bound.
 */
function portOf(proc) {
  const flag = /--port\s+(\d+)/.exec(proc.command)?.[1];
  if (flag !== undefined) return flag;
  try {
    const out = execSync(`lsof -Pan -p ${proc.pid} -i -sTCP:LISTEN 2>/dev/null`, {
      encoding: 'utf8',
    });
    return /:(\d+)\s+\(LISTEN\)/.exec(out)?.[1] ?? '?';
  } catch {
    return '?';
  }
}

const age = (s) => (s < 3600 ? `${Math.round(s / 60)}m` : `${Math.round(s / 360) / 10}h`);

const servers = running();
const stale = servers.filter((s) => s.seconds > STALE_MINUTES * 60);

if (stale.length > 0) {
  const lines = stale.map((s) => `  port ${s.port}  pid ${s.pid}  running ${age(s.seconds)}`);
  process.stdout.write(
    `\n  ${stale.length} dev server${stale.length === 1 ? '' : 's'} already running, ` +
      `older than ${STALE_MINUTES}m:\n\n${lines.join('\n')}\n\n` +
      `  A server this old is serving a module graph from whenever it started, not\n` +
      `  from the tree you are editing. That is what "needs JavaScript" in the top\n` +
      `  bar means, and why the port below will not be the one you have bookmarked.\n\n` +
      `  Stop them with:  kill ${stale.map((s) => s.pid).join(' ')}\n\n`,
  );
} else if (servers.length > 0) {
  process.stdout.write(
    `\n  note: ${servers.length} other dev server${servers.length === 1 ? '' : 's'} running ` +
      `(${servers.map((s) => `:${s.port}`).join(', ')}). This one will take the next free port.\n\n`,
  );
}
