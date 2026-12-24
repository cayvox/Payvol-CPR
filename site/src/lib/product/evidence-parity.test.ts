/**
 * Evidence parity, INVERTED.
 *
 * WHAT THIS USED TO ASSERT, and why it was wrong. It required that an available
 * module render at least one evidence surface on its product page: a module you
 * can install today, with nothing measured on its page, was treated as a claim
 * with no support. That reasoning is sound about a claim and wrong about a page.
 * A visitor deciding whether to care does not want a claim ledger, a citation
 * row, a measurement scope line, or a chip saying how many calls something took.
 * Those belong to a reader who has already decided to evaluate.
 *
 * SO IT NOW ASSERTS THE OPPOSITE, PER ROUTE KIND:
 *
 *   marketing      renders ZERO evidence surfaces and ZERO derived metrics
 *   documentation  not asserted here any more. It asserted that the claim ledger
 *                  at /docs/concepts/what-is-established rendered every
 *                  measurement's scope; ADR-0121 deleted that page.
 *   app            unchanged. A tool showing what it computed is not a claim,
 *                  so the console keeps every surface it has.
 *
 * THE METRICS ARE THE HALF THAT IS EASY TO MISS. Removing the citation row and
 * keeping the number would move us from "cited" to "asserted without support",
 * which is the category the whole discipline exists to prevent. So the marketing
 * direction checks for the NUMBERS as well as for the markers.
 *
 * Reads `site/dist`, so it checks what shipped rather than what a source file
 * intends.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODULES } from './modules';
import {
  EVIDENCE_SURFACES,
  METRIC_PATTERNS,
  evidenceSurfacesIn,
  metricsIn,
  renderedCopy,
  routeKind,
  unregisteredEvidenceMarkers,
} from './evidence-surfaces';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dist');
const built = existsSync(DIST);

function routes(): string[] {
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

const ALL = built ? routes() : [];
const htmlOf = (route: string): string =>
  readFileSync(join(DIST, route === '/' ? '' : route, 'index.html'), 'utf8');

describe('the evidence surface registry', () => {
  it('is a list, so a new surface registers rather than being exempted', () => {
    expect(EVIDENCE_SURFACES.length).toBeGreaterThan(0);
    for (const s of EVIDENCE_SURFACES) {
      expect(s.id).toMatch(/^[a-z-]+$/);
      expect(s.derivedFrom.length, `${s.id} does not say what it computes`).toBeGreaterThan(20);
    }
  });

  it('detects a surface only by its rendered marker', () => {
    const id = EVIDENCE_SURFACES[0]!.id;
    expect(evidenceSurfacesIn(`<div data-evidence="${id}">`)).toEqual([id]);
    expect(evidenceSurfacesIn('<div>no marker here</div>')).toEqual([]);
  });

  it('sorts routes into three kinds', () => {
    expect(routeKind('/')).toBe('marketing');
    expect(routeKind('/products/verify')).toBe('marketing');
    expect(routeKind('/solutions/treasury')).toBe('marketing');
    expect(routeKind('/how-it-works')).toBe('marketing');
    expect(routeKind('/docs')).toBe('documentation');
    expect(routeKind('/docs/quickstart')).toBe('documentation');
    expect(routeKind('/app/verify')).toBe('app');
  });

  it('reads rendered copy only, not stylesheets, scripts or comments', () => {
    /* A source note in `Scenarios.astro` reads "replaced at runtime by the
       measured one". It is a sentence about the code, not a claim to a reader,
       and it made an early version of this report a page that was clean. */
    expect(renderedCopy('<!-- measured on devnet -->').trim()).toBe('');
    expect(renderedCopy('<style>a{content:"2 calls"}</style>').trim()).toBe('');
    expect(metricsIn('<p>measured on DevNet</p>')).toEqual(['a measurement scope line']);
  });
});

describe('the marketing direction can fail', () => {
  /*
   * BOTH DIRECTIONS ARE SHOWN FAILING BEFORE EITHER IS TRUSTED. Without this,
   * "zero evidence on every marketing page" passes just as well against a
   * detector that never detects anything.
   */
  it('catches a surface a marketing page should not have', () => {
    const id = EVIDENCE_SURFACES[0]!.id;
    expect(evidenceSurfacesIn(`<main><div data-evidence="${id}">x</div></main>`)).toEqual([id]);
  });

  it('catches a marker with no value, which the registry alone cannot see', () => {
    expect(evidenceSurfacesIn('<div data-evidence>x</div>')).toEqual([]);
    expect(unregisteredEvidenceMarkers('<div data-evidence>x</div>')).toEqual(['(no value)']);
    expect(unregisteredEvidenceMarkers('<div data-evidence="made-up">x</div>')).toEqual([
      'made-up',
    ]);
    expect(
      unregisteredEvidenceMarkers(`<div data-evidence="${EVIDENCE_SURFACES[0]!.id}">`),
    ).toEqual([]);
  });

  it('catches every metric shape, one sentence each', () => {
    const shouldCatch = [
      '<p>42 conformance vectors you can run</p>',
      '<p>the payee read cost was 2 calls</p>',
      '<p>Measured on DevNet, 2026-08-27</p>',
      '<p>a participant with no query store</p>',
      '<p>captured on devnet, 2026-08-27</p>',
      '<p>request to record 5.7s</p>',
    ];
    expect(shouldCatch).toHaveLength(METRIC_PATTERNS.length);
    for (const html of shouldCatch) {
      expect(metricsIn(html), `"${html}" should have been caught`).not.toEqual([]);
    }
  });

  it('does not catch a page that merely describes what a module does', () => {
    /* The guard has to let the marketing copy through, which is the only reason
       it is worth having. "Six modules" is a composition, not a measurement. */
    expect(metricsIn('<p>Six modules. One profile underneath all of them.</p>')).toEqual([]);
    expect(metricsIn('<p>Read settlements on your own node.</p>')).toEqual([]);
  });
});

describe.skipIf(!built)('a marketing route renders no evidence and no metric', () => {
  const marketing = ALL.filter((r) => routeKind(r) === 'marketing');

  it('found marketing routes, so this is not vacuous', () => {
    expect(marketing.length).toBeGreaterThan(10);
  });

  it('no marketing route carries an evidence surface', () => {
    const wrong: string[] = [];
    for (const route of marketing) {
      const found = evidenceSurfacesIn(htmlOf(route));
      if (found.length) wrong.push(`${route} renders ${found.join(', ')}`);
    }
    expect(
      wrong,
      `a page a visitor reads before deciding to evaluate carries no evidence ` +
        `surface:\n  ${wrong.join('\n  ')}`,
    ).toEqual([]);
  });

  it('no route anywhere carries an unregistered evidence marker', () => {
    /* A valueless `data-evidence` is invisible to the registry and was hiding the
       largest surface on /products/request. Site wide, because the app is allowed
       its surfaces but not allowed unregistered ones. */
    const wrong: string[] = [];
    for (const route of ALL) {
      const found = unregisteredEvidenceMarkers(htmlOf(route));
      if (found.length) wrong.push(`${route} carries ${found.join(', ')}`);
    }
    expect(
      wrong,
      `a marker the registry cannot see exempts itself from every check:\n  ${wrong.join('\n  ')}`,
    ).toEqual([]);
  });

  it('no marketing route carries a derived metric', () => {
    const wrong: string[] = [];
    for (const route of marketing) {
      const found = metricsIn(htmlOf(route));
      if (found.length) wrong.push(`${route} carries ${found.join(', ')}`);
    }
    expect(
      wrong,
      `a page that drops the citation and keeps the number has moved from cited ` +
        `to merely asserted:\n  ${wrong.join('\n  ')}`,
    ).toEqual([]);
  });
});

describe.skipIf(!built)('a planned module shows no evidence of ANY kind', () => {
  const planned = MODULES.filter((m) => m.status === 'planned');

  it('leaves out exactly the modules that have code', () => {
    /* None is planned since ADR-0131. The rule stays for the next one. */
    expect(planned.map((m) => m.id)).toEqual(
      MODULES.filter((m) => m.carrier === null).map((m) => m.id),
    );
  });

  it('no route speaking for a planned module carries any surface', () => {
    /* Still asserted for the APP too, where the marketing rule does not reach:
       a console screen for code that has not run must measure nothing. */
    const wrong: string[] = [];
    for (const m of planned) {
      for (const route of [`/products/${m.id}`, `/app/${m.id}`].filter((r) => ALL.includes(r))) {
        const found = evidenceSurfacesIn(htmlOf(route));
        if (found.length) wrong.push(`${route} (${m.id} is planned) renders ${found.join(', ')}`);
      }
    }
    expect(
      wrong,
      `a page for code that has not run must carry no measurement of any ` +
        `kind:\n  ${wrong.join('\n  ')}`,
    ).toEqual([]);
  });
});
