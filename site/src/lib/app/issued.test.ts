/** The requests this browser keeps: on this device, bounded, and clearable. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import {
  forgetRequests,
  issuedRequests,
  knownReferences,
  rememberRequest,
  type Issued,
} from './issued';

function store(held: Record<string, string> = {}) {
  const map = new Map(Object.entries(held));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}
const request = (n: number, reference = `INV-${String(n)}`): Issued => ({
  digest: `d${String(n)}`,
  uri: 'canton:x',
  at: '2026-12-01T00:00:00Z',
  recipient: 'p',
  instrument: 'a/b',
  reference,
  amount: '1',
  expiry: '2027-01-01T23:59:59Z',
});

describe('the requests this browser has handed over', () => {
  it('keeps one once, however often it is copied', () => {
    const s = store();
    expect(rememberRequest(request(1), s)).toBe(true);
    expect(rememberRequest(request(1), s)).toBe(true);
    expect(rememberRequest(request(2), s)).toBe(true);
    expect(issuedRequests(s).map((r) => r.digest)).toEqual(['d1', 'd2']);
  });

  it('keeps the newest 200', () => {
    const s = store();
    for (let n = 0; n < 205; n++) rememberRequest(request(n), s);
    expect(issuedRequests(s)).toHaveLength(200);
    expect(issuedRequests(s).at(-1)?.digest).toBe('d204');
  });

  it('knows the numbers an earlier version kept, and no empty one', () => {
    const s = store({ 'payvol:app:issued-references': '["OLD-1","INV-1"]' });
    rememberRequest(request(1), s);
    rememberRequest(request(2, ''), s);
    expect(knownReferences(s)).toEqual(['OLD-1', 'INV-1']);
  });

  it('forgets all of it', () => {
    const s = store({ 'payvol:app:issued-references': '["OLD-1"]' });
    rememberRequest(request(1), s);
    forgetRequests(s);
    expect(issuedRequests(s)).toEqual([]);
    expect(knownReferences(s)).toEqual([]);
  });

  it('says so when the browser would not keep it', () => {
    const full = {
      ...store(),
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(rememberRequest(request(1), full)).toBe(false);
    expect(rememberRequest(request(1), null)).toBe(false);
  });

  it('reads nothing out of a store somebody else wrote in', () => {
    for (const held of ['{', '{}', '[1,null,{"digest":"d"}]'])
      expect(issuedRequests(store({ 'payvol:app:issued': held }))).toEqual([]);
  });

  it('is written at the hand-over and nowhere else', () => {
    const create = readFileSync(new URL('./create.ts', import.meta.url), 'utf8');
    expect(create.match(/rememberRequest\(/g)).toHaveLength(1);
  });
});
