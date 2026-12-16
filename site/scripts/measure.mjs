/**
 * Measure the built site: Lighthouse for performance, axe for accessibility.
 *
 * WHY THIS EXISTS. site/README records Lighthouse scores, first contentful
 * paint numbers, a measured noise floor and thirteen contrast values moved off
 * the design sources. None of it was reproducible: neither tool was declared in
 * any manifest, so a reader could not re-run a single number. The audit logged
 * that as F-36. This is the script that makes those numbers checkable.
 *
 *   pnpm measure                 every page, default runs
 *   pnpm measure -- --runs 5     more runs, for a tighter noise floor
 *   pnpm measure -- --page /     one page
 *
 * WHAT IT DOES NOT DO. It sets no threshold and fails on no score. site/README
 * measured the mobile performance score's range at about 3 points, so a gate
 * set from a single run would flap. Establish the baseline first, set the
 * threshold from the data, and only then put it in CI. Deliberate, per the
 * build brief.
 *
 * SERVING. `astro preview` serves exactly what `astro build` produced, so the
 * measurement is of the artifact that ships rather than of a dev server with
 * its own bundling and no compression.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(SITE, 'docs', 'measurements');
const PORT = 4331;
const ORIGIN = `http://localhost:${PORT}`;

/**
 * Every route that ships. A page missing here is a page nobody measures.
 *
 * IT WAS TWELVE OF TWENTY THREE. `/how-it-works`, the six solutions and the
 * three documentation pages were never measured, which is half the site and
 * includes every page written for a search result. The SEO pass is what found
 * it: a score claimed for "every route" against a list that named twelve.
 */
const PAGES = [
  '/',
  '/how-it-works',
  '/products',
  '/products/request',
  '/products/verify',
  '/products/route',
  '/products/observe',
  '/products/reconcile',
  '/products/connect',
  '/solutions',
  '/solutions/b2b-invoicing',
  '/solutions/merchant-pos',
  '/solutions/treasury',
  '/solutions/agent-payments',
  '/solutions/validator-services',
  '/solutions/marketplace-payouts',
  '/docs',
  '/docs/quickstart',
  /* `/app` itself is a redirect to `/app/request` (ADR-0052), so measuring it
     would measure a meta refresh rather than a screen. */
  '/app/request',
  '/app/pay',
  '/app/match',
  '/app/verify',
];

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const runs = Number(flag('runs', '3'));
const only = flag('page', null);
const pages = only ? [only] : PAGES;

if (!Number.isFinite(runs) || runs < 1) {
  console.error('measure: --runs must be a positive number');
  process.exit(2);
}

function run(command, commandArgs, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, commandArgs, { cwd: SITE, ...options });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => (stdout += d));
    child.stderr?.on('data', (d) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

/** Median, because a mean lets one cold run move the whole figure. */
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

if (!existsSync(join(SITE, 'dist', 'index.html'))) {
  console.error('measure: no dist/. Run `pnpm --filter payvol-site build` first.');
  process.exit(1);
}

mkdirSync(OUT, { recursive: true });

console.log(`measure: serving dist on ${ORIGIN}`);
const server = spawn('npx', ['astro', 'preview', '--port', String(PORT)], {
  cwd: SITE,
  stdio: 'ignore',
});
const stop = () => {
  try {
    server.kill();
  } catch {
    // already gone
  }
};
process.on('exit', stop);
process.on('SIGINT', () => {
  stop();
  process.exit(130);
});

if (!(await waitForServer(ORIGIN))) {
  console.error('measure: preview server did not come up');
  stop();
  process.exit(1);
}

const results = [];

for (const page of pages) {
  const url = `${ORIGIN}${page}`;
  const slug = page === '/' ? 'index' : page.replace(/^\//, '').replace(/\//g, '-');
  process.stdout.write(`\n${page}\n`);

  // ---- Lighthouse, `runs` times, median reported -------------------------
  const perRun = [];
  for (let i = 0; i < runs; i += 1) {
    const report = join(OUT, `.lh-${slug}-${i}.json`);
    const { code } = await run('npx', [
      'lighthouse',
      url,
      '--quiet',
      '--chrome-flags=--headless=new --no-sandbox',
      '--output=json',
      `--output-path=${report}`,
      '--only-categories=performance,accessibility,best-practices,seo',
    ]);
    if (code !== 0 || !existsSync(report)) {
      process.stdout.write(`  lighthouse run ${i + 1}: FAILED\n`);
      continue;
    }
    const parsed = JSON.parse(readFileSync(report, 'utf8'));
    perRun.push({
      performance: Math.round(parsed.categories.performance.score * 100),
      accessibility: Math.round(parsed.categories.accessibility.score * 100),
      bestPractices: Math.round(parsed.categories['best-practices'].score * 100),
      seo: Math.round(parsed.categories.seo.score * 100),
      fcp: parsed.audits['first-contentful-paint'].numericValue,
      lcp: parsed.audits['largest-contentful-paint'].numericValue,
      cls: parsed.audits['cumulative-layout-shift'].numericValue,
      tbt: parsed.audits['total-blocking-time'].numericValue,
      /* WHICH element paints last, not just when. A background video changes
         what the largest element IS, and a timing that improved because the
         LCP element became something smaller is not an improvement. Lighthouse
         names the node; without this the number is unfalsifiable.
         WHERE IT LIVES. Lighthouse 13 dropped `largest-contentful-paint-element`
         and moved the node into `lcp-breakdown-insight`, as a `type: 'node'`
         entry sitting BESIDE the timing table rather than inside it. Reading the
         old path returns undefined rather than failing, which is why the first
         version of this recorded null for every run and looked like a page with
         no LCP element. Both shapes are read, and the audit is asserted to exist
         so a third rename is a crash instead of a silent null. */
      lcpElement: (() => {
        const insight = parsed.audits['lcp-breakdown-insight'];
        const legacy = parsed.audits['largest-contentful-paint-element'];
        if (!insight && !legacy) {
          throw new Error(
            'measure: no LCP element audit in this Lighthouse report. It was renamed again; find the node and update this.',
          );
        }
        const node =
          (insight?.details?.items ?? []).find((i) => i?.type === 'node') ??
          legacy?.details?.items?.[0]?.items?.[0]?.node;
        return node ? { selector: node.selector, snippet: node.snippet } : null;
      })(),
      totalBytes: parsed.audits['total-byte-weight']?.numericValue ?? null,
    });
    process.stdout.write(`  lighthouse run ${i + 1}: ${perRun[perRun.length - 1].performance}\n`);
    // The per-run report is an intermediate, not evidence. The committed file
    // is the summary below; keeping 39 raw reports would bury it.
    rmSync(report, { force: true });
  }

  // ---- axe, once: its findings are deterministic ---------------------------
  const { stdout: axeOut, code: axeCode } = await run('npx', [
    'axe',
    url,
    '--stdout',
    '--chrome-options=headless,no-sandbox',
  ]);
  let violations = null;
  try {
    const parsed = JSON.parse(axeOut);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    violations = (first?.violations ?? []).map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.length,
      help: v.help,
    }));
  } catch {
    violations = axeCode === 0 ? [] : null;
  }
  process.stdout.write(
    `  axe: ${violations === null ? 'FAILED' : `${violations.length} violation(s)`}\n`,
  );

  const scored = (key) => (perRun.length ? median(perRun.map((r) => r[key])) : null);
  const spread = (key) =>
    perRun.length
      ? Math.max(...perRun.map((r) => r[key])) - Math.min(...perRun.map((r) => r[key]))
      : null;

  results.push({
    page,
    runs: perRun.length,
    lighthouse: {
      performance: scored('performance'),
      accessibility: scored('accessibility'),
      bestPractices: scored('bestPractices'),
      seo: scored('seo'),
      firstContentfulPaintMs: scored('fcp') === null ? null : Math.round(scored('fcp')),
      largestContentfulPaintMs: scored('lcp') === null ? null : Math.round(scored('lcp')),
      cumulativeLayoutShift: scored('cls'),
      totalBlockingTimeMs: scored('tbt') === null ? null : Math.round(scored('tbt')),
      totalByteWeightBytes: scored('totalBytes') === null ? null : Math.round(scored('totalBytes')),
      /* Kept as the DISTINCT values across runs rather than a median, because
         an element is categorical. More than one entry means the runs did not
         agree on what paints last, which is itself the finding. */
      largestContentfulPaintElement: (() => {
        const seen = new Map();
        for (const r of perRun) {
          if (r.lcpElement) seen.set(r.lcpElement.selector, r.lcpElement);
        }
        return seen.size ? [...seen.values()] : null;
      })(),
      /* The observed range across runs. site/README's rule: a metric's noise
         floor is measured before it is used as evidence. */
      performanceSpread: spread('performance'),
    },
    axeViolations: violations,
  });
}

stop();

/*
 * A second run on the same day must not destroy the first.
 *
 * It did once: the baseline taken with the four module curtains in place was
 * overwritten by the run taken after they became real pages, and the comparison
 * between them is the most useful thing either run produced. So the name gets a
 * counter when the file is already there.
 */
const stamp = new Date().toISOString().slice(0, 10);
let file = join(OUT, `${stamp}.json`);
for (let n = 2; existsSync(file); n += 1) file = join(OUT, `${stamp}-${n}.json`);
writeFileSync(
  file,
  JSON.stringify(
    {
      date: stamp,
      command: `pnpm measure${only ? ` -- --page ${only}` : ''}${runs === 3 ? '' : ` -- --runs ${runs}`}`,
      runsPerPage: runs,
      note: 'Lighthouse figures are the MEDIAN of the runs. performanceSpread is max minus min across the same runs, which is this build’s measured noise floor. largestContentfulPaintElement is the DISTINCT elements across runs, not a median, because an element is categorical; more than one entry means the runs disagreed. axe runs once; its findings are deterministic.',
      tool: { lighthouse: 'see site/package.json', axe: '@axe-core/cli, see site/package.json' },
      results,
    },
    null,
    2,
  ) + '\n',
);

console.log(`\nmeasure: wrote ${file.replace(`${SITE}/`, 'site/')}`);
const worstPerf = results.filter((r) => r.lighthouse.performance !== null);
if (worstPerf.length) {
  const min = Math.min(...worstPerf.map((r) => r.lighthouse.performance));
  const maxSpread = Math.max(...worstPerf.map((r) => r.lighthouse.performanceSpread ?? 0));
  console.log(`measure: lowest performance ${min}, widest spread across runs ${maxSpread}`);
}
const totalViolations = results.reduce((n, r) => n + (r.axeViolations?.length ?? 0), 0);
console.log(`measure: ${totalViolations} axe violation(s) across ${results.length} page(s)`);
console.log('measure: no threshold is enforced. Set one from this data, then add it to CI.');
