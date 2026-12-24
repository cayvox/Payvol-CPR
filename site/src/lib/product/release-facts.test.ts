/**
 * Facts about what ships are read from the packages, never typed.
 *
 * WHY THIS EXISTS. The site said five things that were false on the day it was
 * audited, and every one of them was a sentence somebody had typed:
 *
 *   - "It is not published yet, so there is nothing to install", on Route,
 *     Observe and Reconcile, while the functions those pages import shipped in
 *     `@payvol/core/draft02` on npm.
 *   - "There is no code behind these two", in the app, covering Reconcile, whose
 *     `reconcile()` shipped.
 *   - "4 pages written, 30 planned", while ten documentation pages were live,
 *     because `written: true` was typed on four of them.
 *   - "A package at 0.3.x", on the versioning page, with the packages at 0.4.
 *   - "Both packages are version 0.0.0 and npm returns a 404", on the evidence
 *     page, with four packages on the registry.
 *
 * Each now derives from the source the rest of the site already reads: the
 * package manifests for versions, the package entry points for what is carried,
 * `RELEASE` for whether a release happened, and the routes registry for which
 * documentation pages exist. These tests fail when a sentence is typed back in.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODULES, versionsFor } from './modules';
import { shippedIn } from './release-record';
import { versionOf } from './publication';
import { ALL_PAGES } from '../docs/nav';
import { ROUTE_SEO } from '../seo/routes';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DIST = join(SITE, 'dist');
const built = existsSync(join(DIST, 'index.html'));
const html = (route: string): string =>
  readFileSync(join(DIST, route === '/' ? '' : route, 'index.html'), 'utf8');
/** Source with its comments removed, so a guard checks code and not the history a comment quotes. */
const code = (path: string): string =>
  readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
const text = (route: string): string =>
  html(route)
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');

describe('what a module page says to install is read from the release record', () => {
  it('found modules to check', () => {
    expect(MODULES.length).toBe(6);
  });

  for (const module of MODULES) {
    const ships = shippedIn(module);

    it(`${module.id}: never says "not published" while its code ships`, () => {
      const note = versionsFor([module]);
      if (ships) {
        expect(note, `${module.id} names the manifest version`).toBe(
          `version ${versionOf(ships.pkg)}`,
        );
      } else {
        expect(note, `${module.id} ships nothing, so it names no version`).toBeNull();
      }
    });
  }

  it('the modules whose pages were wrong do ship, in the draft entry point', () => {
    for (const id of ['route', 'observe', 'reconcile']) {
      const module = MODULES.find((m) => m.id === id);
      expect(module, id).toBeDefined();
      expect(shippedIn(module!)?.entry, id).toBe('@payvol/core/draft02');
    }
  });

  it('no note is a typed sentence about publication', () => {
    expect(code(join(SITE, 'src', 'lib', 'product', 'modules.ts'))).not.toContain(
      'It is not published yet',
    );
  });
});

describe('a documentation page is written when the routes registry has it', () => {
  const docRoutes = ROUTE_SEO.map((r) => r.route).filter((r) => r.startsWith('/docs/'));

  it('every registered docs route is in the tree, and nothing else is', () => {
    expect(ALL_PAGES.map((p) => p.href).sort()).toEqual([...docRoutes].sort());
  });

  it('the nav source types no written flag', () => {
    expect(code(join(SITE, 'src', 'lib', 'docs', 'nav.ts'))).not.toMatch(/written:\s*(true|false)/);
  });
});

describe.skipIf(!built)('the built pages carry the derived facts', () => {
  const [major, minor] = versionOf('@payvol/core').split('.');

  it('versioning names the package line the manifest is on', () => {
    const page = text('/docs/operate/versioning');
    expect(page).toContain(`A package at ${major}.${minor}.x`);
    expect(page).not.toMatch(new RegExp(`A package at (?!${major}\\.${minor}\\.x)\\d+\\.\\d+\\.x`));
  });

  it('the docs index lists every page, and announces none that is not there', () => {
    const index = text('/docs');
    for (const page of ALL_PAGES) expect(index).toContain(page.title);
    expect(index).not.toMatch(/\b(planned|coming soon|not written|not built)\b/i);
  });

  it('no page says the packages are unpublished while they are published', () => {
    for (const r of ROUTE_SEO) {
      expect(text(r.route), r.route).not.toMatch(/version 0\.0\.0 and npm returns a 404/);
      expect(text(r.route), r.route).not.toContain('It is not published yet');
    }
  });
});
