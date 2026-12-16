/**
 * Delete build assets that no published page references.
 *
 * A holding build still EMITS the landing's client bundle, because
 * `index.astro` imports both layouts and Astro bundles the scripts of every
 * component it can see, rendered or not. The holding page does not load it,
 * so there is no double-initialisation bug, but publishing it would put the
 * whole landing's client logic on a server whose entire point is to reveal
 * nothing. This removes anything unreachable from the emitted HTML.
 *
 * Safe by construction: it only deletes files under `_astro/` that appear in
 * no HTML file, and it prints what it removed.
 */
import { readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(site, 'dist') + '/';

/*
 * Read the verification filename from its single source rather than repeating
 * it, the same way `seo-files.mjs` reads `routes.ts` and `assert-release-ready`
 * reads `release.ts`. A `.mjs` build script cannot import the `.ts` module, and
 * a second copy of the name is a copy that can drift.
 */
const googleVerification = /GOOGLE_VERIFICATION_FILE = '([^']+)'/.exec(
  await readFile(join(site, 'src', 'lib', 'seo', 'google-verification.ts'), 'utf8'),
)?.[1];
if (!googleVerification) {
  console.error('prune: could not read GOOGLE_VERIFICATION_FILE from src/lib/seo.');
  process.exit(1);
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else out.push(path);
  }
  return out;
}

// A holding build publishes ONE page and nothing else. Anything else in dist
// is reachable by URL even when nothing links to it, and some of it is not
// neutral: /app is the playground scaffold, and social/og-template.png carries
// the positioning line as pixels. A curtain that can be walked around is not a
// curtain.
if (process.env.PAYVOL_HOLDING === '1') {
  for (const page of (await walk(dist)).filter((f) => f.endsWith('.html'))) {
    const rel = page.replace(dist, '');
    if (rel === 'index.html') continue;
    /*
     * The Google verification file SURVIVES the curtain. Google refetches it
     * and revokes the property when it stops matching, so a holding build that
     * dropped it would quietly un-verify the domain. It reveals nothing: its
     * body is the filename Google already knows.
     */
    if (rel === googleVerification) {
      console.log(`prune: kept ${rel} (Search Console refetches it; dropping it un-verifies)`);
      continue;
    }
    /*
     * A page at the dist ROOT has no directory of its own to remove, and
     * trimming its filename leaves `dist/` itself. Deleting THAT deletes the
     * whole build, which is exactly what happened the first time a non-index
     * `.html` was added at the root: the holding build emptied `dist` and then
     * crashed on the next read. Remove the file; never the root.
     */
    await rm(rel.includes('/') ? page.replace(/[^/]+$/, '') : page, {
      recursive: true,
      force: true,
    });
    console.log(`prune: removed page ${rel}`);
  }
  await rm(join(dist, 'social'), { recursive: true, force: true });
  console.log('prune: removed social/ (og and banner images carry the positioning copy)');
}

const files = await walk(dist);
const html = files.filter((f) => f.endsWith('.html'));
const assets = files.filter((f) => f.includes('/_astro/'));

let referenced = '';
for (const page of html) referenced += await readFile(page, 'utf8');
// CSS can reference other assets (fonts, images), so keep following the chain.
let changed = true;
const kept = new Set();
while (changed) {
  changed = false;
  for (const asset of assets) {
    if (kept.has(asset)) continue;
    const name = asset.split('/').pop();
    if (referenced.includes(name)) {
      kept.add(asset);
      referenced += await readFile(asset, 'utf8').catch(() => '');
      changed = true;
    }
  }
}

const orphans = assets.filter((a) => !kept.has(a));
for (const orphan of orphans) await rm(orphan);

console.log(
  orphans.length === 0
    ? 'prune: nothing unreferenced'
    : `prune: removed ${orphans.length} unreferenced asset(s)\n  ${orphans
        .map((o) => o.split('/').pop())
        .join('\n  ')}`,
);
