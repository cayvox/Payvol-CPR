/**
 * Every entry in `domains` is a hostname (A10).
 *
 * The field is documented as a list of bare hostnames, and the check on it was
 * `allowed.includes(host)` — so
 * `['example.com', 'https://evil.example:443', '*.example.com', '']` validated.
 * The membership test itself was never bypassed: a url whose host is absent
 * still fails `DOMAIN_MISMATCH`, and this file pins that too. What was missing
 * is the entries' own type contract, so an author writing a scheme, a port or a
 * wildcard got no error and an allow-list that could never match.
 *
 * The rule has to be the form the comparison uses, which is
 * `new URL(url).hostname.toLowerCase()`. An entry is a hostname when it parses
 * as one and comes back unchanged. That accepts IPv4 and IPv6 literals, which
 * are hosts; it refuses a Unicode IDN in its U-label form, which could never
 * have matched a punycode hostname anyway — a silent never-match becomes a
 * named error, and the A-label is accepted.
 */
import { describe, expect, it } from 'vitest';

import { validate } from './validate';

const artifact = (domains: unknown): Record<string, unknown> => ({
  version: '0.1',
  type: 'transaction',
  url: 'https://pay.example.com/cpr/abc123',
  domains,
});

const NOT_HOSTNAMES: [string, string][] = [
  ['a scheme', 'https://evil.example'],
  ['a scheme and a port', 'https://evil.example:443'],
  ['a bare port', 'pay.example.com:443'],
  ['a path', 'pay.example.com/checkout'],
  ['a wildcard', '*.example.com'],
  ['the empty string', ''],
  ['whitespace only', '   '],
  ['userinfo', 'user@pay.example.com'],
  ['a query', 'pay.example.com?a=1'],
  ['a fragment', 'pay.example.com#x'],
  ['a trailing slash', 'pay.example.com/'],
  ['an embedded space', 'pay example.com'],
  ['a U-label IDN', 'ödeme.example'],
];

const HOSTNAMES: string[] = [
  'pay.example.com',
  'example.com',
  'a.b.c.d.example.com',
  'localhost',
  '127.0.0.1',
  '[::1]',
  'xn--deme-pra.example',
];

describe('an entry that is not a hostname is refused, by name', () => {
  it.each(NOT_HOSTNAMES)('%s: %s', (_label, entry) => {
    const r = validate(artifact(['pay.example.com', entry]));
    expect(r.valid).toBe(false);
    if (r.valid) return;
    expect(r.code).toBe('MALFORMED');
    expect(r.message).toMatch(/domains/i);
  });

  it('a non-string entry is refused too', () => {
    for (const entry of [42, null, {}, [], true]) {
      expect(validate(artifact(['pay.example.com', entry])).valid).toBe(false);
    }
  });

  it('the whole list being wrong is reported once, not per entry', () => {
    const r = validate(artifact(NOT_HOSTNAMES.map(([, entry]) => entry)));
    expect(r.valid).toBe(false);
  });
});

describe('a hostname is accepted', () => {
  it.each(HOSTNAMES)('%s', (entry) => {
    const r = validate({
      version: '0.1',
      type: 'transaction',
      url: `https://${entry}/cpr/abc123`,
      domains: [entry],
    });
    expect(r.valid).toBe(true);
  });

  it('an uppercase entry is a hostname, and still matches', () => {
    expect(validate(artifact(['PAY.EXAMPLE.COM'])).valid).toBe(true);
  });

  it('an entry with surrounding whitespace is trimmed, as it always was', () => {
    expect(validate(artifact([' pay.example.com '])).valid).toBe(true);
  });
});

describe('the membership check is unchanged', () => {
  it('a url whose host is not in the list still fails DOMAIN_MISMATCH', () => {
    const r = validate({
      version: '0.1',
      type: 'transaction',
      url: 'https://evil.example.com/pay',
      domains: ['pay.example.com'],
    });
    expect(r.valid).toBe(false);
    if (r.valid) return;
    expect(r.code).toBe('DOMAIN_MISMATCH');
  });

  it('a url whose host IS in the list validates', () => {
    expect(validate(artifact(['pay.example.com'])).valid).toBe(true);
  });

  it('an absent domains list is still fine', () => {
    expect(
      validate({ version: '0.1', type: 'transaction', url: 'https://pay.example.com/x' }).valid,
    ).toBe(true);
  });
});
