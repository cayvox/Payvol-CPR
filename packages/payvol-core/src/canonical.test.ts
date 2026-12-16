import { describe, expect, it } from 'vitest';

import { sha256, toCanonical } from './canonical';
import type { TransactionPayvol, TransferPayvol } from './types';

describe('toCanonical (JCS, RFC 8785)', () => {
  it('sorts keys and excludes the signature field', () => {
    const payvol: TransferPayvol = {
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      amount: '125.00',
      reference: 'INV-2026-0042',
      signer: 'payee::1220aabbcc',
      signature: 'c2lnLWlnbm9yZWQ=',
    };
    expect(toCanonical(payvol)).toBe(
      '{"amount":"125.00","instrument":"coin-xyz","recipient":"payee::1220aabbcc",' +
        '"reference":"INV-2026-0042","signer":"payee::1220aabbcc","type":"transfer","version":"0.1"}',
    );
  });

  it('is insensitive to input key order (canonical form is stable)', () => {
    const a: TransferPayvol = {
      version: '0.1',
      type: 'transfer',
      recipient: 'r',
      instrument: 'i',
      amount: '1',
    };
    const b: TransferPayvol = {
      amount: '1',
      instrument: 'i',
      recipient: 'r',
      type: 'transfer',
      version: '0.1',
    };
    expect(toCanonical(a)).toBe(toCanonical(b));
  });

  it('keeps non-ASCII literal in UTF-8 (not \\u-escaped)', () => {
    const payvol: TransferPayvol = {
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      reason: 'Café ☕ 100%',
    };
    expect(toCanonical(payvol)).toBe(
      '{"instrument":"coin-xyz","reason":"Café ☕ 100%","recipient":"payee::1220aabbcc",' +
        '"type":"transfer","version":"0.1"}',
    );
  });

  it('canonicalizes a dynamic transaction with domains', () => {
    const payvol: TransactionPayvol = {
      version: '0.1',
      type: 'transaction',
      url: 'https://pay.example.com/payvol/abc123',
      domains: ['pay.example.com'],
    };
    expect(toCanonical(payvol)).toBe(
      '{"domains":["pay.example.com"],"type":"transaction",' +
        '"url":"https://pay.example.com/payvol/abc123","version":"0.1"}',
    );
  });
});

describe('sha256', () => {
  it('returns the lowercase hex digest of the canonical UTF-8 bytes', () => {
    const payvol: TransferPayvol = {
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      amount: '125.00',
      reference: 'INV-2026-0042',
      signer: 'payee::1220aabbcc',
      signature: 'ignored',
    };
    expect(sha256(toCanonical(payvol))).toBe(
      '809cf4d75910fe9c408693e2da32eea6d5d223095a086e10e5628cffdb95e687',
    );
  });
});
