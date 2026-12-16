/**
 * What the live robots.txt says that our source did not write, on every form a
 * crawler can ask for.
 *
 * WHY THIS EXISTS. `seo-files.mjs` emits a robots.txt with no `Disallow` at
 * all. For a while the live file disallowed nine AI crawlers anyway, because
 * Cloudflare prepended a managed block that this repository neither writes nor
 * sees, and the source's comment said "Nothing is disallowed": true of the file,
 * false of the site. An outside audit measured it (September 2026, SEO-02).
 *
 * WHAT IS EXPECTED NOW, measured 2026-09-14. After the zone setting changed from
 * "instruct AI bots to not scrape" to "Content Signals Policy":
 *
 *   https://payvol.xyz/robots.txt       200, byte-identical to our source
 *   https://www.payvol.xyz/robots.txt   200, byte-identical to our source
 *   http://payvol.xyz/robots.txt        301 to the https apex, then as above
 *   http://www.payvol.xyz/robots.txt    301 to https www, then as above
 *
 * No `Disallow`, no `Content-Signal`, and our `Sitemap:` line on all four. Any
 * of that changing is the edge rewriting the file again.
 *
 * WHY ALL FOUR FORMS. A robots.txt is only valid for its own protocol and host,
 * and on 2026-09-13 the www and http forms served Cloudflare's block ALONE,
 * without our file and without the Sitemap line, while the apex looked fine.
 * Checking one form is how that went unseen.
 *
 * DIRECTIVES AND COMMENTS ARE COMPARED SEPARATELY. A comment edited here reaches
 * the live file only at the next publish, so a comment difference usually means
 * "not yet published". A directive difference is what a crawler obeys.
 *
 * IT REPORTS, IT DOES NOT FAIL. What the edge does to robots.txt is a Cloudflare
 * setting, and only the maintainer decides the policy. Exiting non-zero would let a
 * legitimate configuration break a build; the point is that a change is never
 * unnoticed.
 *
 *   node scripts/robots-drift.mjs                       # the four payvol.xyz forms
 *   ROBOTS_URLS="https://… https://…" node scripts/robots-drift.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL = join(SITE, 'dist', 'robots.txt');
const FORMS = (
  process.env.ROBOTS_URLS ??
  [
    'https://payvol.xyz/robots.txt',
    'https://www.payvol.xyz/robots.txt',
    'http://payvol.xyz/robots.txt',
    'http://www.payvol.xyz/robots.txt',
  ].join(' ')
)
  .split(/\s+/)
  .filter(Boolean);

/** Google follows at least five redirect hops for robots.txt; so does this. */
const MAX_HOPS = 5;

const lines = (text) => text.split('\n').map((l) => l.trim());
const directives = (text) => lines(text).filter((l) => l !== '' && !l.startsWith('#'));
const comments = (text) => lines(text).filter((l) => l.startsWith('#'));

/** Every `Disallow:` path, keyed by the user-agent block it sits in. */
function disallows(text) {
  const out = [];
  let agent = '*';
  for (const line of lines(text)) {
    const ua = /^user-agent:\s*(.+)$/i.exec(line);
    if (ua) {
      agent = ua[1].trim();
      continue;
    }
    const d = /^disallow:\s*(.*)$/i.exec(line);
    if (d && d[1].trim() !== '') out.push(`${agent} -> ${d[1].trim()}`);
  }
  return out;
}

/** Lines in `a` that `b` does not have, as multisets, so a duplicate still counts. */
function added(a, b) {
  const pool = new Map();
  for (const l of b) pool.set(l, (pool.get(l) ?? 0) + 1);
  const out = [];
  for (const l of a) {
    const n = pool.get(l) ?? 0;
    if (n > 0) pool.set(l, n - 1);
    else out.push(l);
  }
  return out;
}

/** Fetch without following, so each hop is reported rather than hidden. */
async function resolve(url) {
  const hops = [];
  let current = url;
  for (let i = 0; i <= MAX_HOPS; i += 1) {
    const response = await fetch(current, { redirect: 'manual' });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      hops.push(`${response.status} -> ${location}`);
      current = new URL(location, current).toString();
      continue;
    }
    return {
      hops,
      status: response.status,
      cache: response.headers.get('cf-cache-status'),
      body: await response.text(),
    };
  }
  return { hops, status: 'too many redirects', cache: null, body: '' };
}

if (!existsSync(LOCAL)) {
  console.error('robots-drift: no dist/robots.txt. Build first, so there is a source to compare.');
  process.exit(1);
}
const ours = readFileSync(LOCAL, 'utf8');
const oursDisallows = new Set(disallows(ours));
let edgeRewrites = 0;

for (const form of FORMS) {
  let got;
  try {
    got = await resolve(form);
  } catch (error) {
    // Offline is not drift. Say which it is rather than reporting a clean diff.
    console.log(`robots-drift: could not fetch ${form} (${String(error)}). Nothing compared.`);
    continue;
  }

  const live = got.body;
  const extraDirectives = added(directives(live), directives(ours));
  const missingDirectives = added(directives(ours), directives(live));
  const extraComments = added(comments(live), comments(ours));
  const missingComments = added(comments(ours), comments(live));
  const extraDisallows = disallows(live).filter((d) => !oursDisallows.has(d));
  const signals = directives(live).filter((l) => /^content-signal:/i.test(l));
  const sitemap = directives(live).filter((l) => /^sitemap:/i.test(l));

  console.log(`\nrobots-drift: ${form}`);
  for (const hop of got.hops) console.log(`  redirect            : ${hop}`);
  console.log(
    `  final status        : ${got.status}${got.cache ? ` (cf-cache-status ${got.cache})` : ''}`,
  );
  if (live === ours) {
    console.log('  body                : byte-identical to our source');
  } else {
    console.log(
      `  directives          : ${extraDirectives.length} added, ${missingDirectives.length} missing`,
    );
    console.log(
      `  comments            : ${extraComments.length} added, ${missingComments.length} missing` +
        (extraDirectives.length === 0 && missingDirectives.length === 0
          ? '  (directives match: usually an unpublished comment edit)'
          : ''),
    );
  }
  console.log(`  Sitemap line        : ${sitemap.length > 0 ? sitemap.join(' | ') : 'ABSENT'}`);
  if (signals.length > 0) {
    console.log(`  Content-Signal      : ${signals.join(' | ')}`);
    console.log('                        (a robots body directive, not an HTTP header)');
  }
  if (extraDisallows.length > 0) {
    console.log(`  ADDED BY THE EDGE, not by this repository (${extraDisallows.length}):`);
    for (const d of extraDisallows) console.log(`    ${d}`);
  }
  if (extraDirectives.length > 0 || missingDirectives.length > 0 || sitemap.length === 0) {
    edgeRewrites += 1;
    for (const d of extraDirectives) console.log(`    + ${d}`);
    for (const d of missingDirectives) console.log(`    - ${d}`);
  }
}

console.log(
  edgeRewrites === 0
    ? '\nrobots-drift: every form serves our directives and our Sitemap line.'
    : `\nrobots-drift: ${edgeRewrites} form(s) differ in what a crawler obeys. This is a Cloudflare\n` +
        '  robots setting or a publish that has not happened. It is reported, not failed:\n' +
        '  changing the setting is a panel operation, and only the maintainer decides the policy.',
);
