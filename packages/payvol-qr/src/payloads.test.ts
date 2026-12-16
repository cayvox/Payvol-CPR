import { describe, expect, it } from 'vitest';
import { PayvolError, decode, encode } from '@payvol/core';
import type { TransferPayvol } from '@payvol/core';

import { linkPayload, normalizeToUri, qrPayload } from './payloads';

const sample: TransferPayvol = {
  version: '0.1',
  type: 'transfer',
  recipient: 'payee::1220aabbcc',
  instrument: 'coin-xyz',
  amount: '125.00',
  reference: 'INV-2026-0042',
};

const sampleUri = encode(sample);

describe('qrPayload', () => {
  it('is exactly the encoded canton: URI for an object input', () => {
    expect(qrPayload(sample)).toBe(sampleUri);
  });

  it('normalizes a valid URI string input (identity for already-normal input)', () => {
    expect(qrPayload(sampleUri)).toBe(sampleUri);
  });

  it('normalizes the web+canton: alias to the native form (ADR-0010)', () => {
    expect(qrPayload(`web+${sampleUri}`)).toBe(sampleUri);
  });

  it('rejects an invalid URI string with a PayvolError', () => {
    expect(() => qrPayload('canton:')).toThrow(PayvolError);
    expect(() => qrPayload('http://example.com')).toThrow(PayvolError);
  });
});

describe('linkPayload', () => {
  it('defaults to the native canton: form', () => {
    expect(linkPayload(sample)).toBe(sampleUri);
  });

  it('produces the web+canton: alias on request, and it decodes back', () => {
    const link = linkPayload(sample, { scheme: 'web+canton' });
    expect(link).toBe(`web+${sampleUri}`);
    expect(link.startsWith('web+canton:')).toBe(true);
    expect(decode(link)).toEqual(sample);
  });
});

describe('round-trip: URI in, URI out', () => {
  it('qrPayload output decodes to the same Payvol and re-encodes identically', () => {
    const payload = qrPayload(sample);
    expect(encode(decode(payload))).toBe(payload);
  });

  it('string input round-trips through payload and back', () => {
    const out = qrPayload(sampleUri);
    expect(decode(out)).toEqual(decode(sampleUri));
  });
});

describe('normalizeToUri', () => {
  it('is shared by both payloads', () => {
    expect(normalizeToUri(sample)).toBe(sampleUri);
    expect(normalizeToUri(sampleUri)).toBe(sampleUri);
  });
});
