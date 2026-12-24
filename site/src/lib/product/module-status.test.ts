/**
 * Status is data, and `planned` has teeth.
 *
 * The claim a product site is most tempted to blur is the difference between
 * "we have designed this carefully" and "this runs". A page can be completely
 * confident about the first while saying nothing about the second, and the
 * mechanism that keeps it honest is: a planned module's page carries no
 * measurement at all.
 *
 * NOTE, since this file is not the whole story any more. This checks SOURCE for
 * the `EvidenceRow` component, which is a fast early signal. The authoritative
 * check is `evidence-parity.test.ts`, which reads the BUILT output against the
 * registry in `evidence-surfaces.ts` and is strict in both directions: an
 * available module must carry a surface, and a planned one must carry none of
 * ANY kind. This check alone passed a planted verdict panel on a planned page.
 *
 * No EvidenceRow, because EvidenceRow is where measurements live. No code
 * sample, because an API that does not exist cannot have a signature
 * (CONTRIBUTING.md, "Never fabricate": never fabricate an API signature). No count of
 * anything.
 *
 * The other half is that status is stored ONCE. Two pages used to carry their
 * own module arrays, which is two chances to describe the same module two ways.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODULES, moduleById, nextModule, mayShowEvidence } from './modules';

/**
 * Source with comments removed.
 *
 * WHY. These checks read page source for markers like the code-sample prop, and
 * a page that DOCUMENTS why it has no code sample contains the marker inside a
 * comment. connect.astro did exactly that and failed a gate it was obeying. The
 * repository has hit this shape of bug before, when the Tailwind scanner read a
 * comment and compiled a class the site never used.
 *
 * A marker inside a comment renders nothing, so it cannot be a violation.
 */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
}

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PRODUCT_PAGES = join(SRC, 'pages', 'products');

describe('the module list', () => {
  it('has six modules with unique ids', () => {
    expect(MODULES).toHaveLength(6);
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(6);
  });

  it('gives every module a status, a line and a repeatable sentence', () => {
    for (const m of MODULES) {
      expect(['available', 'in-development', 'planned']).toContain(m.status);
      expect(m.line.length, `${m.id} line`).toBeGreaterThan(20);
      expect(m.sentence.length, `${m.id} sentence`).toBeGreaterThan(15);
    }
  });

  it('points every module at a page that exists', () => {
    for (const m of MODULES) {
      expect(existsSync(join(PRODUCT_PAGES, `${m.id}.astro`)), `${m.href} has no page`).toBe(true);
    }
  });

  it('names the module a page is for, so a page cannot claim another status', () => {
    /*
     * This asserted `moduleById('route').status === 'planned'`, which made the
     * test a SECOND place status was written down. It then failed for the right
     * reason and the wrong cause when Route moved to in-development on evidence:
     * the registry was correct and the test was stale. A test that pins a status
     * literal is the duplication this whole file exists to prevent, so it now
     * asserts the lookup agrees with the registry rather than with a memory.
     */
    for (const m of MODULES) {
      expect(moduleById(m.id).status, `${m.id} looked up`).toBe(m.status);
    }
    expect(() => moduleById('nope')).toThrow(/no Payvol module "nope"/);
  });

  it('chains to a next module and wraps', () => {
    expect(nextModule('request').id).toBe('verify');
    expect(nextModule('connect').id).toBe('request');
  });
});

describe('a planned module page carries no measurement', () => {
  const pages = readdirSync(PRODUCT_PAGES).filter((f) => f.endsWith('.astro'));

  // A verification that cannot fail is worse than none.
  it('found product pages, and would refuse a planned module', () => {
    expect(pages.length).toBeGreaterThan(0);
    /* None is planned since ADR-0131, so the rule is held by one made up. */
    expect(mayShowEvidence({ ...MODULES[0]!, status: 'planned' })).toBe(false);
  });

  for (const module of MODULES.filter((m) => !mayShowEvidence(m))) {
    const file = join(PRODUCT_PAGES, `${module.id}.astro`);

    it(`${module.id} renders no EvidenceRow`, () => {
      const source = code(readFileSync(file, 'utf8'));
      expect(
        /<EvidenceRow/.test(source),
        `${module.id}.astro is planned and renders an EvidenceRow. ` +
          `A page for code that has not run must carry no measurement.`,
      ).toBe(false);
    });

    it(`${module.id} shows no code sample of an API that does not exist`, () => {
      const source = code(readFileSync(file, 'utf8'));
      // `code={...}` is the GetStarted prop that renders a sample.
      expect(
        /\bcode=\{/.test(source),
        `${module.id}.astro is planned and passes a code sample. ` +
          `An API that is not written cannot have a signature (CONTRIBUTING.md, "Never fabricate").`,
      ).toBe(false);
    });

    it(`${module.id} reads its status from the module list rather than typing one`, () => {
      const source = code(readFileSync(file, 'utf8'));
      expect(
        /moduleById\(['"]/.test(source),
        `${module.id}.astro should call moduleById() so its status cannot drift ` +
          `from /products and the landing.`,
      ).toBe(true);
    });
  }
});

describe('status is stored once', () => {
  /*
   * The failure this prevents: a page hardcoding `status: 'available'` next to
   * a module list that says planned. Both the index and the landing render
   * cards, and both must read MODULES rather than build their own array.
   */
  const readers = [join(SRC, 'pages', 'products.astro'), join(SRC, 'pages', 'index.astro')];

  it('found the pages that render module cards', () => {
    for (const f of readers) expect(existsSync(f), f).toBe(true);
  });

  for (const file of readers) {
    it(`${file.split('/').slice(-1)[0]} reads MODULES instead of listing modules`, () => {
      const source = code(readFileSync(file, 'utf8'));
      expect(/from\s+['"][^'"]*product\/modules['"]/.test(source), `${file}`).toBe(true);
      expect(
        /status:\s*['"](available|in-development|planned)['"]/.test(source),
        `${file} types a status literal. Status belongs in lib/product/modules.ts.`,
      ).toBe(false);
    });
  }
});
