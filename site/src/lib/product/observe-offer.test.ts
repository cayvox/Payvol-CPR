/** The Observe page tells the site's one payment, and names what is not it. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { days, facts } from './observe-offer';
import { see } from './observe-run';
import { offer, taken, weighed } from './products-payment';
import { terms, termsDigest } from './route-request';

const source = (file: string) =>
  readFileSync(
    new URL(`../../components/landing/observe/${file}`, import.meta.url),
    'utf8',
  ).replace(/\s+/g, ' ');

describe('the offer on the Observe page', () => {
  it('is INV-0045, offered on 30 Aug 2026 and accepted on 1 Sep 2026', () => {
    expect(terms.reference).toBe('INV-0045');
    expect(days).toEqual({ offered: '30 Aug 2026', ended: '1 Sep 2026' });
    expect(facts.offeredAt.slice(0, 10)).toBe('2026-08-30');
    expect(facts.endedAt.slice(0, 10)).toBe('2026-09-01');
  });

  it('carries the digest every other page prints for it', () => {
    expect(facts.digest).toBe(termsDigest);
    expect(facts.digest).toBe(weighed.record.requestDigest);
    expect(facts.digest).toMatch(/^8bbedc49.*b63fac78$/);
  });

  it('reads as it does on the Modules page, before and after', () => {
    expect(see(facts, null)).toMatchObject({ lifecycle: offer.lifecycle, arrived: offer.arrived });
    expect(see(facts, 'accept')).toMatchObject({
      lifecycle: taken.lifecycle,
      arrived: taken.arrived,
    });
  });
});

describe('the words around it', () => {
  it('put the invoice number on the payee’s side only, because the draft keeps it off the ledger', () => {
    const page = source('Fall.astro');
    const [air, land] = page.slice(page.indexOf('<div class="ob-air">')).split('class="ob-land"');
    expect(air).not.toContain('example.invoice');
    expect(land).toContain('example.invoice');
  });

  it('open the empty list on its condition, and never read a yes as "nothing arrived"', () => {
    const page = source('History.astro');
    expect(page).toContain('Say no payment had come for');
    expect(page).toContain('It checks the due date alone, so keep the whole period.');
    expect(page.slice(page.indexOf('data-answer="true"'))).not.toMatch(/nothing arrived/i);
  });

  it('say what it does not do', () => {
    expect(source('Build.astro')).toContain('Observe fetches nothing and stores nothing.');
  });
});
