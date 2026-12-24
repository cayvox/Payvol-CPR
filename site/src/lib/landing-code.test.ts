import { describe, expect, it } from 'vitest';
import { cutAtNumber, tellCalls } from './landing-code';
import { requestWith } from './landing-end';
import { input, uri } from './landing-page';

const tell = (amount: string, reference: string) => tellCalls(input, amount, reference);

describe('the three calls', () => {
  it('give back the line, the number and true', () => {
    expect(tell('1250.00', 'INV-0045')).toEqual([
      { is: 'gives', text: uri, over: '' },
      { is: 'gives', text: 'INV-0045', over: '' },
      { is: 'gives', text: 'true', over: '' },
    ]);
  });
  it('read back exactly what was typed', () => {
    for (const typed of ['ACME & Co 7', '2026/118', 'Fatura Ğ-12', '100%'])
      expect(tell('1250.00', typed)[1]!.text).toBe(typed);
  });
  it('say false, with the code, rather than that something was thrown', () => {
    expect(tell('1,250', 'INV-0045')[2]).toEqual({
      is: 'false',
      text: 'false',
      over: 'BAD_AMOUNT',
    });
  });
  it('say what a missing number reads back as', () => {
    expect(tell('1250.00', '')[1]!.text).toBe('undefined');
  });
  it('cut the line at the number', () => {
    expect(cutAtNumber(uri)).toEqual([uri.slice(0, -8), 'INV-0045']);
    expect(cutAtNumber('canton:x')).toEqual(['canton:x', '']);
  });
});

describe('the number typed at the end of the page', () => {
  it('goes along in the fragment, where no server is sent it', () => {
    const to = new URL(requestWith(' 2026/118 & B+1 '), 'https://example.test');
    expect(to.pathname + to.search).toBe('/app/request');
    expect(new URLSearchParams(to.hash.slice(1)).get('reference')).toBe('2026/118 & B+1');
  });
  it('is left out when there is none', () => {
    expect(requestWith('  ')).toBe('/app/request');
    /* The amount typed on the page used to be left behind. */
    const both = new URL(requestWith('A 1', ' 640.00 '), 'https://example.test');
    expect(Object.fromEntries(new URLSearchParams(both.hash.slice(1)))).toEqual({
      reference: 'A 1',
      amount: '640.00',
    });
  });
});
