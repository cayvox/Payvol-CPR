/**
 * Build the review kit: contact sheet, copy deck, cross-checks.
 *
 * MOVED HERE FROM review/, which is gitignored. It sat there because the pass
 * that wrote it was allowed only one source change, and the cost was that the
 * review kit could not be regenerated from a clean checkout. That was the first
 * open question the kit itself raised, and it is now settled: the generator is
 * source, tracked with everything else, and runs as `pnpm --filter payvol-site
 * review`.
 *
 *   node site/scripts/build-review-kit.mjs
 *
 * Reads `site/dist` (the built output, so what is reviewed is what ships) and
 * `review/shots/manifest.json`. Writes index.html, COPY.md, CHECKS.md, README.md.
 *
 * IT FINDS AND LISTS. It changes no page, no copy and no component. Everything
 * it disagrees with goes in CHECKS.md for the operator to decide.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const REPO = join(SCRIPTS, '..', '..');
const REVIEW = join(REPO, 'review');
const DIST = join(REPO, 'site', 'dist');
const SRC = join(REPO, 'site', 'src');
const SHOTS = join(REVIEW, 'shots');

if (!existsSync(DIST)) {
  console.error('build-kit: no site/dist. Build first.');
  process.exit(2);
}

const manifest = existsSync(join(SHOTS, 'manifest.json'))
  ? JSON.parse(readFileSync(join(SHOTS, 'manifest.json'), 'utf8'))
  : { routes: [], states: [], skipped: [] };

/* ------------------------------------------------------------------ helpers */

const slug = (r) => (r === '/' ? 'home' : r.replace(/^\//, '').replace(/\//g, '-'));

function routesFromDist() {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir)) {
      const full = join(dir, e);
      if (statSync(full).isDirectory()) walk(full);
      else if (e === 'index.html') {
        const rel = relative(DIST, dirname(full));
        out.push(rel === '' ? '/' : `/${rel}`);
      }
    }
  };
  walk(DIST);
  return out.sort();
}

const ROUTES = routesFromDist();
const htmlOf = (route) =>
  readFileSync(join(DIST, route === '/' ? '' : route, 'index.html'), 'utf8');

/** Strip script and style bodies: neither is copy a reader sees. */
function visible(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
}

const text = (s) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&middot;/g, '.')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/\s+/g, ' ')
    .trim();

/* --------------------------------------------------------- what a page says */

function headingsOf(html) {
  const out = [];
  for (const m of visible(html).matchAll(/<(h[1-4])\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const t = text(m[2]);
    if (t) out.push({ level: Number(m[1][1]), text: t });
  }
  return out;
}

/**
 * Every citation the page rendered, as {value, file, path}.
 *
 * EvidenceRow prints the file and the path next to the value, so a citation is
 * recoverable from the built output rather than having to be inferred. That is
 * what makes the `derived` column exact instead of a guess.
 */
function citationsOf(html) {
  const out = [];
  const section = visible(html).match(/<section id="evidence"[\s\S]*?<\/section>/i);
  if (!section) return out;
  // One pass per item block, matched on the marker classes in document order.
  // The earlier version tried to bracket each item by its closing divs and
  // matched nothing, which silently classified every cited sentence as prose.
  const items = section[0].split('pv-ev-item').slice(1);
  for (const item of items) {
    const lbl = item.match(/class="pv-ev-lbl"[^>]*>([\s\S]*?)</);
    const val = item.match(/class="pv-ev-val"[^>]*>([\s\S]*?)</);
    const cite = item.match(/class="pv-ev-cite"[^>]*>([\s\S]*?)<i>([\s\S]*?)<\/i>/);
    if (!val) continue;
    out.push({
      label: lbl ? text(lbl[1]) : '',
      value: text(val[1]),
      file: cite ? text(cite[1]) : '',
      path: cite ? text(cite[2]) : '',
    });
  }
  return out;
}

/** Sentences from paragraphs and list items inside the visible body. */
function claimsOf(html) {
  const body = visible(html);
  const main = body.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? body;
  const chunks = [];
  for (const m of main.matchAll(/<(p|li|dd)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const t = text(m[2]);
    if (t.length > 24) chunks.push(t);
  }
  const seen = new Set();
  const out = [];
  for (const chunk of chunks) {
    for (const raw of chunk.split(/(?<=[.!?])\s+(?=[A-Z(])/)) {
      const s = raw.trim();
      if (s.length < 25 || s.length > 400) continue;
      if (!/[a-z]/.test(s)) continue;
      if (seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

/* ------------------------------------------- how a sentence is defended */

/** Every string a test asserts on, so `asserted` names a real test. */
function testAssertions() {
  const files = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir)) {
      const full = join(dir, e);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.test\.ts$/.test(e)) files.push(full);
    }
  };
  walk(join(SRC, 'lib'));
  const out = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    const name = relative(SRC, f);
    for (const m of src.matchAll(/toMatch\(\s*\/([^/]{8,})\//g)) {
      out.push({ name, kind: 'regex', needle: m[1] });
    }
    for (const m of src.matchAll(/toContain\(\s*'([^']{8,})'/g)) {
      out.push({ name, kind: 'contains', needle: m[1] });
    }
    for (const m of src.matchAll(/^\s*'([^']{8,})',\s*$/gm)) {
      out.push({ name, kind: 'listed', needle: m[1] });
    }
  }
  return out;
}

const ASSERTIONS = testAssertions();

/** Does the sentence carry scope: a path, an environment, or a date. */
function scopeOf(sentence) {
  const bits = [];
  if (/\b(DevNet|devnet|MainNet|mainnet|LocalNet)\b/.test(sentence)) bits.push('environment');
  if (/\b20\d\d-\d\d-\d\d\b|\b\d{1,2} [A-Z][a-z]+ 20\d\d\b/.test(sentence)) bits.push('date');
  if (
    /\b(direct transfer|transfer instruction|allocation|update stream|active contract)\b/i.test(
      sentence,
    )
  )
    bits.push('path');
  return bits;
}

/**
 * Classify a sentence. Mechanical, and the method is stated in the deck so the
 * operator knows what the column is worth.
 */
function defenceOf(sentence, citations) {
  for (const c of citations) {
    // Short values are skipped deliberately. "2", "no" and "yes" are real cited
    // values, and matching them as substrings would mark half the site derived
    // on the strength of the word "no" appearing in a sentence. A citation is
    // only credited when the value is distinctive AND matches on a word
    // boundary, which errs toward calling a sentence prose.
    if (!c.value || c.value.length < 4) continue;
    const escaped = c.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^\\w])${escaped}([^\\w]|$)`).test(sentence)) {
      return { kind: 'derived', how: `${c.file} at ${c.path}` };
    }
  }
  for (const a of ASSERTIONS) {
    try {
      if (a.kind === 'regex' && new RegExp(a.needle, 'i').test(sentence)) {
        return { kind: 'asserted', how: a.name };
      }
      if (a.kind !== 'regex' && sentence.toLowerCase().includes(a.needle.toLowerCase())) {
        return { kind: 'asserted', how: a.name };
      }
    } catch {
      /* an unusable regex in a test is not this tool's problem */
    }
  }
  return { kind: 'prose', how: 'nothing checks this sentence' };
}

/* --------------------------------------------------------------- the pages */

const STATUS_SRC = readFileSync(join(SRC, 'lib', 'product', 'modules.ts'), 'utf8');
/**
 * The status a module DECLARES, read from the registry source.
 *
 * `declaredStatus`, not `status`. The field was renamed when the release gate
 * moved the publication check out of the registry, and this regex kept matching
 * nothing and returning 'unknown' for all six. The parity table then compared
 * 'unknown' against the app's real value and reported "No mismatch", which is a
 * verification that cannot fail (DESIGN-CONTRACT rule 7.6).
 *
 * So it THROWS now rather than returning a placeholder. A cross-check tool that
 * degrades quietly is worse than one that stops.
 */
function statusFromSource(id) {
  const block = STATUS_SRC.split(/id: '/).find((b) => b.startsWith(`${id}'`));
  const found = block?.match(/declaredStatus: '([a-z-]+)'/)?.[1];
  if (!found) {
    throw new Error(
      `review kit: could not read a status for "${id}" from lib/product/modules.ts. ` +
        `The field may have been renamed. Refusing to report parity against a placeholder.`,
    );
  }
  return found;
}
/* The evidence surface ids, read from the registry rather than restated. It is
   TypeScript, so the kit parses it rather than importing it, and it refuses to
   run on an empty read rather than reporting that nothing has evidence. */
const SURFACE_SRC = readFileSync(join(SRC, 'lib', 'product', 'evidence-surfaces.ts'), 'utf8');
const EVIDENCE_SURFACE_IDS = [...SURFACE_SRC.matchAll(/^\s*id: '([a-z-]+)',/gm)].map((m) => m[1]);
if (EVIDENCE_SURFACE_IDS.length === 0) {
  throw new Error(
    'review kit: read no evidence surface ids, so every page would report no evidence.',
  );
}

const MODULE_IDS = [...STATUS_SRC.matchAll(/id: '([a-z]+)',\n\s*name:/g)].map((m) => m[1]);
if (MODULE_IDS.length === 0) {
  throw new Error('review kit: read no module ids, so every parity row would be vacuous.');
}

const PAGES = ROUTES.map((route) => {
  const html = htmlOf(route);
  const citations = citationsOf(html);
  const claims = claimsOf(html).map((s) => ({
    sentence: s,
    ...defenceOf(s, citations),
    scope: scopeOf(s),
  }));
  const moduleId = MODULE_IDS.find(
    (id) =>
      route === `/products/${id}` ||
      route === `/app/${id}` ||
      (id === 'request' && route === '/app/request'),
  );
  return {
    route,
    slug: slug(route),
    moduleId,
    status: moduleId ? statusFromSource(moduleId) : '',
    headings: headingsOf(html),
    citations,
    claims,
    /*
     * ONE DEFINITION, read from the registry the tests read.
     *
     * This used to match two hand written shapes, `<section id="evidence">` and
     * an aria-labelled section, and it had already been wrong once: it reported
     * /app/request as showing no evidence when it shows plenty. Two hand written
     * shapes is two chances to miss a third.
     *
     * A surface now registers itself in `lib/product/evidence-surfaces.ts` and
     * emits `data-evidence="<id>"`, so this check and `evidence-parity.test.ts`
     * cannot disagree about what evidence is.
     */
    hasEvidence: EVIDENCE_SURFACE_IDS.some((id) => visible(html).includes(`data-evidence="${id}"`)),
    html,
  };
});

/* ------------------------------------------------------------ B2 contact sheet */

function contactSheet() {
  const shot = (dir, s) =>
    existsSync(join(SHOTS, dir, `${s}.png`)) ? `shots/${dir}/${s}.png` : null;
  const rows = PAGES.map((p) => {
    const states = manifest.states.filter((s) => s.route === p.route);
    const cell = (label, src) =>
      src
        ? `<figure><figcaption>${label}</figcaption><a href="${src}" target="_blank"><img loading="lazy" src="${src}" alt="${p.route} ${label}"></a></figure>`
        : `<figure><figcaption>${label}</figcaption><p class="missing">not captured</p></figure>`;
    return `
<section id="${p.slug}">
  <h2><a href="http://localhost:4321${p.route}" target="_blank">${p.route}</a>
    ${p.status ? `<span class="status">${p.status}</span>` : ''}</h2>
  <div class="grid">
    ${cell('desktop 1440', shot('desktop', p.slug))}
    ${cell('mobile 390', shot('mobile', p.slug))}
    ${cell('desktop, no JavaScript', shot('desktop-nojs', p.slug))}
    ${cell('mobile, no JavaScript', shot('mobile-nojs', p.slug))}
    ${states.map((s) => cell(`state: ${s.state} (${s.width})`, `shots/${s.file}`)).join('\n    ')}
  </div>
</section>`;
  }).join('\n');

  /*
   * THE DEMONSTRATION LOOP, in sequence, at the top.
   *
   * These come from `demo-loop.mjs` rather than from the route sweep, because
   * they are not states of a page: they are one state carried through five
   * actions, and the order is the content. Put here so the whole kit is one
   * scroll, which is the point of a contact sheet.
   */
  const loopDir = join(REVIEW, 'loop');
  const loopShots = existsSync(loopDir)
    ? readdirSync(loopDir)
        .filter((f) => f.endsWith('.png'))
        .sort()
    : [];
  const loopSection = loopShots.length
    ? `
<section id="demonstration-loop">
  <h2>The demonstration loop, performed in sequence <span class="status">console</span></h2>
  <div class="grid">
    ${loopShots
      .map(
        (f) =>
          `<figure><figcaption>${f.replace(/\.png$/, '').replace(/-/g, ' ')}</figcaption><a href="loop/${f}" target="_blank"><img loading="lazy" src="loop/${f}" alt="loop ${f}"></a></figure>`,
      )
      .join('\n    ')}
  </div>
</section>`
    : '';

  return `<!doctype html>
<meta charset="utf-8">
<title>Payvol review kit</title>
<style>
  body { font: 14px/1.5 -apple-system, system-ui, sans-serif; margin: 0; background: #f6f6f7; color: #111; }
  header { position: sticky; top: 0; background: #fff; border-bottom: 1px solid #ddd; padding: 12px 20px; z-index: 2; }
  header h1 { margin: 0 0 6px; font-size: 16px; }
  nav a { margin-right: 12px; font-size: 12px; color: #345; }
  section { padding: 20px; border-bottom: 1px solid #ddd; }
  h2 { margin: 0 0 12px; font-size: 15px; font-family: ui-monospace, monospace; }
  h2 a { color: #123; }
  .status { font-size: 11px; color: #666; font-family: ui-monospace, monospace; margin-left: 8px; }
  .grid { display: flex; gap: 16px; align-items: flex-start; overflow-x: auto; }
  figure { margin: 0; flex: none; }
  figcaption { font-size: 11px; color: #666; margin-bottom: 4px; font-family: ui-monospace, monospace; }
  img { display: block; width: 380px; height: auto; border: 1px solid #ccc; background: #fff; }
  .missing { width: 380px; color: #999; font-size: 12px; border: 1px dashed #ccc; padding: 20px; margin: 0; }
</style>
<header>
  <h1>Payvol review kit &mdash; ${PAGES.length} routes, captured ${manifest.capturedUtc ?? 'unknown'}</h1>
  <nav>${PAGES.map((p) => `<a href="#${p.slug}">${p.route}</a>`).join('')}</nav>
</header>
${loopSection}
${rows}
`;
}

/* ---------------------------------------------------------------- B3 copy deck */

function copyDeck() {
  const lines = [
    '# Copy deck',
    '',
    `Generated from \`site/dist\`, so this is what ships. ${PAGES.length} routes.`,
    '',
    '## How the defence column is worked out',
    '',
    '- **derived** means the sentence contains a value that the page itself cites through',
    '  `EvidenceRow`, which prints the artifact and the path next to it. The artifact and path',
    '  are copied from the rendered page, not inferred.',
    '- **asserted** means a test in `site/src/lib` asserts on that wording. The test file is named.',
    '- **prose** means nothing checks it. **These are sorted to the top of each page**, because',
    '  they are the sentences the operator most needs to read.',
    '',
    'The classification is mechanical and errs toward `prose`: a sentence is only called defended',
    'when the link is visible in the built output or in a test file. A `prose` row is not wrong,',
    'it is unprotected.',
    '',
    '## Scope column',
    '',
    'Which of environment, date and path the sentence carries. Empty is not automatically a fault:',
    'most sentences do not need scope. It matters on any sentence that reports a measurement.',
    '',
    '---',
    '',
  ];

  for (const p of PAGES) {
    lines.push(`## \`${p.route}\`${p.status ? ` — status: **${p.status}**` : ''}`, '');
    if (p.headings.length) {
      lines.push('### Headings', '');
      for (const h of p.headings) {
        lines.push(`${'  '.repeat(Math.max(0, h.level - 1))}- h${h.level}: ${h.text}`);
      }
      lines.push('');
    }
    const sorted = [...p.claims].sort((a, b) => {
      const rank = (k) => (k === 'prose' ? 0 : k === 'asserted' ? 1 : 2);
      return rank(a.kind) - rank(b.kind);
    });
    lines.push('### Claim sentences', '');
    if (sorted.length === 0) {
      lines.push('_No claim sentences found on this page._', '');
    } else {
      lines.push('| sentence | defence | scope |', '|---|---|---|');
      for (const c of sorted) {
        const s = c.sentence.replace(/\|/g, '\\|');
        const scope = c.scope.length ? c.scope.join(', ') : '';
        lines.push(`| ${s} | **${c.kind}**: ${c.how} | ${scope} |`);
      }
      lines.push('');
    }
    const counts = sorted.reduce((a, c) => ({ ...a, [c.kind]: (a[c.kind] ?? 0) + 1 }), {});
    lines.push(
      `_${counts.prose ?? 0} prose, ${counts.asserted ?? 0} asserted, ${counts.derived ?? 0} derived._`,
      '',
    );
  }
  return lines.join('\n');
}

/* ------------------------------------------------------------------ B4 checks */

function checks() {
  const rows = { links: [], status: [], evidence: [], duplicates: [], empty: [] };

  // --- links -------------------------------------------------------------
  //
  // Two false positives the first version produced, both fixed here rather than
  // left for the operator to dismiss twenty one times: `/site.webmanifest` is a
  // real file in dist and not a route, and the "external" list was almost
  // entirely <link rel="canonical"> pointing at the production origin, which is
  // what a canonical tag is FOR. Only anchor hrefs are treated as links now.
  const known = new Set(ROUTES);
  const distFiles = new Set();
  {
    const walk = (dir) => {
      for (const e of readdirSync(dir)) {
        const full = join(dir, e);
        if (statSync(full).isDirectory()) walk(full);
        else distFiles.add('/' + relative(DIST, full));
      }
    };
    walk(DIST);
  }
  const external = new Map();
  const canonicals = new Set();
  for (const p of PAGES) {
    const src = visible(
      readFileSync(join(DIST, p.route === '/' ? '' : p.route, 'index.html'), 'utf8'),
    );
    for (const m of src.matchAll(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/g))
      canonicals.add(m[1]);
    for (const m of src.matchAll(/<meta\b[^>]*content="(https?:\/\/[^"]+)"/g)) canonicals.add(m[1]);
    // Anchors only. A canonical tag or an og:url is not a link a reader follows.
    for (const m of src.matchAll(/<a\b[^>]*href="([^"]+)"/g)) {
      const href = m[1];
      if (/^(mailto:|tel:|data:|javascript:)/.test(href)) continue;
      if (/^https?:\/\//.test(href)) {
        if (!external.has(href)) external.set(href, p.route);
        continue;
      }
      if (href.startsWith('#')) continue;
      const clean = href.split('#')[0].split('?')[0];
      if (distFiles.has(clean)) continue;
      const asRoute = clean.replace(/\/$/, '') || '/';
      if (known.has(asRoute)) continue;
      if (distFiles.has(asRoute + '/index.html')) continue;
      rows.links.push({
        from: p.route,
        href,
        why: 'resolves to neither a route nor a file in dist',
      });
    }
  }

  // --- status parity ------------------------------------------------------
  for (const id of MODULE_IDS) {
    const inSource = statusFromSource(id);
    const seen = { source: inSource };
    const landing = htmlOf('/');
    const lm = landing.match(
      new RegExp(`href="/products/${id}"[\\s\\S]{0,600}?data-status="([a-z-]+)"`),
    );
    if (lm) seen.landing = lm[1];
    const productRoute = `/products/${id}`;
    if (ROUTES.includes(productRoute)) {
      const ph = htmlOf(productRoute);
      const pm = ph.match(/data-status="([a-z-]+)"/);
      if (pm) seen.productPage = pm[1];
    }
    const appHtml = ROUTES.includes('/app') ? htmlOf('/app') : '';
    const am = appHtml.match(new RegExp(`${id}[\\s\\S]{0,240}?pva-mod-status[^>]*>([^<]+)<`, 'i'));
    if (am) seen.appNav = text(am[1]).toLowerCase().replace(/\s+/g, '-');
    const values = [...new Set(Object.values(seen).filter(Boolean))];
    if (values.length > 1) {
      rows.status.push({ module: id, seen });
    }
  }

  // --- evidence parity ----------------------------------------------------
  for (const p of PAGES) {
    if (!p.status) continue;
    if (p.status === 'planned' && p.hasEvidence) {
      rows.evidence.push({
        route: p.route,
        status: p.status,
        why: 'planned page renders evidence',
      });
    }
    if (p.status === 'available' && !p.hasEvidence) {
      rows.evidence.push({
        route: p.route,
        status: p.status,
        why: 'available page renders no evidence',
      });
    }
  }

  // --- duplicated claims, worded differently ------------------------------
  const norm = (s) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, '')
      .split(/\s+/)
      .filter((w) => w.length > 3)
      .sort()
      .join(' ');
  const byShape = new Map();
  for (const p of PAGES) {
    for (const c of p.claims) {
      const key = norm(c.sentence);
      if (key.split(' ').length < 6) continue;
      if (!byShape.has(key)) byShape.set(key, []);
      byShape.get(key).push({ route: p.route, sentence: c.sentence });
    }
  }
  // A sentence rendered with inline markup picks up spaces around the tags when
  // it is flattened, so "evidence , not" and "evidence, not" are the same
  // sentence. Tightening punctuation before comparing stops that being reported
  // as a wording divergence, and the row says which kind it is either way.
  const tighten = (x) =>
    x
      .replace(/\s+([,.;:])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  for (const [, group] of byShape) {
    const distinct = [...new Set(group.map((g) => g.sentence))];
    if (group.length < 2 || distinct.length < 2) continue;
    const tightened = [...new Set(group.map((g) => tighten(g.sentence)))];
    rows.duplicates.push({
      group,
      kind: tightened.length > 1 ? 'wording differs' : 'same wording, markup only',
    });
  }

  // --- empty sections -----------------------------------------------------
  for (const p of PAGES) {
    for (const m of visible(p.html).matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/gi)) {
      const inner = text(m[1]);
      if (inner.length < 12) {
        const id =
          m[0].match(/id="([^"]+)"/)?.[1] ?? m[0].match(/aria-label="([^"]+)"/)?.[1] ?? '?';
        rows.empty.push({ route: p.route, section: id, content: inner || '(nothing)' });
      }
    }
  }

  const out = [
    '# Cross-checks',
    '',
    'Mechanical, listed and **not fixed**. Every row is for the operator to decide.',
    `Generated from \`site/dist\` over ${ROUTES.length} routes.`,
    '',
    '## 1. Links',
    '',
  ];
  if (rows.links.length === 0) {
    out.push(`**Every internal link resolves.** ${ROUTES.length} routes checked.`, '');
  } else {
    out.push('| on page | href | why |', '|---|---|---|');
    for (const r of rows.links) out.push(`| \`${r.from}\` | \`${r.href}\` | ${r.why} |`);
    out.push('');
  }
  out.push('### External links, in anchors', '');
  if (external.size === 0) {
    out.push('**None.** No page links off site from an anchor.', '');
  } else {
    out.push(
      'Listed, not followed: visiting them is a network call to a third party, which is',
      '',
    );
    out.push("your call rather than this tool's.", '');
    out.push('| url | first seen on |', '|---|---|');
    for (const [href, route] of external) out.push(`| ${href} | \`${route}\` |`);
    out.push('');
  }
  out.push('### Canonical and social URLs', '');
  out.push(
    `${canonicals.size} absolute URLs appear in \`<link rel="canonical">\` and social meta tags.`,
    'They point at the production origin by design and are not links a reader follows, so they are',
    'counted here rather than listed as findings.',
    '',
  );

  out.push('## 2. Status parity', '');
  if (rows.status.length === 0) {
    out.push(
      `**No disagreement.** All ${MODULE_IDS.length} modules report the same status in the source,`,
      'on the landing, on their product page and in the app navigation.',
      '',
    );
  } else {
    out.push('| module | where | value |', '|---|---|---|');
    for (const r of rows.status) {
      for (const [where, value] of Object.entries(r.seen)) {
        out.push(`| ${r.module} | ${where} | ${value} |`);
      }
    }
    out.push('');
  }

  out.push('## 3. Evidence parity', '');
  out.push('| route | status | renders an evidence surface |', '|---|---|---|');
  for (const p of PAGES.filter((x) => x.status)) {
    out.push(`| \`${p.route}\` | ${p.status} | ${p.hasEvidence ? 'yes' : 'no'} |`);
  }
  out.push('');
  if (rows.evidence.length === 0) {
    out.push(
      '**No mismatch.** No `planned` page carries evidence and no `available` page lacks it.',
      '',
    );
  } else {
    out.push('Rows to decide:', '');
    for (const r of rows.evidence) out.push(`- \`${r.route}\` (${r.status}): ${r.why}`);
    out.push('');
  }

  out.push('## 4. Duplicated claims, worded differently', '');
  if (rows.duplicates.length === 0) {
    out.push('**None found.** No claim appears on two pages with different wording.', '');
  } else {
    out.push(
      'A claim on two pages is a claim that can drift apart. Rows marked',
      '`same wording, markup only` differ solely in whitespace around inline tags and are listed',
      'because the duplication itself is the risk, not the spacing.',
      '',
    );
    for (const d of rows.duplicates) {
      out.push(`- **${d.kind}**`);
      for (const item of d.group) out.push(`  - \`${item.route}\`: ${item.sentence}`);
    }
    out.push('');
  }

  out.push('## 5. Empty or placeholder sections', '');
  if (rows.empty.length === 0) {
    out.push('**None.** Every `<section>` in the build renders content.', '');
  } else {
    out.push('| route | section | content |', '|---|---|---|');
    for (const r of rows.empty) out.push(`| \`${r.route}\` | ${r.section} | ${r.content} |`);
    out.push('');
  }

  return out.join('\n');
}

/* ------------------------------------------------------------------ B5 readme */

function readme(openQuestions) {
  return `# The review kit

Built from \`site/dist\` after integration, so what is here is what will ship.
${ROUTES.length} routes, ${PAGES.reduce((n, p) => n + p.claims.length, 0)} claim sentences.

**Nothing in this kit changed a page.** It finds and lists. Everything it disagrees with is in
\`CHECKS.md\` for you to decide.

## The three questions this answers

1. **Does each page look right?**
   Open \`index.html\` by double clicking it. Every route, desktop and mobile side by side, plus a
   pass with JavaScript disabled and the states a static shot misses. Click any image for full size.

2. **Does each page say the right things?**
   \`COPY.md\`. Every page in reading order: headings in hierarchy, then every claim sentence with
   how it is defended. **The \`prose\` rows are sorted to the top of each page** because nothing
   checks them.

3. **Is anything inconsistent between pages?**
   \`CHECKS.md\`. Links, status parity across four places, evidence parity against status,
   duplicated claims worded differently, and empty sections.

## To regenerate

\`\`\`
pnpm --filter payvol-site build
pnpm --filter payvol-site preview &
pnpm --filter payvol-site shots
node site/scripts/build-review-kit.mjs
\`\`\`

\`review/\` is gitignored. The audit found 26 MB of tracked screenshots once; this is 40 MB and
stays out of the repository.

## Open questions only you can settle

${openQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n\n')}
`;
}

/* ------------------------------------------------------------------------ go */

const OPEN_QUESTIONS = [
  '**There is no dev build any more.** ADR-0052 deleted the four development-only screens and the `PAYVOL_APP_DEV` flag together, so what is shot here is what ships: six app routes plus the `/app` redirect. `scripts/assert-app-routes.mjs` asserts that the built set and the navigation agree, in both directions, so a phantom route and a broken promise are both build failures rather than review findings.',
  '**The `prose` rows are the real output of the copy deck.** Every one is a sentence no test and no citation protects. Some of them should stay prose, because they are framing rather than claims. Which ones need to become derived or asserted is a judgement this tool cannot make.',
  '**External links are listed, not followed.** Checking them means making network calls from this machine to third parties. That seemed like your call rather than mine, so the list is there and unvisited.',
  '**Two states could not be captured and one was removed deliberately.** The kit reports what it skipped and why, in `shots/manifest.json`. If a state matters to you and is missing, it needs a selector.',
  '**`review/build-kit.mjs` lives in the gitignored directory.** The brief for this pass allowed only the screenshot script as a source change, so the generator sits next to its output. That means it is not reproducible from a clean checkout. Moving it to `site/scripts/` would fix that and is a one line decision.',
];

mkdirSync(REVIEW, { recursive: true });
writeFileSync(join(REVIEW, 'index.html'), contactSheet());
writeFileSync(join(REVIEW, 'COPY.md'), copyDeck());
writeFileSync(join(REVIEW, 'CHECKS.md'), checks());
writeFileSync(join(REVIEW, 'README.md'), readme(OPEN_QUESTIONS));

const claims = PAGES.reduce((n, p) => n + p.claims.length, 0);
const prose = PAGES.reduce((n, p) => n + p.claims.filter((c) => c.kind === 'prose').length, 0);
console.log(`review kit: ${ROUTES.length} routes, ${claims} claims, ${prose} of them prose`);
console.log(`  index.html  contact sheet`);
console.log(`  COPY.md     copy deck`);
console.log(`  CHECKS.md   cross-checks`);
console.log(`  README.md   the three questions and the open ones`);
