/**
 * A product page describes a product, and states no stage.
 *
 * WHY THIS EXISTS (ADR-0121). The pre-publish audit read the built site as a
 * stranger. The product and solution pages graded the project instead of
 * describing it ("this is where our lack of production experience matters
 * most", "no agent has paid another in anger"), cited repository paths and an
 * issue number as provenance, explained how things were measured, and spread a
 * module's maturity across caveat paragraphs on eleven pages. One sample read
 * fields the package does not have.
 *
 * What replaced it, and what this file holds in place:
 *
 *   NO STAGE, NO MATURITY LINE (ADR-0122, which replaced ADR-0121's line). A
 *   module page says what to install and at which manifest version, or, for a
 *   module no code carries, one short line that it is not built.
 *   EVERY MODULE PAGE says who it is for, how to start and what to install,
 *   and the install line is the package that carries the module.
 *   THE REMOVED CATEGORIES stay removed, site wide, by shape.
 *   THE KEPT SENTENCES stay word for word. They are safety and positioning,
 *   and the maintainer named them; they are pinned here as literals on purpose, since a
 *   test that read them from the source could not notice them being softened.
 *   THE DELETED PAGE is gone from the build, the sitemap and every link, and
 *   the Caddy config sends each form of its address to /docs in one hop.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MODULES,
  NOT_BUILT_LINE,
  installLine,
  isBuilt,
  momentOf,
  moduleById,
  versionsFor,
} from './modules';
import { packageOf, shippedIn } from './release-record';
import { versionOf } from './publication';
import { SOLUTIONS } from './solutions';
import { SAMPLE_MARKER, importsOf, renderedSample, sampleFor } from './samples';
import { ROUTE_SEO } from '../seo/routes';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const REPO = join(SITE, '..');
const DIST = join(SITE, 'dist');
const built = existsSync(join(DIST, 'index.html'));

const RETIRED = '/docs/concepts/what-is-established';

function builtRoutes(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry === 'index.html') {
        const rel = relative(DIST, dirname(full));
        out.push(rel === '' ? '/' : `/${rel}`);
      }
    }
  };
  walk(DIST);
  return out.sort();
}

const html = (route: string): string =>
  readFileSync(join(DIST, route === '/' ? '' : route, 'index.html'), 'utf8');

/** What a visitor reads: inline tags vanish, block tags become a space. */
export function visibleText(page: string): string {
  return page
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?(?:a|code|strong|em|span|b|i|abbr|kbd|small|sup|sub)\b[^>]*>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&middot;|&#183;/g, '·')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

/* ── the categories that left, by shape ──────────────────────────────────── */

export const REMOVED: readonly { what: string; pattern: RegExp; routes: (r: string) => boolean }[] =
  [
    {
      what: 'a sentence grading the project',
      pattern:
        /lack of (?:production )?experience|in anger|worth being blunt|the honest (?:reason|answer|result|design)|honest about the (?:fit|ceiling)|we would rather|what we have not proven|drawn honestly/i,
      routes: () => true,
    },
    {
      what: 'the explanation of a missing sample',
      pattern:
        /cannot have a signature|adapters are not written|this page carries no (?:signature|measurements)/i,
      routes: () => true,
    },
    {
      what: 'a repository path cited as provenance',
      pattern:
        /packages\/payvol-[a-z-]+\/|tools\/audit|docs\/spike|fixtures\/|Read from packages|committed under/i,
      routes: (r) => !r.startsWith('/app'),
    },
    {
      what: 'an issue number',
      pattern: /\bissues?\s+#?\d+|\/issues\/\d+/i,
      routes: () => true,
    },
    {
      what: 'how something was measured',
      pattern:
        /capture-samples|read at build time|typed by hand|committed (?:fixtures|vector files)|our own measured run|We fetched the same settlement/i,
      routes: (r) => !r.startsWith('/app'),
    },
    {
      what: 'template phrasing',
      pattern: /\b\d+ of the six\b|\bThe six are \d+\b|\b\d+ of the network\b/i,
      routes: () => true,
    },
    {
      what: 'a missing possessive',
      pattern:
        /\b(?:payee|payer|adapter|target|executor|module|registry|wallet|participant) own\b|somebody else (?:judgement|software|business)|other people systems|accounting system decision|next module question|executor business/i,
      routes: () => true,
    },
    {
      what: 'a reader set the measurement disproved',
      pattern: /Visible to\s+payer,\s*payee(?!,)|everyone else: nothing/i,
      routes: () => true,
    },
  ];

describe('each removed category is recognised by its shape', () => {
  const planted: Record<string, string> = {
    'a sentence grading the project':
      'This is the situation where our lack of production experience matters most.',
    'the explanation of a missing sample':
      'The adapters are not written, and an API that does not exist cannot have a signature.',
    'a repository path cited as provenance':
      'Read from packages/payvol-conformance/fixtures/visibility-devnet.json',
    'an issue number': 'Progress is tracked in issue 171.',
    'how something was measured':
      'Every value on this row is read at build time from the committed fixtures.',
    'template phrasing': '4 of the six situations reach Verify.',
    'a missing possessive': 'Read on the payee own ledger.',
    'a reader set the measurement disproved': 'Visible to payer, payee',
  };

  for (const r of REMOVED) {
    it(`catches ${r.what}`, () => {
      expect(r.pattern.test(planted[r.what]!), planted[r.what]).toBe(true);
    });
  }

  it('lets the sentences that stay through', () => {
    const kept = [
      "Read on the payee's own ledger.",
      'Visible to payer, payee, registry',
      'no physical tag has been written in any test in this repository.',
      'The scripts are in examples/localnet-e2e/.',
      'Payvol classifies and hands over. The ERP closes.',
    ];
    for (const k of kept) {
      for (const r of REMOVED) expect(r.pattern.test(k), `${r.what}: ${k}`).toBe(false);
    }
  });
});

/* ── samples and install lines ───────────────────────────────────────────── */

describe('a module sample is a typechecked file, and imports what the page installs', () => {
  it('every sample file has its marker, and the marker is not rendered', () => {
    const dir = join(SITE, 'src', 'lib', 'product', 'samples');
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const source = readFileSync(join(dir, f), 'utf8');
      expect(source, f).toContain(SAMPLE_MARKER);
      expect(renderedSample(source)).not.toContain(SAMPLE_MARKER);
    }
  });

  for (const m of MODULES.filter((m) => shippedIn(m) !== null && m.id !== 'request')) {
    it(`${m.id}: the sample imports only from the package the page installs`, () => {
      const imports = importsOf(sampleFor(m.id));
      expect(imports.length).toBeGreaterThan(0);
      const pkg = shippedIn(m)!.pkg;
      for (const spec of imports) {
        expect(packageOf(spec as Parameters<typeof packageOf>[0]), spec).toBe(pkg);
      }
      expect(installLine([m])).toBe(`npm i ${pkg}`);
    });
  }

  it('a module no release carries has no install line', () => {
    expect(installLine([{ ...moduleById('connect'), carrier: null }])).toBeNull();
  });
});

/* ── the built site ──────────────────────────────────────────────────────── */

describe.skipIf(!built)('the built site', () => {
  const ROUTES = builtRoutes();
  const TEXT = new Map(ROUTES.map((r) => [r, visibleText(html(r))]));

  it('found the routes, so none of this is vacuous', () => {
    expect(ROUTES.length).toBeGreaterThan(25);
    for (const m of MODULES) expect(ROUTES).toContain(m.href);
    for (const s of SOLUTIONS) expect(ROUTES).toContain(s.href);
  });

  it('no page carries a maturity line', () => {
    const stray = ROUTES.filter(
      (r) => html(r).includes('data-maturity') || /\bMaturity\b/.test(TEXT.get(r)!),
    );
    expect(stray).toEqual([]);
  });

  it('only a module no code carries says it is not built, once, in its hero', () => {
    for (const m of MODULES) {
      const count = TEXT.get(m.href)!.split(NOT_BUILT_LINE).length - 1;
      expect(count, m.href).toBe(isBuilt(m) ? 0 : 1);
    }
    /* Every module has code since ADR-0131, so the rule is held by one made up. */
    expect(isBuilt({ ...MODULES[0]!, carrier: null })).toBe(false);
  });

  it('a module no code carries is spoken of in the future tense', () => {
    for (const module of MODULES.filter((m) => !isBuilt(m))) {
      expect(momentOf(module)).toMatch(/^will /);
      for (const [route, text] of TEXT) {
        expect(text, `${route}: ${module.name} ${module.moment}`).not.toContain(
          `${module.name} ${module.moment}`,
        );
        if (route === module.href) expect(text, route).not.toContain('It is part of');
      }
    }
  });

  it('a module that ships names its package and manifest version where it says what to install', () => {
    for (const m of MODULES) {
      const ships = shippedIn(m);
      const text = TEXT.get(m.href)!;
      if (!ships) {
        expect(html(m.href), m.href).not.toMatch(/data-version/);
        continue;
      }
      const version = `version ${versionOf(ships.pkg)}`;
      expect(versionsFor([m])).toBe(version);
      if (m.id === 'request') {
        // The request page installs two packages; the row names both, then the version.
        expect(text, m.href).toMatch(new RegExp(`Install [^·]*${ships.pkg}[^·]*, ${version}`));
      } else {
        expect(text, `${m.href} version beside the install line`).toContain(
          `${installLine([m])} ${version}`,
        );
      }
    }
  });

  it('no page writes a package and version as name@version, which the edge rewrites', () => {
    const wrong = ROUTES.filter((r) => /@payvol\/[a-z-]+@\d/.test(TEXT.get(r)!));
    expect(wrong).toEqual([]);
  });

  it('the landing no longer explains the method', () => {
    const landing = TEXT.get('/')!;
    for (const gone of [
      'Why you can check everything we say',
      'We have no logos to show you.',
      'This site publishes only what it can prove.',
      'Everything that has been measured',
    ]) {
      expect(landing, gone).not.toContain(gone);
    }
  });

  it('each module page says who it is for, and how to start', () => {
    for (const m of MODULES) {
      const page = html(m.href);
      expect(page, `${m.href} who it is for`).toMatch(/id="used-by"/);
      expect(page, `${m.href} how to start`).toMatch(/id="get-started"/);
      const install = installLine([m]);
      if (install === null) {
        expect(page, `${m.href} shows a sample for code no release carries`).not.toMatch(
          /class="pv-gs-code"/,
        );
      } else {
        expect(visibleText(page), `${m.href} install line`).toContain(install);
      }
    }
  });

  it('each solution page says how to start and what to install', () => {
    for (const s of SOLUTIONS) {
      const page = html(s.href);
      expect(page, s.href).toMatch(/id="get-started"/);
      const install = installLine(s.modules.map(moduleById));
      if (install !== null) expect(visibleText(page), s.href).toContain(install);
      expect(visibleText(page), s.href).not.toContain('Honest about the fit');
    }
  });

  it('no product or solution page implies production use', () => {
    for (const r of ROUTES.filter((r) => r.startsWith('/products') || r.startsWith('/solutions'))) {
      expect(TEXT.get(r)!, r).not.toMatch(/\bin production\b|production (?:use|traffic)/i);
    }
  });

  it('every removed category is absent from every route it applies to', () => {
    const found: string[] = [];
    for (const r of ROUTES) {
      for (const cat of REMOVED.filter((c) => c.routes(r))) {
        const m = cat.pattern.exec(TEXT.get(r)!);
        if (m) found.push(`${r}: ${cat.what}: «${m[0]}»`);
      }
    }
    expect(found, found.join('\n')).toEqual([]);
  });

  it('the kept sentences are still there, word for word', () => {
    const KEPT: readonly [string, string][] = [
      ['/app', 'No wallet we support reports the network it actually joined'],
      [
        '/app/pay',
        'signatureVerified: not-checked means nothing was cryptographically verified, and it is not a pass.',
      ],
      [
        '/docs/reference/carriers',
        'no physical tag has been written in any test in this repository.',
      ],
      [
        '/docs/operate/versioning',
        'That rule was written down after 0.1.1 shipped a changed function signature as a patch, which put a breaking change in front of anyone using a caret range without asking them.',
      ],
      [
        '/solutions/merchant-pos',
        'Customers need a wallet that reads the format Until wallets ship support, this works for customers who brought the right one. That is a real limit at a busy counter.',
      ],
      [
        '/solutions/merchant-pos',
        "There is no offline settlement The code works with your connection down; the payment still needs the customer's. A card machine degrades differently.",
      ],
      [
        '/solutions/merchant-pos',
        'Refunds are a separate flow A refund is a new request pointing back at the old one, and the link between them is designed rather than built.',
      ],
      [
        '/solutions/merchant-pos',
        'No terminal certification This is software reading a code, not a certified payment terminal. Where regulation demands one, it still does.',
      ],
    ];
    for (const [route, sentence] of KEPT) {
      expect(TEXT.get(route)!.replace(/× /g, ''), route).toContain(sentence);
    }
  });

  it('the retired page is gone from the build, the registry, the sitemap and every link', () => {
    expect(ROUTES).not.toContain(RETIRED);
    expect(ROUTE_SEO.map((r) => r.route)).not.toContain(RETIRED);
    for (const file of ['sitemap.xml', 'llms.txt']) {
      expect(readFileSync(join(DIST, file), 'utf8'), file).not.toContain(RETIRED);
    }
    const linking = ROUTES.filter((r) => html(r).includes(RETIRED));
    expect(linking).toEqual([]);
  });
});

/* The web server config is deployment infrastructure and is not part of this
   repository; where a checkout carries it, the redirect is checked here. */
const CADDY = join(REPO, 'deploy', 'caddy', 'payvol.caddy');

describe.skipIf(!existsSync(CADDY))('the retired address redirects to /docs in one hop', () => {
  const caddy = existsSync(CADDY) ? readFileSync(CADDY, 'utf8') : '';
  const matcher = /@retired path_regexp retired (\S+)/.exec(caddy);

  it('declares the matcher and a permanent redirect to /docs', () => {
    expect(matcher, 'no @retired matcher').not.toBeNull();
    expect(caddy).toMatch(/redir @retired \/docs 301/);
  });

  it('matches every form the page was served at, and nothing else', () => {
    const re = new RegExp(matcher![1]!);
    for (const form of ['', '/', '/index.html', '.md']) {
      expect(re.test(`${RETIRED}${form}`), form).toBe(true);
    }
    for (const other of ['/docs', '/docs/concepts/what-is-established-else', '/docs/quickstart']) {
      expect(re.test(other), other).toBe(false);
    }
  });

  it('comes before the trailing-slash and index.html rules, so no form takes two hops', () => {
    const at = caddy.indexOf('redir @retired');
    for (const later of [
      'redir @trailing_q',
      'redir @trailing ',
      'redir @index_q',
      'redir @index ',
    ]) {
      expect(at, later).toBeLessThan(caddy.indexOf(later));
    }
  });
});
