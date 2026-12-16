/**
 * A code sample may not call a function that does not exist.
 *
 * WHY THIS GATE EXISTS, and it is not hypothetical. The design package's mocks
 * carry a code sample on every module page, and between them they call eleven
 * functions. TEN OF THEM DO NOT EXIST: resolveOptions, selectRoute,
 * prepareDirectTransfer, buildSettlementMetadata, ledgerStream,
 * observeSettlements, exportStatements, onReconciled, match, classify. Only
 * recordFromUpdate is real.
 *
 * That is fine in a mock, which is arguing about layout. It is a direct
 * violation of CONTRIBUTING.md, "Never fabricate" on a shipped page: never fabricate an API
 * signature. And porting the mocks faithfully reproduces it faithfully, which is
 * exactly what happened here first: /products/verify shipped with parseRequest,
 * verifyEnvelope, checkRequirements and prepareDirectTransfer, none of which the
 * packages export.
 *
 * WHAT IS CHECKED. Bare called identifiers inside a rendered code block, which
 * is where a page claims OUR api surface. Method calls are not checked, because
 * `policy.allows(...)` and `wallet.present(...)` are explicitly the reader's own
 * objects, and the sample says so.
 *
 * Reads `site/dist`, so it checks what shipped rather than what a source file
 * intends.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const DIST = join(ROOT, 'site', 'dist');
const PACKAGES = join(ROOT, 'packages');
const built = existsSync(DIST);

/** Every runtime value the workspace packages export. */
function packageExports(): Set<string> {
  const out = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) {
        const src = readFileSync(full, 'utf8');
        for (const m of src.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)/g)) {
          out.add(m[1] as string);
        }
        for (const m of src.matchAll(/export\s+const\s+([A-Za-z0-9_$]+)/g)) out.add(m[1] as string);
      }
    }
  };
  for (const pkg of readdirSync(PACKAGES)) {
    const src = join(PACKAGES, pkg, 'src');
    if (existsSync(src)) walk(src);
  }
  return out;
}

/** Language and host names a sample may use without claiming they are ours. */
const LANGUAGE = new Set([
  'if',
  'for',
  'while',
  'switch',
  'catch',
  'return',
  'typeof',
  'await',
  'function',
  'const',
  'let',
  'var',
  'new',
  'import',
  'export',
  'console',
  'JSON',
  'Object',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Math',
  'Promise',
  'Date',
  'Set',
  'Map',
  'BigInt',
  // Typed arrays: `new Uint8Array(...)` is how NDEF bytes are handed around.
  'Uint8Array',
  'TextEncoder',
  'TextDecoder',
  'Error',
  'fetch',
  'require',
  // `createRequire` is `require`'s ESM counterpart, from `node:module`. The
  // versioning sample uses it to read a package's own manifest, and imports it
  // in the open on the first line the reader sees.
  'createRequire',
  'crypto',
  'structuredClone',
]);

const routes = (): string[] => {
  const out: string[] = [];
  const walk = (dir: string) => {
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
  return out;
};

interface Sample {
  route: string;
  code: string;
}

function samples(): Sample[] {
  const found: Sample[] = [];
  for (const route of routes()) {
    const html = readFileSync(join(DIST, route === '/' ? '' : route, 'index.html'), 'utf8');
    /*
     * EVERY code surface. `pv-ds-code` is the site's slab; `pva-code` is the
     * console's; `pv-gs-code` is the get-started card, which every module page
     * now carries its sample in (ADR-0121) and which this scan had never read. The test was written when only the site rendered code, and the
     * console renders a prepared transaction and a canonical form. A check that
     * covers the pages it was written for rather than the pages that exist is
     * how an invented signature gets in through the door nobody watched.
     */
    for (const m of html.matchAll(
      /<(?:pre|p)[^>]*class="[^"]*pv(?:-ds-code|a-code|-gs-code)[^"]*"[^>]*>([\s\S]*?)<\/(?:pre|p)>/g,
    )) {
      /*
       * CAPTURED OUTPUT IS NOT AN API SURFACE. `Sample.astro` renders the code
       * and the output it produced, and both go through `CodeBlock`, so both
       * carry `pv-ds-code`. Scanning the output finds `flags(`, `byte(` and
       * `true(` in printed lines and reports them as invented functions.
       *
       * The output block is marked `pv-sample-out` and skipped here. What this
       * test exists to catch is a page CALLING something the packages do not
       * export; a page QUOTING what a real run printed is the opposite of that
       * problem, and it is checked instead by re-running the sample
       * (`capture-samples --check`).
       */
      if ((m[0] as string).includes('pv-sample-out')) continue;
      const code = (m[1] as string)
        .replace(/<[^>]*>/g, '')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
      found.push({ route, code });
    }
  }
  return found;
}

/** Bare called identifiers, excluding method calls and names the sample declares. */
function calledNames(code: string): string[] {
  const declared = new Set<string>();
  for (const m of code.matchAll(/(?:const|let|var|function)\s+([A-Za-z0-9_$]+)/g)) {
    declared.add(m[1] as string);
  }
  const names = new Set<string>();
  for (const m of code.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) {
    const name = m[2] as string;
    if (LANGUAGE.has(name) || declared.has(name)) continue;
    names.add(name);
  }
  return [...names];
}

describe.skipIf(!built)('every function a code sample calls exists', () => {
  const EXPORTS = packageExports();
  const SAMPLES = samples();

  it('read the package export surface, so this is not vacuous', () => {
    expect(EXPORTS.size).toBeGreaterThan(20);
    expect(EXPORTS.has('validate')).toBe(true);
    expect(EXPORTS.has('payloadDigest')).toBe(true);
    expect(EXPORTS.has('definitelyNotAFunction')).toBe(false);
  });

  it('found code samples to check', () => {
    expect(SAMPLES.length).toBeGreaterThan(0);
  });

  it('calls nothing the packages do not export', () => {
    const invented: string[] = [];
    for (const sample of SAMPLES) {
      for (const name of calledNames(sample.code)) {
        if (!EXPORTS.has(name)) invented.push(`${sample.route}: ${name}() is not exported`);
      }
    }
    expect(
      invented,
      `CONTRIBUTING.md, "Never fabricate": never fabricate an API signature.\n  ${invented.join('\n  ')}`,
    ).toEqual([]);
  });
});
