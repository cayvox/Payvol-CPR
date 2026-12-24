/**
 * The parts of the bar that decide something, and every address it names.
 *
 * What a pointer, a key and a finger do to it is only true in a browser. What
 * is held here is the judgement: when a hand is on its way into the panel, when
 * the bar leaves, and that no link names a page the registries do not have.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WIDE, isAway, isEntering, stepTo } from './calm-nav';
import {
  APP_LINK,
  CALM_MENUS,
  CALM_PAGES,
  FOOT_GROUPS,
  MENU_LENGTH,
  REPO_LINK,
  NPM_LINK,
  relFor,
} from './calm-links';
import { REPO_URL } from './nav-data';
import { MODULES, isBuilt } from './product/modules';
import { ROUTE_SEO } from './seo/routes';

describe('a hand on its way into the panel', () => {
  /* The bar's words stand at y 44; the panel starts at 88, its words at 80. */
  const edge = { y: 88, left: 80, right: 1360 };

  it('is believed when its line meets what the panel holds', () => {
    expect(isEntering({ x: 280, y: 44 }, { x: 380, y: 54 }, edge)).toBe(true);
    expect(isEntering({ x: 480, y: 44 }, { x: 440, y: 56 }, edge)).toBe(true);
  });

  it('is not believed when it only moves along the bar, or up, or rests', () => {
    expect(isEntering({ x: 280, y: 44 }, { x: 380, y: 46 }, edge)).toBe(false);
    expect(isEntering({ x: 280, y: 44 }, { x: 380, y: 40 }, edge)).toBe(false);
    expect(isEntering({ x: 280, y: 44 }, { x: 280, y: 44 }, edge)).toBe(false);
  });

  it('is there once it has crossed the edge', () => {
    expect(isEntering({ x: 280, y: 80 }, { x: 900, y: 90 }, edge)).toBe(true);
  });
});

describe('the bar', () => {
  it('stays at the top of the page, whichever way the reader goes', () => {
    expect(isAway(false, 300, 100)).toBe(false);
    expect(isAway(true, 300, 600)).toBe(false);
  });

  it('leaves on the way down and returns on the way up', () => {
    expect(isAway(false, 900, 800)).toBe(true);
    expect(isAway(true, 800, 900)).toBe(false);
  });

  it('does not answer to a resting hand', () => {
    expect(isAway(true, 898, 900)).toBe(true);
    expect(isAway(false, 902, 900)).toBe(false);
  });

  it('becomes the phone menu at one width, in the script and in the styles', () => {
    const css = readFileSync(new URL('../styles/landing/nav.css', import.meta.url), 'utf8');
    const from = Number(/min-width: ([\d.]+)em/.exec(WIDE)?.[1]);
    expect(css).toContain(`@media (max-width: ${from - 1 / 16}em)`);
  });
});

describe('stepping along a list', () => {
  it('stops at both ends and starts nowhere for what is not in it', () => {
    expect(stepTo(['a', 'b'], 'a', 1)).toBe('b');
    expect(stepTo(['a', 'b'], 'b', 1)).toBeUndefined();
    expect(stepTo(['a', 'b'], 'a', -1)).toBeUndefined();
    expect(stepTo(['a', 'b'], 'c', 1)).toBeUndefined();
  });
});

describe('what the menus and the footer name', () => {
  const routes = new Set(ROUTE_SEO.map((r) => r.route));
  const all = [
    ...CALM_MENUS.flatMap((m) => [...m.links, m.overview]),
    ...CALM_PAGES,
    ...FOOT_GROUPS.flatMap((g) => g.links),
    APP_LINK,
    REPO_LINK,
  ];

  it('gives every menu the same number of names, each of them once', () => {
    expect(CALM_MENUS).toHaveLength(3);
    for (const menu of CALM_MENUS) {
      expect(new Set(menu.links.map((l) => l.href)).size, menu.id).toBe(MENU_LENGTH);
    }
  });

  it('opens a page the site has, the repository, or a letter', () => {
    expect(all.length).toBeGreaterThan(40);
    const lost = all
      .map((l) => l.href)
      .filter((href) => !routes.has(href.replace(/#.*$/, '')))
      .filter((href) => ![REPO_URL, NPM_LINK.href].includes(href) && !href.startsWith('mailto:'));
    expect(lost).toEqual([]);
  });

  it('says which module is not built, and says it of no other', () => {
    const modules = CALM_MENUS.find((m) => m.id === 'products');
    const unbuilt = modules?.links.filter((l) => l.more?.includes('not built yet'));
    expect(unbuilt?.map((l) => l.label)).toEqual(
      MODULES.filter((m) => !isBuilt(m)).map((m) => m.name),
    );
  });

  it('marks only a link that leaves the site', () => {
    expect(relFor(REPO_URL)).toBe('noopener');
    expect(relFor('/docs')).toBeUndefined();
  });
});
