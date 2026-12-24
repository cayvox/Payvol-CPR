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
  'URL',
  'structuredClone',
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
     * EVERY code surface: `ld-code` is the site's, `pva-code` the app's. A check
     * that covers the pages it was written for rather than the pages that exist
     * is how an invented signature gets in through the door nobody watched.
     *
     * CAPTURED OUTPUT IS NOT AN API SURFACE. What a run printed is marked
     * `is-plain`, and so is a shell line. Reading those as code reports `flags(`
     * and `byte(` as invented functions; they are checked instead by running the
     * sample again (`capture-samples --check`).
     */
    for (const m of html.matchAll(
      /<pre[^>]*class="((?:ld|pva)-code[^"]*)"[^>]*>([\s\S]*?)<\/pre>/g,
    )) {
      if ((m[1] as string).includes('is-plain')) continue;
      const code = (m[2] as string)
        /* A label set beside the code is its own word; `a.<span>b</span>` is not. */
        .replace(/<[^>]*>/g, ' ')
        .replace(/\.\s+/g, '.')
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

/** The functions a sample leaves to the reader, by name, so an invented call cannot pass as one. */
const READERS_OWN = new Set([
  ...['refuse', 'askMe', 'overMyLimit', 'pay'], // /solutions/agent-payments
  ...['setAside', 'settledFor'], // /solutions/marketplace-payouts
  ...['keep', 'offersYouKept'], // /solutions/validator-services
]);

/** Bare called identifiers, excluding method calls and names the sample declares. */
function calledNames(code: string): string[] {
  const declared = new Set<string>();
  for (const m of code.matchAll(/(?:const|let|var|function)\s+([A-Za-z0-9_$]+)/g)) {
    declared.add(m[1] as string);
  }
  for (const m of code.matchAll(/=\s*\(([^()]*)\)\s*=>/g)) {
    for (const name of (m[1] as string).split(',')) declared.add(name.trim());
  }
  /* What it imports from somewhere else is that package's to export. */
  for (const m of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*'(?!@payvol\/)[^']+'/g)) {
    for (const name of (m[1] as string).split(',')) declared.add(name.trim());
  }
  const names = new Set<string>();
  for (const m of code.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) {
    const name = m[1] as string;
    if (LANGUAGE.has(name) || READERS_OWN.has(name) || declared.has(name)) continue;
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
    expect(SAMPLES.length).toBeGreaterThan(50);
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
