/**
 * The words of the Route page as built: what it may say about the one payment,
 * and what it may not say about a route. It needs `site/dist` and skips without it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../dist/products/route/index.html',
);
const built = existsSync(FILE);

describe.skipIf(!built)('the words of the Route page', () => {
  const html = built ? readFileSync(FILE, 'utf8') : '';
  const main = html.slice(html.indexOf('id="rt-title"'), html.indexOf('id="get-started"'));
  const words = main
    .replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,.])/g, '$1');

  it('say the invoice really settled late', () => {
    expect(words).toContain('INV-0045 really settled a day late.');
    expect(words).toContain('A day late, 1 Sep');
  });

  it('give the euros to another invoice', () => {
    const owed = words.slice(words.indexOf('Owed in euros.'));
    expect(owed).toContain('INV-0046');
    expect(owed).not.toContain('INV-0045');
  });

  it('say that Payvol does not do the paying, and name no provider, price or time', () => {
    expect(words).toContain('Your wallet or provider does the paying.');
    expect(words).not.toMatch(/\bfees?\b|\bcheap|\bfast|\d+ ?(?:min|sec|minute|second|hour)s?\b/i);
  });

  it('write the limit as large as the claim', () => {
    expect(words).toContain('Someone can still type APPROVED into a description.');
  });
});
