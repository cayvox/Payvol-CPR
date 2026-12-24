/**
 * Refuse a release build that would publish a sentence which is not true yet.
 *
 * WHY THIS EXISTS. The site says things that are not true today: that modules
 * are `available`, that there is something to `npm i`, and that the project is
 * open source. Each becomes true when the packages are published and the
 * repository is flipped, so the copy is written as it will read at launch
 * rather than hedged and rewritten. The only safe way to carry an untrue
 * sentence is for a machine to refuse to publish it until it is true.
 *
 * SCOPE. `pnpm --filter payvol-site build` runs this. `build:dev` is the
 * explicit opt-out and is what CI uses, because CI verifies that the tree
 * compiles rather than producing a release. `astro dev` and `preview` are
 * untouched. The danger is inverted on purpose: skipping the check requires
 * naming `build:dev` rather than forgetting a longer command.
 *
 * (An earlier version of this comment said the check ran on `build:release`.
 * There has never been a `build:release` script. `release-gate.test.ts` is what
 * actually pins the wiring, and it asserts the three facts above.)
 *
 * IT READS WHAT SHIPPED. Evidence comes from `dist`, not from source intent,
 * for the same reason `code-samples.test.ts` does: a page can render something
 * its source does not obviously say. It reads the generated `.md` files too,
 * because the markdown affordance republishes the same copy at a second URL and
 * a check that only knows about HTML would pass a page it already failed.
 *
 * IT REPORTS EVERY REASON. An operator fixing one blocker and hitting the next
 * on the following run learns the shape of the problem one painful step at a
 * time.
 *
 * ── THE LAUNCH-AHEAD EXCEPTION ────────────────────────────────────────────
 *
 * `PAYVOL_LAUNCH_AHEAD_OF_REPO=1` turns the content checks from refusals into
 * recorded exceptions. It exists for ONE decision, ADR-0105, the maintainer's: the site
 * ships carrying its launch-state copy before the facts behind that copy are
 * all true.
 *
 * IT WAS CALLED `..._AHEAD_OF_NPM` UNTIL 2026-09-08. The packages landed that
 * day at 0.3.0, so the npm half of the exception is spent and the only claim
 * still being waived is the open-source one: `github.com/cayvox/Payvol-CPR`
 * returns 404 to a signed-out visitor. A flag whose name no longer describes
 * what it does is how an exception quietly becomes the default, so it was
 * renamed to what it now covers. It goes away entirely when the repository
 * flips public, at which point nothing here is waivable and the flag should be
 * deleted rather than left set.
 *
 * WHAT THE FLAG IS NOT. It is not a way to make the gate quieter, and it does
 * not delete anything. Every check still runs, still evaluates against what
 * shipped, and still prints in full; the flag changes the exit code and nothing
 * else. So the checks survive intact for the next launch, when the flag is not
 * set and they refuse exactly as they did before.
 *
 * WHAT IT REFUSES TO WAIVE. The operator checks. A flag file claiming a package
 * is published while the workspace says `0.0.0` is not an accepted risk, it is
 * a mistake, and no environment variable may wave it through.
 *
 * IT COMPLAINS WHEN IT IS NO LONGER NEEDED. If the flag is set and nothing
 * needed waiving, it says so and asks to be removed. An exception nobody
 * revisits becomes the default, which is how a gate dies.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';

const SITE = process.cwd();
const ROOT = join(SITE, '..');
const DIST = join(SITE, 'dist');

/** The one decision this exception implements. Printed, so it cannot be silent. */
const EXCEPTION_ADR = 'ADR-0105';
const launchAhead = process.env.PAYVOL_LAUNCH_AHEAD_OF_REPO === '1';

if (!existsSync(DIST)) {
  console.error('assert-release-ready: no dist/. Run the build first.');
  process.exit(1);
}

/* ── the release state, read from the one file that holds it ─────────────── */

const releaseSrc = readFileSync(join(SITE, 'src', 'lib', 'product', 'release.ts'), 'utf8');
function flag(name) {
  const m = new RegExp(`${name}:\\s*(true|false)`).exec(releaseSrc);
  if (!m) {
    console.error(`assert-release-ready: release.ts does not set "${name}".`);
    process.exit(1);
  }
  return m[1] === 'true';
}
const packagesPublished = flag('packagesPublished');
const repositoryPublic = flag('repositoryPublic');

/* ── the claim, reconstructed from its single source ─────────────────────── */

const messagingSrc = readFileSync(join(SITE, 'src', 'lib', 'product', 'messaging.ts'), 'utf8');
const claimBlock = /export const OPEN_SOURCE_CLAIM =([\s\S]*?);/.exec(messagingSrc);
if (!claimBlock) {
  console.error('assert-release-ready: OPEN_SOURCE_CLAIM is not exported from messaging.ts.');
  process.exit(1);
}
const OPEN_SOURCE_CLAIM = [...claimBlock[1].matchAll(/'([^']*)'/g)].map((m) => m[1]).join('');
if (OPEN_SOURCE_CLAIM.length < 20) {
  console.error('assert-release-ready: could not reconstruct OPEN_SOURCE_CLAIM.');
  process.exit(1);
}

/* ── the workspace packages a claim can be made about ────────────────────── */

const WORKSPACE_PACKAGES = ['payvol-core', 'payvol-qr', 'payvol-conformance', 'payvol-cli'].map(
  (dir) => {
    const meta = JSON.parse(readFileSync(join(ROOT, 'packages', dir, 'package.json'), 'utf8'));
    return { dir, name: meta.name, version: meta.version };
  },
);
const PACKAGE_NAMES = WORKSPACE_PACKAGES.map((p) => p.name);

/* ── what shipped ────────────────────────────────────────────────────────── */

/**
 * Every file a visitor can reach that carries this site's own copy.
 *
 * `.md` is included because `markdown-affordance.mjs` republishes each docs
 * page's content at `<route>.md` and rolls the lot into `llms.txt`. The install
 * line ships in `docs/quickstart.md` as well as in the HTML, and a scan that
 * only knew about `index.html` would report one page while two shipped.
 */
function published(dir = DIST, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) published(full, out);
    else if (entry === 'index.html' || entry.endsWith('.md') || entry === 'llms.txt') {
      out.push(full);
    }
  }
  return out;
}
const built = published();
const htmlPages = built.filter((f) => f.endsWith('index.html'));
if (htmlPages.length === 0) {
  console.error('assert-release-ready: dist/ has no pages, so every check would pass vacuously.');
  process.exit(1);
}

/** `dist/products/verify/index.html` reads back as `/products/verify`. */
const route = (file) => {
  if (file.endsWith('index.html')) {
    const rel = relative(DIST, dirname(file)).replaceAll('\\', '/');
    return rel === '' ? '/' : `/${rel}`;
  }
  return `/${relative(DIST, file).replaceAll('\\', '/')}`;
};

const text = (html) =>
  html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');

/** Read once. Every check reads the same bytes rather than re-walking dist. */
const files = built.map((file) => {
  const raw = readFileSync(file, 'utf8');
  return { file, route: route(file), raw, copy: file.endsWith('index.html') ? text(raw) : raw };
});

/* ── the checks ──────────────────────────────────────────────────────────── */

/**
 * A check is `waivable` when it reports a sentence that is TRUE AT LAUNCH and
 * merely early. It is not waivable when it reports a mistake, which no decision
 * about timing can make correct.
 */
const older = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const at = x.findIndex((n, i) => n !== y[i]);
  return at !== -1 && x[at] < y[at];
};
/** Modules whose code first ships in a release this repository has not cut. */
const modulesSrc = readFileSync(join(SITE, 'src', 'lib', 'product', 'modules.ts'), 'utf8');
const AHEAD = [...modulesSrc.matchAll(/entry: '(@payvol\/[a-z-]+)[^']*',[^}]*?since: '([\d.]+)'/g)]
  .map(([, name, since]) => ({ name, since }))
  .filter(({ name, since }) =>
    older(WORKSPACE_PACKAGES.find((p) => p.name === name)?.version ?? '0.0.0', since),
  )
  .map(({ name, since }) => `${name} ${since}`);

const CHECKS = [
  {
    id: 'module-ahead-of-package',
    waivable: false,
    applies: () => true,
    what: 'A module page shows calls that the package on npm does not have yet.',
    find: () => AHEAD,
    because:
      'a module in modules.ts names a `since` newer than its package. Release the package first',
  },
  {
    id: 'modules-available',
    waivable: true,
    applies: () => !packagesPublished,
    what: 'A module is marked "Available", which tells a visitor they can install it today.',
    find: () =>
      files
        .filter((f) => f.file.endsWith('index.html') && />\s*Available\s*</.test(f.raw))
        .map((f) => f.route),
    because: 'RELEASE.packagesPublished is false',
  },
  {
    id: 'install-command',
    waivable: true,
    applies: () => !packagesPublished,
    what: 'An install command names a workspace package that is not on the registry.',
    find: () =>
      files
        .filter((f) =>
          PACKAGE_NAMES.some((name) =>
            new RegExp(`(?:npm i(?:nstall)?|pnpm add|yarn add)[^\\n<]*${name}`).test(f.copy),
          ),
        )
        .map((f) => f.route),
    because: 'RELEASE.packagesPublished is false',
  },
  {
    id: 'npm-link',
    waivable: true,
    applies: () => !packagesPublished,
    what: 'A link points at an npm package page that would 404.',
    find: () =>
      files
        .filter((f) => /https:\/\/(?:www\.)?npmjs\.com\/package\/@payvol\//.test(f.raw))
        .map((f) => f.route),
    because: 'RELEASE.packagesPublished is false',
  },
  {
    id: 'open-source-claim',
    waivable: true,
    applies: () => !repositoryPublic,
    what: 'The site asserts open source without an "at launch" qualifier.',
    find: () => files.filter((f) => f.copy.includes(OPEN_SOURCE_CLAIM)).map((f) => f.route),
    because: 'RELEASE.repositoryPublic is false',
  },
  {
    id: 'github-link',
    waivable: true,
    applies: () => !repositoryPublic,
    what: 'A link points at the repository, which returns 404 to a signed-out visitor.',
    find: () =>
      files.filter((f) => /https:\/\/github\.com\/cayvox\//i.test(f.raw)).map((f) => f.route),
    because: 'RELEASE.repositoryPublic is false',
  },
  {
    /*
     * NOT WAIVABLE, and this is the check the whole file rests on.
     *
     * `repositoryPublic` has no local fact to check against and is an operator
     * assertion. `packagesPublished` does: the workspace version. An operator
     * who sets the flag early is caught here, and no launch decision can waive
     * it, because it reports a mistake rather than a timing choice.
     */
    id: 'flag-contradicts-workspace',
    waivable: false,
    applies: () => packagesPublished,
    what: 'RELEASE.packagesPublished is true but the workspace still says 0.0.0.',
    find: () =>
      WORKSPACE_PACKAGES.filter((p) => p.version === '0.0.0').map(
        (p) => `${p.name} is still ${p.version}`,
      ),
    because: 'publish first, then set the flag',
  },
];

const evaluated = CHECKS.map((check) => {
  const hits = check.applies() ? check.find() : [];
  return { ...check, hits };
});

const refusals = evaluated.filter((c) => c.hits.length > 0 && !(c.waivable && launchAhead));
const exceptions = evaluated.filter((c) => c.hits.length > 0 && c.waivable && launchAhead);

/* ── report ──────────────────────────────────────────────────────────────── */

console.log('assert-release-ready');
console.log(`  packagesPublished : ${packagesPublished}`);
console.log(`  repositoryPublic  : ${repositoryPublic}`);
console.log(
  `  files scanned     : ${files.length} (${htmlPages.length} pages, plus .md and llms.txt)`,
);
for (const c of evaluated) {
  const state = c.hits.length === 0 ? 'clear' : c.waivable && launchAhead ? 'WAIVED' : 'REFUSES';
  console.log(`  ${c.id.padEnd(26)}: ${String(c.hits.length).padStart(2)} hit(s)  ${state}`);
}

if (launchAhead) {
  console.log(
    `\n  PAYVOL_LAUNCH_AHEAD_OF_REPO=1 is set (${EXCEPTION_ADR}, the maintainer's decision).`,
  );
  if (exceptions.length === 0) {
    /*
     * The flag outliving its reason is the failure mode that turns an exception
     * into the default. Say so loudly, but do not fail: a build refusing
     * because everything is FINE would be its own kind of absurd.
     */
    console.log('  Nothing needed waiving on this build. Remove the flag from the publish');
    console.log('  command, and delete this exception when the launch is done.');
  } else {
    console.log('  The site is shipping ahead of the packages and the repository. Waived:\n');
    exceptions.forEach((c, i) => {
      console.log(`    ${i + 1}. ${c.what}`);
      console.log(`       ${c.because}`);
      console.log(`       on: ${c.hits.join(', ')}\n`);
    });
    console.log('  Each of these is false until the repository is public, which is no longer');
    console.log('  a window of minutes. It is a recorded decision rather than an oversight,');
    console.log('  and it ends by flipping the repository, not by keeping the flag set.');
  }
}

if (refusals.length > 0) {
  console.error(`\nRELEASE REFUSED. ${refusals.length} reason(s):\n`);
  refusals.forEach((c, i) => {
    console.error(`  ${i + 1}. ${c.what}`);
    console.error(`     ${c.because}`);
    console.error(`     on: ${c.hits.join(', ')}`);
    if (c.waivable) {
      console.error(`     waivable for a launch-ahead release (${EXCEPTION_ADR}).`);
    } else {
      console.error('     NOT waivable. This reports a mistake, not a timing choice.');
    }
    console.error('');
  });
  console.error('  Set the flags in site/src/lib/product/release.ts once each is actually true.');
  process.exit(1);
}

console.log('\n  release ready.');
