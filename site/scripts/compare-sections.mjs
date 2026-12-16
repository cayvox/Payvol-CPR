/**
 * Compare two built pages section by section.
 *
 * Written for the move of the landing to /products/request, where the
 * acceptance criterion is that the new route renders what `/` rendered before
 * the move. A whole-file diff cannot answer that: the two pages legitimately
 * differ in <title>, <meta name="description">, <link rel="canonical">, the
 * header's active state, and Astro's own asset hashes. What has to be identical
 * is the eight <section> bodies.
 *
 * So this extracts every top-level <section> from both files, hashes it, and
 * reports per section. Anything that moved shows up as a hash mismatch with the
 * first differing line, rather than as 274kB of noise.
 *
 * IT COMPARES BY POSITION, NOT BY id, AND THAT IS THE FIX FOR A REAL DEFECT.
 * The first version keyed a Map by the section's id and skipped any section that
 * had none. Measured on main at 82faf34 the landing has ELEVEN top-level
 * sections: five carry no id, and id="features" appears three times because
 * FeatureGrid hardcodes it and the landing mounts that component three times.
 * So the Map collapsed three sections into one and dropped five, and the guard
 * compared FOUR of eleven while reporting a pass. It cleared its own non-empty
 * check the whole time, which is the exact shape site/README warns about: a
 * verification that cannot fail is worse than none.
 *
 * Comparing by document position cannot go blind. Every top-level section is
 * compared, an id is a LABEL rather than a key, and a section inserted or
 * removed shows up as a count mismatch that stops the run instead of silently
 * shifting what is compared against what.
 *
 *   node scripts/compare-sections.mjs <baseline.html> <candidate.html> [--tokens]
 *
 * Exit 0 when every section present in both files matches. Exit 1 otherwise,
 * including when a section is missing from one side, because a section that
 * vanished is the failure this is looking for.
 *
 * --tokens changes what a difference means. Porting a section into a component
 * moves whitespace around (a slot renders differently from inline markup) and
 * rewrites source comments, neither of which changes what a reader sees. With
 * --tokens the comparison strips HTML comments, collapses whitespace, splits on
 * tag boundaries, and reports the differing TAG POSITIONS. That answers the
 * question a port actually raises: did anything structural move, or is this the
 * copy I meant to change? Equal token counts with a handful of differing
 * positions is the shape of a clean port.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const byTokens = args.includes('--tokens');
const [basePath, candPath] = args.filter((a) => !a.startsWith('--'));
if (!basePath || !candPath) {
  console.error(
    'usage: node scripts/compare-sections.mjs <baseline.html> <candidate.html> [--tokens]',
  );
  process.exit(2);
}

/** Source commentary and slot whitespace are not output a reader can see. */
const normalise = (s) =>
  s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s+/g, ' ')
    .replace(/>\s+</g, '><')
    .trim();

/** Split on tag boundaries so a difference is reported as a tag, not a byte. */
const tokens = (s) => normalise(s).split(/(?=<)/);

/**
 * Pull out every `<section id="...">` with its full body, by walking the tag
 * stream and tracking depth. A regex cannot do this: the sections nest other
 * `<section>` elements and a lazy match would stop at the first `</section>`.
 */
function sections(html) {
  const out = [];
  const tag = /<\/?section\b[^>]*>/gi;
  let depth = 0;
  let start = -1;
  let openTag = '';
  let t;
  while ((t = tag.exec(html)) !== null) {
    if (t[0].startsWith('</')) {
      depth -= 1;
      /* Depth back to zero closes a TOP-LEVEL section. Nested ones are part of
         their parent's body and are never emitted separately. */
      if (depth === 0 && start >= 0) {
        const idMatch = /\bid="([^"]+)"/i.exec(openTag);
        out.push({
          id: idMatch ? idMatch[1] : null,
          body: html.slice(start, t.index + t[0].length),
        });
        start = -1;
      }
      continue;
    }
    if (depth === 0) {
      start = t.index;
      openTag = t[0];
    }
    depth += 1;
  }
  return out;
}

/** How a section is named in the report: its id, or its position when it has none. */
const label = (s, i) => (s.id === null ? `#${i + 1} (no id)` : `#${i + 1} ${s.id}`);

/** Duplicate ids are invalid HTML and are what made the id-keyed version go blind. */
function duplicateIds(list) {
  const seen = new Map();
  for (const s of list) if (s.id) seen.set(s.id, (seen.get(s.id) ?? 0) + 1);
  return [...seen].filter(([, n]) => n > 1);
}

const digest = (s) => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16);

const base = sections(readFileSync(basePath, 'utf8'));
const cand = sections(readFileSync(candPath, 'utf8'));

if (base.length === 0) {
  console.error(
    `compare-sections: FAIL. ${basePath} yielded no sections, so this asserted nothing.`,
  );
  process.exit(1);
}

let bad = 0;

console.log(`baseline  ${basePath} (${base.length} top-level sections)`);
console.log(`candidate ${candPath} (${cand.length} top-level sections)\n`);

for (const [where, list] of [
  ['baseline', base],
  ['candidate', cand],
]) {
  for (const [id, n] of duplicateIds(list)) {
    console.log(`  WARN     id="${id}" appears ${n} times in the ${where}: invalid HTML`);
  }
}

/* A count mismatch is reported and then compared anyway, position by position,
   because seeing WHERE the two sides diverge is what identifies the inserted or
   removed section. */
if (base.length !== cand.length) {
  console.log(
    `  COUNT    baseline has ${base.length} top-level sections, candidate has ${cand.length}`,
  );
  bad += 1;
}

const pairs = Math.max(base.length, cand.length);
for (let i = 0; i < pairs; i += 1) {
  const sa = base[i];
  const sb = cand[i];
  const name = (sa ? label(sa, i) : label(sb, i)).padEnd(18);
  if (sa === undefined || sb === undefined) {
    console.log(
      `  MISSING  ${name} ${sa === undefined ? 'absent from baseline' : 'absent from candidate'}`,
    );
    bad += 1;
    continue;
  }
  if (sa.id !== sb.id) {
    console.log(`  RENAMED  ${name} id ${sa.id ?? '(none)'} -> ${sb.id ?? '(none)'}`);
    bad += 1;
  }
  const a = sa.body;
  const b = sb.body;
  const da = digest(a);
  const db = digest(b);
  if (da === db) {
    console.log(`  same     ${name} ${da}  ${a.length} bytes`);
    continue;
  }
  if (byTokens && normalise(a) === normalise(b)) {
    // Byte-different, structurally identical: only comments and whitespace moved.
    console.log(`  same*    ${name} identical after comments and whitespace`);
    continue;
  }

  bad += 1;
  console.log(`  DIFFERS  ${name} ${da} -> ${db}  ${a.length} -> ${b.length} bytes`);

  if (byTokens) {
    const ta = tokens(a);
    const tb = tokens(b);
    console.log(`             ${ta.length} tags in baseline, ${tb.length} in candidate`);
    let shown = 0;
    for (let t = 0; t < Math.max(ta.length, tb.length) && shown < 8; t += 1) {
      if (ta[t] === tb[t]) continue;
      shown += 1;
      console.log(`             [${shown}] baseline : ${(ta[t] ?? '(end)').slice(0, 150)}`);
      console.log(`                 candidate: ${(tb[t] ?? '(end)').slice(0, 150)}`);
    }
    console.log(`             ${shown} differing tag position(s) shown`);
    continue;
  }

  const la = a.split('\n');
  const lb = b.split('\n');
  for (let n = 0; n < Math.max(la.length, lb.length); n += 1) {
    if (la[n] !== lb[n]) {
      console.log(`             first difference at line ${n + 1} of the section`);
      console.log(`             baseline : ${(la[n] ?? '(end of section)').trim().slice(0, 160)}`);
      console.log(`             candidate: ${(lb[n] ?? '(end of section)').trim().slice(0, 160)}`);
      break;
    }
  }
}

console.log(
  `\n${bad === 0 ? 'PASS' : 'FAIL'}: ${pairs - bad}/${pairs} top-level sections identical` +
    `, ${base.length} compared in the baseline`,
);
process.exit(bad === 0 ? 0 : 1);
