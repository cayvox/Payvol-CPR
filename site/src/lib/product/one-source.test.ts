/**
 * Every page says the same thing about a fact, and it is what the source says.
 *
 * WHY THIS EXISTS. The pre-publish audit read the built site as a stranger and
 * found the same facts stated differently on different pages:
 *
 *   - Route, Observe and Reconcile. The landing said three modules were in
 *     development; `/how-it-works` said Route was "planned rather than built";
 *     the `/solutions` table announced each of the three as "available"; the
 *     merchant page chipped Route "in development" and then said it "is planned
 *     and not built".
 *   - The shipped profile's vector count: 59 on `/products/request`, 62 on
 *     every other page that counts.
 *   - The shipped profile's state: "sealed" on `/products/request`, "shipped
 *     and deprecated" on the versioning page.
 *
 * THE STATUS HALF CHANGED SHAPE (ADR-0122). No page states a stage any more:
 * not "Available", not "In development", not "Planned". What a page may say
 * about a module is whether it is built, and only a module that is not built
 * says anything ("Not built yet"). So the status collector now looks for any
 * stage wording at all and fails on one, and checks every "not built yet" it
 * finds against the registry's carrier.
 *
 * A registry test cannot catch that, because the registry was right. The
 * disagreement lived in sentences and table cells that had copied a fact once
 * and never read it again. So this reads the BUILT pages, collects every claim a
 * visitor can read about each fact, and fails when two pages disagree or when
 * any page disagrees with the source: `modules.ts` for status, `profiles.ts`
 * for counts and state.
 *
 * WHAT IT COLLECTS, and the limit of it. Claims are recognised by their shape:
 * a module name beside a status word in a chip or a table cell, a module named
 * in a sentence that states its status, a count of vectors, a state word
 * attached to profile 0.1. A new shape of sentence would pass unseen, which is
 * why the positive checks below also require the collector to have found claims
 * on the pages known to carry them: a collector that silently finds nothing is a
 * test that cannot fail.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODULES, isBuilt } from './modules';
import { SHIPPED_PROFILE, DRAFT_PROFILE } from './profiles';
import { ROUTE_SEO } from '../seo/routes';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DIST = join(SITE, 'dist');
const built = existsSync(join(DIST, 'index.html'));

const text = (route: string): string =>
  readFileSync(join(DIST, route === '/' ? '' : route, 'index.html'), 'utf8')
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&middot;|&#183;/g, '·')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');

const NAMES = MODULES.map((m) => m.name);
const NAME = `(${NAMES.join('|')})`;

export interface Claim {
  route: string;
  subject: string;
  value: string;
  evidence: string;
}

const STAGE = '(available|in development|planned and not built|planned rather than built|planned)';

/**
 * Every stage a page states about a module, in any shape this site has used.
 * None is allowed (ADR-0122). Exported so the shapes are testable.
 */
export function stageClaims(route: string, page: string, html = ''): Claim[] {
  const out: Claim[] = [];
  const add = (subject: string, value: string, evidence: string) =>
    out.push({
      route,
      subject,
      value: value.toLowerCase(),
      evidence: evidence.trim().slice(0, 140),
    });

  // A chip, a cell or a parenthesis: "Route · in development", "Route, available", "Route (planned)".
  for (const m of page.matchAll(new RegExp(`\\b${NAME}\\s*(?:·|,|\\()\\s*${STAGE}\\b`, 'gi'))) {
    add(m[1]!, m[2]!, m[0]);
  }
  // A sentence: "Route, which would let one code offer several ways to settle, is planned."
  for (const m of page.matchAll(
    new RegExp(`\\b${NAME}, which [^.]{0,160}?, (?:is|are) ${STAGE}\\b`, 'g'),
  )) {
    add(m[1]!, m[2]!, m[0]);
  }
  // A tally of stages: "2 available, 3 in development, 1 planned". A list, so the
  // docs index's "8 pages written, 21 planned", which counts pages, is not one.
  for (const m of page.matchAll(
    /\b\d+ (available|in development|planned)(?:, \d+ (?:available|in development|planned))+/gi,
  )) {
    add('(count)', m[1]!, m[0]);
  }
  // "in development" is a stage wherever it appears on this site.
  for (const m of page.matchAll(/\bin development\b/gi)) add('(anywhere)', m[0], m[0]);
  // A stage chip or status span in the markup, whatever text surrounds it.
  for (const m of html.matchAll(
    /class="[^"]*(?:pv-ds-chip|pv-pc-status)[^"]*"[^>]*>\s*(Available|In development|Planned)\s*</g,
  )) {
    add('(chip)', m[1]!, m[0]);
  }
  for (const m of html.matchAll(/data-status="(available|in-development|planned)"/g)) {
    add('(attribute)', m[1]!, m[0]);
  }
  return out;
}

/** Every module a page says is not built. Each must be a module no code carries. */
export function notBuiltClaims(route: string, page: string): Claim[] {
  const out: Claim[] = [];
  for (const m of page.matchAll(
    new RegExp(`\\b${NAME}\\s*(?:·|,|\\()\\s*(?:used,\\s*)?not built yet\\b`, 'gi'),
  )) {
    out.push({ route, subject: m[1]!, value: 'not built', evidence: m[0] });
  }
  return out;
}

/** Every vector count on one page, attributed to the profile named just before it. */
export function countClaims(route: string, page: string): Claim[] {
  const out: Claim[] = [];
  for (const m of page.matchAll(
    /(\d+)\s+(?:conformance\s+)?(?:vectors|cases an implementation must pass)\b/g,
  )) {
    const before = page.slice(Math.max(0, (m.index ?? 0) - 90), m.index);
    const profile = /draft/i.test(before) ? DRAFT_PROFILE.version : SHIPPED_PROFILE.version;
    out.push({
      route,
      subject: profile,
      value: m[1]!,
      evidence: (before + m[0]).trim().slice(-140),
    });
  }
  return out;
}

/** Every state word attached to the shipped profile on one page. */
export function stateClaims(route: string, page: string): Claim[] {
  const out: Claim[] = [];
  const version = SHIPPED_PROFILE.version.replace('.', '\\.');
  for (const m of page.matchAll(new RegExp(`\\bv?${version}(?![.\\d])[^.]{0,40}`, 'gi'))) {
    for (const w of m[0].matchAll(/\b(sealed|deprecated|frozen|stable|superseded)\b/gi)) {
      out.push({
        route,
        subject: SHIPPED_PROFILE.version,
        value: w[1]!.toLowerCase(),
        evidence: m[0],
      });
    }
  }
  return out;
}

const fmt = (claims: Claim[]) =>
  claims.map((c) => `  ${c.route}: ${c.subject} = ${c.value}   «${c.evidence}»`).join('\n');

describe('the collector recognises the shapes it claims to', () => {
  it('every stage shape this site has used is caught', () => {
    const page =
      'Route · in development. Observe, available. Connect (planned). Route, which would let one ' +
      'code offer several ways to settle, is planned and not built. 2 available, 3 in development.';
    const html = '<span class="pv-ds-chip ok">Available</span><a data-status="planned">';
    const got = stageClaims('/x', page, html).map((c) => `${c.subject}=${c.value}`);
    expect(got).toEqual([
      'Route=in development',
      'Observe=available',
      'Connect=planned',
      'Route=planned and not built',
      '(count)=available',
      '(anywhere)=in development',
      '(anywhere)=in development',
      '(chip)=available',
      '(attribute)=planned',
    ]);
  });

  it('the words a page may use are not stages', () => {
    const page =
      'Connect is not built yet; the other five install from npm. Connect · not built yet. ' +
      'Route and Connect (not built yet) are not in the four beats above. 8 pages written, 21 planned.';
    expect(stageClaims('/x', page, '<span class="pv-pc-status">Not built yet</span>')).toEqual([]);
  });

  it('not built yet is attributed to the module it names', () => {
    const page = 'Connect · not built yet. Connect, used, not built yet. Route (not built yet).';
    expect(notBuiltClaims('/x', page).map((c) => c.subject)).toEqual([
      'Connect',
      'Connect',
      'Route',
    ]);
  });

  it('a count is attributed to the profile named before it', () => {
    const page =
      'Profile 0.1 is pinned by 62 conformance vectors. The draft profile, its 84 vectors.';
    expect(countClaims('/x', page).map((c) => `${c.subject}=${c.value}`)).toEqual([
      `${SHIPPED_PROFILE.version}=62`,
      `${DRAFT_PROFILE.version}=84`,
    ]);
  });

  it('a state word on 0.1 is collected, and 0.1.1 is not 0.1', () => {
    const page = 'v0.1, sealed · CIP. 0.1.1 is deprecated and points at 0.2.0.';
    expect(stateClaims('/x', page).map((c) => c.value)).toEqual(['sealed']);
  });
});

describe.skipIf(!built)(
  'every built page agrees with the source, and so with every other page',
  () => {
    const raw = (route: string) =>
      readFileSync(join(DIST, route === '/' ? '' : route, 'index.html'), 'utf8');
    const pages = ROUTE_SEO.map((r) => ({
      route: r.route,
      page: text(r.route),
      html: raw(r.route),
    }));

    it('no page states a stage', () => {
      const claims = pages.flatMap((p) => stageClaims(p.route, p.page, p.html));
      expect(claims, `no page states a module's stage (ADR-0122):\n${fmt(claims)}`).toEqual([]);
    });

    it('every "not built yet" names a module no code carries, and the matrix says it', () => {
      const claims = pages.flatMap((p) => notBuiltClaims(p.route, p.page));
      // A collector that found nothing is a test that cannot fail.
      expect(claims.some((c) => c.route === '/solutions')).toBe(MODULES.some((m) => !isBuilt(m)));
      const wrong = claims.filter((c) => isBuilt(MODULES.find((m) => m.name === c.subject)!));
      expect(wrong, `these pages say a built module is not built:\n${fmt(wrong)}`).toEqual([]);
    });

    it('vector counts', () => {
      const claims = pages.flatMap((p) => countClaims(p.route, p.page));
      expect(claims.length).toBeGreaterThan(0);
      const expected: Record<string, number> = {
        [SHIPPED_PROFILE.version]: SHIPPED_PROFILE.vectors,
        [DRAFT_PROFILE.version]: DRAFT_PROFILE.vectors,
      };
      const wrong = claims.filter((c) => Number(c.value) !== expected[c.subject]);
      expect(wrong, `these pages state a vector count the suite does not:\n${fmt(wrong)}`).toEqual(
        [],
      );
    });

    it('the shipped profile state', () => {
      const claims = pages.flatMap((p) => stateClaims(p.route, p.page));
      expect(claims.length).toBeGreaterThan(0);
      const allowed = new Set(SHIPPED_PROFILE.label.toLowerCase().match(/[a-z]+/g));
      const wrong = claims.filter((c) => !allowed.has(c.value));
      expect(
        wrong,
        `the shipped profile is "${SHIPPED_PROFILE.label}"; these pages say otherwise:\n${fmt(wrong)}`,
      ).toEqual([]);
    });
  },
);
