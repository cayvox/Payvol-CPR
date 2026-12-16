/**
 * Assert that the app ships exactly the routes it says it does.
 *
 * WHAT THIS REPLACED. It used to assert that a production build shipped none of
 * the six routes gated behind `PAYVOL_APP_DEV=1`. ADR-0052 deleted those routes
 * and the flag together, so that check has no subject any more. Deleting the
 * script with them would have been the wrong move: the property worth keeping
 * is not "the flag works", it is "the app ships what its navigation promises
 * and nothing else", and that is now checkable directly.
 *
 * TWO FAILURES IT CATCHES, and both have happened in this repository:
 *
 *  - A PHANTOM. A route reachable by URL that nothing links to. `/app/console`,
 *    `/app/observe` and `/app/reconcile` were exactly this before ADR-0052:
 *    they shipped, and after the navigation was reshaped nobody could find them.
 *  - A BROKEN PROMISE. A tab pointing at a route that is not built. The `soon`
 *    entries are the honest form of a thing that does not exist yet; a link is
 *    not.
 *
 * It reads `dist` rather than the source, for the same reason
 * `assert-release-ready.mjs` does: a page can ship something its source does not
 * obviously say.
 *
 *   pnpm --filter payvol-site build:dev
 *   node scripts/assert-app-routes.mjs
 */
import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(SITE, 'dist');
const NAV = join(SITE, 'src', 'lib', 'app', 'nav.ts');

/**
 * The routes the navigation promises, read out of `nav.ts` rather than typed
 * here. Typing them would make this a second list to keep in step, and the
 * whole point is that there is one.
 */
function promisedRoutes() {
  const src = readFileSync(NAV, 'utf8');
  return [...src.matchAll(/href:\s*'(\/app\/[a-z-]+)'/g)].map((m) => m[1]);
}

/**
 * Routes that were deleted and must not come back without a decision.
 *
 * Named individually rather than derived, because the point of the list is that
 * re-adding one of these is a thing somebody should have to argue for.
 */
const DELETED = [
  '/app/system',
  '/app/shell',
  '/app/overview',
  '/app/requests',
  '/app/activity',
  '/app/reconciliation',
  '/app/console',
  '/app/observe',
  '/app/reconcile',
  '/app/create',
];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

if (!existsSync(DIST)) {
  console.error('assert-app-routes: no dist/. Run the build first.');
  process.exit(1);
}

const files = walk(DIST).map((f) => relative(DIST, f));

/* A verification that cannot fail is worse than none, and both of these would
   pass happily against an empty dist or an empty list. See site/README. */
if (files.length === 0) {
  console.error(`assert-app-routes: FAIL. ${DIST} is empty, so this check asserted nothing.`);
  process.exit(1);
}
const promised = promisedRoutes();
if (promised.length === 0) {
  console.error('assert-app-routes: FAIL. nav.ts yielded no routes, so nothing was checked.');
  process.exit(1);
}

const built = new Set(
  files
    .filter((rel) => rel.startsWith('app/') && rel.endsWith('index.html'))
    .map((rel) => `/${rel.replace(/\/index\.html$/, '')}`),
);

const problems = [];

for (const route of promised) {
  if (!built.has(route)) problems.push(`the navigation links ${route}, and dist has no such page`);
}

for (const route of DELETED) {
  if (built.has(route)) {
    problems.push(`${route} was deleted by ADR-0052 and is in dist again`);
  }
}

/* Every app page that ships must be reachable from the navigation. `/app`
   itself is the redirect to the first action, so it is expected and named. */
const allowed = new Set([...promised, '/app']);
for (const route of built) {
  if (!allowed.has(route)) {
    problems.push(`${route} ships but nothing in the navigation points at it: a phantom route`);
  }
}

if (problems.length > 0) {
  console.error(`assert-app-routes: FAIL.\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

/* ---------------------------------------------------------------------------
 * Every internal link in the built output resolves.
 *
 * WHY THIS IS HERE AND NOT SOMEWHERE TIDIER. The route checks above compare the
 * navigation against `dist`, in both directions, and they passed while
 * `/products/observe` and `/products/reconcile` each shipped a PRIMARY call to
 * action pointing at a route ADR-0052 had deleted. "Read the adapter contract"
 * and "Read the rules" both answered 404.
 *
 * They survived a repoint pass because that pass searched for `href="/app/..."`
 * and these are written `primary={{ href: '/app/observe' }}`, an object prop on
 * a component. A grep over source finds the syntax it was told about. The built
 * output has only one syntax, and this reads that instead.
 *
 * site/README states the rule this enforces: every href resolves. It was a rule
 * nothing checked.
 * ------------------------------------------------------------------------- */

const pages = files.filter((f) => f.endsWith('.html'));
if (pages.length === 0) {
  console.error('assert-app-routes: FAIL. dist has no html, so the link check asserted nothing.');
  process.exit(1);
}

/** Does this absolute path exist in dist, as a page or as a file? */
function resolves(target) {
  const clean = target.split('#')[0].split('?')[0].replace(/\/$/, '');
  if (clean === '') return true;
  const rel = clean.replace(/^\//, '');
  return (
    existsSync(join(DIST, rel, 'index.html')) ||
    existsSync(join(DIST, `${rel}.html`)) ||
    existsSync(join(DIST, rel))
  );
}

const broken = [];
let checked = 0;
for (const page of pages) {
  const html = readFileSync(join(DIST, page), 'utf8');
  for (const m of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    const target = m[1];
    if (target.startsWith('//')) continue;
    checked += 1;
    if (!resolves(target)) broken.push(`${page} links ${target}, which is not in dist`);
  }
}
/* A matcher that finds nothing would pass silently, which is the failure this
   file already guards against twice above. */
if (checked === 0) {
  console.error('assert-app-routes: FAIL. no internal links found, so nothing was checked.');
  process.exit(1);
}
if (broken.length > 0) {
  const unique = [...new Set(broken)];
  console.error(`assert-app-routes: FAIL.\n  ${unique.join('\n  ')}`);
  process.exit(1);
}

console.log(
  `assert-app-routes: ok (${built.size} app routes in dist, ${promised.length} promised by the ` +
    `navigation, ${DELETED.length} deleted routes absent, ${checked} internal links across ` +
    `${pages.length} pages all resolve)`,
);
