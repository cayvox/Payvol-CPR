/** What a person can type into Request, and that none of it becomes a bad link. */
import { describe, expect, it } from 'vitest';
import { validate } from '@payvol/core';

import {
  amountProblem,
  amountReadings,
  dayFromNow,
  dayInWords,
  endOfDay,
  expiryProblem,
  readForm,
  recipientProblem,
} from './form';
import { REGISTRY_SOURCE, instrumentString } from './instruments';

const NOW = new Date('2026-12-24T09:00:00Z');
const PARTY = `alice::1220${'a'.repeat(64)}`;
const GOOD = {
  amount: '25.50',
  instrument: instrumentString(REGISTRY_SOURCE),
  reference: 'INV-1',
  expiry: '2027-01-31T12:00:00Z',
  recipient: PARTY,
};

describe('an amount', () => {
  it.each([
    ['25,50', ['25.50']],
    ['1.234,56', ['1234.56']],
    ['1,234.56', ['1234.56']],
    ['1 234.56', ['1234.56']],
    ["1'234.56", ['1234.56']],
    ['1.234.567', ['1234567']],
    ['1,234,567', ['1234567']],
    ['25.50 CC', ['25.50']],
    ['$25', ['25']],
    ['.5', ['0.5']],
    ['5.', ['5']],
  ])('%s is refused, and %j is offered', (typed, offers) => {
    expect(amountProblem(typed)?.offers).toEqual(offers);
  });

  it('offers both readings when there are two, and picks neither', () => {
    expect(amountReadings('1,234')).toEqual(['1234', '1.234']);
  });

  it.each(['-5', '1e3', '0', '0.00', '12,34,56', 'ten', '1.2,3.4', '--'])(
    '%s is refused with nothing guessed',
    (typed) => {
      const found = amountProblem(typed);
      expect(found).not.toBeNull();
      expect(found?.offers).toEqual([]);
    },
  );

  it.each(['1', '1.234', '0.0000000001', '123456789012345678.1234567890'])(
    '%s can be used as typed',
    (typed) => expect(amountProblem(typed)).toBeNull(),
  );

  it('may be left out, and then it is the payer’s to enter', () => {
    expect(amountProblem('  ')).toBeNull();
  });

  it('with more decimal places than the asset has is refused, never rounded', () => {
    const found = amountProblem('1.123', { decimals: 2, symbol: 'X' });
    expect(found?.text).toContain('not rounded');
    expect(found?.offers).toEqual([]);
  });

  it('every reading offered is one the package accepts', () => {
    for (const typed of ['25,50', '1.234,56', '1,234', '1 000', '.5', '€1.000,00']) {
      const offers = amountReadings(typed);
      expect(offers.length).toBeGreaterThan(0);
      for (const amount of offers) {
        expect(readForm({ ...GOOD, amount }, NOW).problems.size, amount).toBe(0);
      }
    }
  });
});

describe('a deadline', () => {
  it.each(['', 'tomorrow', '31.01.2027', '2027-01-31', '2027-01-31T12:00:00'])(
    '"%s" is refused',
    (typed) => expect(expiryProblem(typed, NOW)).not.toBeNull(),
  );
  it('that has passed says so', () => {
    expect(expiryProblem('2026-12-24T08:59:00Z', NOW)?.text).toContain('in the future');
    expect(expiryProblem('2026-12-24T09:01:00Z', NOW)).toBeNull();
  });
});

describe('a day picked instead of a timestamp', () => {
  const NOW = new Date('2026-12-24T22:30:00Z');

  it('is counted in UTC and runs to the end of that day', () => {
    expect(dayFromNow(NOW, 30)).toBe('2027-01-23');
    expect(endOfDay('2027-01-23')).toBe('2027-01-23T23:59:59Z');
    expect(endOfDay('')).toBe('');
  });

  it('is said in words, and never as another day', () => {
    expect(dayInWords('2027-01-23')).toBe('23 January 2027');
    expect(dayInWords(endOfDay('2027-01-23'))).toBe('23 January 2027');
    expect(dayInWords('nonsense')).toBe('nonsense');
  });
});

describe('a payee', () => {
  it('has to be a whole party id', () => {
    expect(recipientProblem('alice', NOW)?.text).toContain('it is a name, then "::"');
    expect(recipientProblem('alice::1220be58', NOW)?.text).toContain('8 hex characters');
    expect(recipientProblem('', NOW)?.text).toContain('Enter the party id');
    expect(recipientProblem(PARTY, NOW)).toBeNull();
  });
});

describe('the form as a whole', () => {
  it('makes a request the package accepts without a warning', () => {
    const { request, problems } = readForm({ ...GOOD, label: 'Studio', message: '  ' }, NOW);
    expect([...problems]).toEqual([]);
    expect(request).toEqual({ version: '0.1', type: 'transfer', label: 'Studio', ...GOOD });
    expect(validate(request, { now: NOW })).toMatchObject({ valid: true, warnings: [] });
  });

  it('reports every field that cannot be used, not only the first', () => {
    const { problems } = readForm({ ...GOOD, amount: '-5', expiry: '', recipient: 'x' }, NOW);
    expect([...problems.keys()].sort()).toEqual(['amount', 'expiry', 'recipient']);
  });

  it('asks the package last, so a broken asset cannot pass', () => {
    const { problems } = readForm({ ...GOOD, instrument: 'Amulet' }, NOW);
    expect(problems.get('instrument')?.text).toContain('registry admin party');
  });
});
