/**
 * The styles every page shares arrive in one order. They were three imports, and
 * a page added elsewhere made the bundler put the bar before `.ld`, whose ground
 * then covered what scrolls under the bar on every page of the site.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = join(SITE, 'dist');
const files = (dir: string, ending: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith(ending));

describe('the shared styles', () => {
  it('are taken as one file by every page', () => {
    const src = join(SITE, 'src');
    const apart = files(src, '.astro').filter((f) =>
      /styles\/landing\/(nav|scenes)\.css/.test(readFileSync(join(src, f), 'utf8')),
    );
    expect(apart).toEqual([]);
  });

  it.skipIf(!existsSync(DIST))('stand in one order on every page that is built', () => {
    const barred = files(DIST, '.html')
      .map((f) => ({ f, html: readFileSync(join(DIST, f), 'utf8') }))
      .filter(({ html }) => html.includes('data-calm-nav'));
    expect(barred.length).toBeGreaterThan(20);
    expect(barred.filter(({ html }) => html.indexOf('.ld{') > html.indexOf('.ld-nav{'))).toEqual(
      [],
    );
  });
});
