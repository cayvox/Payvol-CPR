/**
 * The Merchant and POS page: customers come one at a time and the stand changes
 * between them, the till never adds up a float, and the plugs promise no more
 * than the four signs in the door allow.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MOST, REACH, customerAt, pulled, servedAt } from './landing-counter';
import { input } from './landing-page';
import { counter } from './landing-menu';
import {
  COUNTER,
  GOODS,
  QUEUE,
  YOURS,
  counterInput,
  decimal,
  goodOf,
  lineFor,
  orderOf,
  totalOf,
} from './product/counter-sales';
import { readLine } from './product/request-run';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', 'components', 'landing', 'solutions', 'counter');
const page = join(here, '..', '..', 'dist', 'solutions', 'merchant-pos', 'index.html');
const base = counterInput(input);

describe('the queue', () => {
  it('brings one customer at a time', () => {
    for (let t = 0; t <= REACH; t += 0.01) {
      const there = QUEUE.filter((_, i) => {
        const { here: come, gone } = customerAt(t, i);
        return come > 0 && gone < 1;
      });
      expect(there.length, String(t)).toBeLessThanOrEqual(1);
    }
  });

  it('changes the sale on the stand only while nobody is at it', () => {
    for (let t = 0.01; t <= REACH; t += 0.01) {
      const [was, on] = [servedAt(t - 0.01), servedAt(t)];
      if (was === on) continue;
      expect(customerAt(t, was).gone).toBe(1);
      expect(customerAt(t - 0.01, on).here).toBe(0);
    }
    expect([0, REACH].map(servedAt)).toEqual([0, QUEUE.length - 1]);
    expect(customerAt(REACH, QUEUE.length - 1)).toEqual({ here: 1, gone: 0 });
  });

  it('opens on the coffee the menu and the Solutions page show', () => {
    const [first] = QUEUE;
    expect(orderOf(first!.order)).toBe(counter.reference);
    expect(decimal(goodOf(first!.good).cents)).toBe(counter.amount);
  });
});

describe('the till', () => {
  it('adds in whole cents', () => {
    expect(totalOf(['flat-white', 'doughnut'])).toBe(790);
    expect([5, 90, 100, 1250, 123456].map(decimal)).toEqual([
      '0.05',
      '0.90',
      '1.00',
      '12.50',
      '1234.56',
    ]);
    expect(() => totalOf(['tea'])).toThrow(/"tea"/);
  });

  it('writes a request that reads back for every sum a full receipt can come to', () => {
    for (const g of GOODS)
      for (let n = 1; n <= MOST; n++) {
        const cents = g.cents * n;
        const read = readLine(lineFor(base, cents, YOURS));
        expect(read.amount).toBe(decimal(cents));
        expect(read.reference).toBe(orderOf(YOURS));
      }
  });

  it('puts nothing about what was bought in the line', () => {
    const line = lineFor(base, totalOf(GOODS.map((g) => g.id)), YOURS).toLowerCase();
    expect(line).toContain(COUNTER);
    for (const g of GOODS)
      for (const word of [g.id, g.name.toLowerCase()]) expect(line).not.toContain(word);
  });
});

describe('the plugs', () => {
  it('pay without the shop’s line and never without the customer’s', () => {
    expect(pulled([]).pays).toBe(true);
    expect(pulled(['shop']).pays).toBe(true);
    expect(pulled(['customer']).pays).toBe(false);
    expect(pulled(['shop', 'customer']).pays).toBe(false);
  });
});

describe('the words', () => {
  it('promise no safety and use no dash for a pause', () => {
    for (const f of readdirSync(dir)) {
      const words = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(words, f).not.toMatch(/\b(?:safe|secure|guarantee[sd]?|automatic(?:ally)?)\b/i);
      expect(words, f).not.toMatch(/[–—]/);
    }
  });

  it.skipIf(!existsSync(page))('say up front that the wallet has to read the format', () => {
    const html = readFileSync(page, 'utf8');
    expect(html).toContain('Any wallet that reads the format can pay it');
    expect(html).toContain('no wallet is drawn after a real one');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });
});
