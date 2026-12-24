/**
 * The navigation cannot promise a route that does not exist, or name a module
 * the site does not have.
 *
 * Both halves have bitten this repository. The nav once carried labels and lock
 * states connected to the site's registry by nothing, and the site named six
 * modules while the app named four screens under two headings that appear
 * nowhere else. ADR-0052 replaced the module nav with an action nav, which
 * removes the one to one mapping but not the obligation, so the obligation is
 * asserted here instead.
 */
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readFileSync } from 'node:fs';
import { ACTIONS } from './nav';
import { MODULES } from '../product/modules';

const PAGES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'pages');

describe('every tab resolves to a page that exists', () => {
  it('has actions to check', () => {
    /* Four since ADR-0097. Proof and Spec were removed from the bar AND their
       routes deleted, so the count below is not a threshold that was lowered to
       fit -- the next assertion checks a page file exists behind every one. */
    expect(ACTIONS.length).toBe(4);
  });

  it('each action has a page file behind its href', () => {
    for (const a of ACTIONS) {
      expect(a.href, `${a.id} has no href`).toBeDefined();
      const route = (a.href as string).replace(/^\/app\/?/, '');
      const file = route === '' ? join(PAGES, 'app.astro') : join(PAGES, 'app', `${route}.astro`);
      expect(existsSync(file), `${a.href} has no page at ${file}`).toBe(true);
    }
  });

  it('no id is used twice', () => {
    const ids = ACTIONS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the app names no module the site does not', () => {
  it('every module an action claims is in the site registry', () => {
    const known = new Set(MODULES.map((m) => m.id));
    for (const a of ACTIONS) {
      for (const id of a.modules) {
        expect(known.has(id), `${a.id} names module "${id}", which the site does not have`).toBe(
          true,
        );
      }
    }
  });

  it('the check would fail on an invented module', () => {
    const known = new Set(MODULES.map((m) => m.id));
    expect(known.has('settlement-engine')).toBe(false);
  });
});

/*
 * NOTHING IN THE BAR IS A NON-LINK (ADR-0057). It used to carry two `<span>`s
 * that looked like tabs and went nowhere.
 */
describe('the bar', () => {
  const shell = readFileSync(
    new URL('../../components/app/AppShell.astro', import.meta.url),
    'utf8',
  );

  it('is links only, each into the app', () => {
    for (const a of ACTIONS) expect(a.href).toMatch(/^\/app\/[a-z]+$/);
  });

  it('puts what a payer and a payee do first, and Verify apart from it', () => {
    expect(ACTIONS.map((a) => a.id)).toEqual(['request', 'pay', 'match', 'verify']);
    expect(ACTIONS.filter((a) => a.apart).map((a) => a.id)).toEqual(['verify']);
  });

  it('names nothing as unfinished', () => {
    expect(shell).not.toMatch(/not built|coming soon|\bsoon\b/i);
  });

  it('gives each page its own drawn icon, so the phone tabs can be told apart', () => {
    expect(new Set(ACTIONS.map((a) => a.icon)).size).toBe(ACTIONS.length);
  });
});
