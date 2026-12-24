import { describe, expect, it } from 'vitest';
import { ownFiles } from '../../../scripts/page-dates.mjs';
import { INDEXABLE } from './routes';

describe('the files whose history dates a page', () => {
  const own = ownFiles(INDEXABLE.map((r) => r.route)) as Map<string, string[]>;

  it('holds the sections a page is made of, not only the page file', () => {
    expect(own.get('/products/request')).toContain(
      'site/src/components/landing/request/Code.astro',
    );
    expect(own.get('/solutions/treasury')!.length).toBeGreaterThan(4);
  });

  it('leaves out what the whole site shares, and every style', () => {
    for (const [route, files] of own) {
      expect(files.length, route).toBeGreaterThan(0);
      for (const file of files)
        expect(file, route).not.toMatch(/\.css$|\/Header\.astro$|\/Icon\.astro$|\/layouts\/Base/);
    }
  });
});
