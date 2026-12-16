/**
 * The app and the site describe the same six modules, from one file.
 *
 * WHAT GOES WRONG WITHOUT THIS. Status was already centralised once, because
 * two `modules` arrays meant two chances to describe the same module
 * differently and the one thing a reader most needs to trust on a product site
 * is whether a thing exists. The app is the third place that would have grown
 * its own copy: its shell had a hand written nav list with its own labels and
 * its own idea of what was locked, and nothing connected that to the site's
 * registry at all.
 *
 * So the app reads `lib/product/modules.ts`, the same file the landing and the
 * products index read, and these assert it. A status the app names that the site
 * does not is a build failure, not a review comment.
 */
import { describe, expect, it } from 'vitest';

import { MODULES } from '../product/modules';
import { APP_MODULES, appModuleById } from './modules';

describe('the app reads the site module registry', () => {
  it('names exactly the modules the site names, in the same order', () => {
    expect(APP_MODULES.map((m) => m.id)).toEqual(MODULES.map((m) => m.id));
  });

  it('never invents a status the site does not carry', () => {
    const known = new Set(['available', 'in-development', 'planned']);
    for (const m of APP_MODULES) {
      expect(known, `${m.id} has status "${m.status}"`).toContain(m.status);
    }
  });

  it('carries the site status verbatim, module by module', () => {
    for (const site of MODULES) {
      expect(appModuleById(site.id).status, `${site.id}`).toBe(site.status);
    }
  });

  it('takes its label from the site name rather than a second spelling', () => {
    for (const site of MODULES) {
      expect(appModuleById(site.id).label).toBe(site.name);
    }
  });
});

describe('a module route is offered only when it exists', () => {
  /*
   * The rule this encodes, from ADR-0050 and the shell's own earlier note: a
   * screen that needs a connection, or that has no page behind it, renders
   * LOCKED and carries no href. A locked entry with an href is the failure
   * worth testing for, because it is a link a visitor can follow to nothing.
   */
  it('every unlocked module has an href, and every locked one has none', () => {
    for (const m of APP_MODULES) {
      if (m.locked) expect(m.href, `${m.id} is locked but linkable`).toBeUndefined();
      else expect(m.href, `${m.id} is unlocked but has no href`).toBeTruthy();
    }
  });

  it('a planned module is always locked, because there is no code behind it', () => {
    for (const m of APP_MODULES) {
      if (m.status === 'planned') expect(m.locked, `${m.id} is planned but unlocked`).toBe(true);
    }
  });

  it('at least one module is reachable, or the app has no content', () => {
    expect(APP_MODULES.filter((m) => !m.locked).length).toBeGreaterThan(0);
  });

  it('every href points under /app/', () => {
    for (const m of APP_MODULES) {
      if (m.href) expect(m.href.startsWith('/app')).toBe(true);
    }
  });
});
