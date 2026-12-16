/**
 * Copy the brand kit's runtime assets into site/public.
 *
 * The kit at /brand is the design source of truth and is never edited or
 * restyled here. This script only relocates files and converts fonts to woff2
 * (a format conversion, not a redraw). Running it is idempotent, and it is
 * wired into `dev` and `build` so the site can never drift from the kit.
 *
 * Fonts: kit v1.2 delivers woff2 directly, so they are COPIED from the kit like
 * every other asset here rather than kept as a hand-maintained parallel set in
 * public/fonts. A new face in the kit therefore reaches the site by running the
 * build, which is how it should always have worked.
 *
 * It did not. Until this change the check read the kit's `.ttf` files and
 * verified a committed woff2 existed for each. Kit v1.2 ships no ttf, so the
 * loop ran over an empty list and asserted nothing: the build printed
 * "8 woff2 fonts verified against 0 kit ttf files" and passed. A ninth face
 * (JetBrains Mono Bold) was added to the kit and the site did not see it. A
 * verification that cannot fail is worse than none, because it reports success.
 * The count is now asserted against the kit's own delivered set.
 */

import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = join(HERE, '..');
const BRAND = join(SITE, '..', 'brand');
const PUBLIC = join(SITE, 'public');

function fail(message) {
  console.error(`sync-brand: ${message}`);
  process.exit(1);
}

if (!existsSync(BRAND)) fail('brand/ not found; the kit must be ingested first');

// 1. favicon set and webmanifest, verbatim from the kit
mkdirSync(PUBLIC, { recursive: true });
for (const file of readdirSync(join(BRAND, 'favicon'))) {
  cpSync(join(BRAND, 'favicon', file), join(PUBLIC, file));
}

// 2. logo svgs the site references, verbatim
mkdirSync(join(PUBLIC, 'logo'), { recursive: true });
cpSync(join(BRAND, 'logo', 'svg'), join(PUBLIC, 'logo'), { recursive: true });

// 3. social assets for OG and sharing
mkdirSync(join(PUBLIC, 'social'), { recursive: true });
cpSync(join(BRAND, 'social'), join(PUBLIC, 'social'), { recursive: true });

// 4. fonts: copy the kit's delivered woff2 set, then assert it arrived whole
const kitFontDir = join(BRAND, 'type', 'fonts');
const kitFonts = readdirSync(kitFontDir).filter((f) => f.endsWith('.woff2'));
if (kitFonts.length === 0) {
  fail(
    `no woff2 faces in ${kitFontDir}; the kit must deliver them (see brand/type/fonts/FONTS.md)`,
  );
}

const fontDir = join(PUBLIC, 'fonts');
mkdirSync(fontDir, { recursive: true });
for (const face of kitFonts) cpSync(join(kitFontDir, face), join(fontDir, face));
// The SIL OFL 1.1 asks that each copy of the fonts carry the licence, so the
// licence texts travel with the faces into public/fonts.
const licences = readdirSync(kitFontDir).filter((f) => /^OFL-.*\.txt$/.test(f));
if (licences.length === 0) fail(`no OFL licence text in ${kitFontDir}`);
for (const text of licences) cpSync(join(kitFontDir, text), join(fontDir, text));

const published = readdirSync(fontDir).filter((f) => f.endsWith('.woff2'));
const missing = kitFonts.filter((face) => !published.includes(face));
if (missing.length) fail(`font copy incomplete, missing: ${missing.join(', ')}`);

// A face in public/ that the kit does not deliver is a leftover from an older
// kit revision. It would still be served, and worse, still be a face a
// stylesheet could reference, so it is named rather than silently tolerated.
const orphans = published.filter((face) => !kitFonts.includes(face));
if (orphans.length) {
  fail(
    `public/fonts holds ${orphans.length} face(s) the kit does not deliver: ` +
      `${orphans.join(', ')}. Delete them, or add them to the kit.`,
  );
}

const fontBytes = kitFonts.reduce((sum, f) => sum + statSync(join(kitFontDir, f)).size, 0);

console.log(
  `sync-brand: ok (favicon, logos, social copied; ${published.length} woff2 faces copied ` +
    `from the kit, ${fontBytes} bytes, none missing and none orphaned)`,
);
