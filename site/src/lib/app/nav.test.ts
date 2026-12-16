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
import { ACTIONS, NOT_BUILT, everyBarEntryIsALink } from './nav';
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

  it('a not-built entry carries no href at all, rather than a disabled link', () => {
    for (const s of NOT_BUILT) expect(s.href, `${s.id} has an href`).toBeUndefined();
  });

  it('no id is used twice across the two lists', () => {
    const ids = [...ACTIONS, ...NOT_BUILT].map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the app names no module the site does not', () => {
  it('every module an action claims is in the site registry', () => {
    const known = new Set(MODULES.map((m) => m.id));
    for (const a of [...ACTIONS, ...NOT_BUILT]) {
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
 * NOTHING IN THE BAR IS A NON-LINK (ADR-0057).
 *
 * The bar used to carry two `<span>`s that looked like tabs and went nowhere,
 * which is what made it a promise board. This asserts the rule rather than the
 * current contents, so adding an hrefless entry to the bar fails here.
 */
describe('the top bar is links only', () => {
  it('every entry the bar renders has somewhere to go', () => {
    expect(everyBarEntryIsALink()).toBe(true);
    for (const a of ACTIONS) {
      expect(a.href, `${a.id} is in the bar with no href`).toBeDefined();
      expect(a.href).toMatch(/^\/app\//);
    }
  });

  it('the not-built entries are NOT in the bar', () => {
    const barIds = new Set(ACTIONS.map((a) => a.id));
    for (const n of NOT_BUILT) {
      expect(barIds.has(n.id), `${n.id} is still in the bar`).toBe(false);
    }
  });

  it('the shell renders the not-built entries in the page, not the nav', () => {
    const shell = readFileSync(
      new URL('../../components/app/AppShell.astro', import.meta.url),
      'utf8',
    );
    const nav = shell.slice(shell.indexOf('<nav'), shell.indexOf('</nav>'));
    expect(nav).not.toContain('NOT_BUILT');
    expect(shell).toContain('pva-notbuilt');
    /* The wording is a fact about today, not a date we do not have. */
    expect(shell).toContain('Not built yet');
    expect(shell).not.toMatch(/\bcoming soon\b/i);
  });
});
