import { describe, expect, it } from 'vitest';

import { run } from './commands';

describe('payvol encode', () => {
  it('builds a canton: URI from field flags', () => {
    const result = run([
      'encode',
      '--recipient',
      'payee::1220aabbcc',
      '--instrument',
      'coin-xyz',
      '--amount',
      '125.00',
      '--reference',
      'INV-9',
    ]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe(
      'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=125.00&reference=INV-9',
    );
  });

  it('builds from a --json object', () => {
    const result = run([
      'encode',
      '--json',
      '{"version":"0.1","type":"transaction","url":"https://pay.example.com/x"}',
    ]);
    expect(result).toEqual({ stdout: 'canton:https://pay.example.com/x', exitCode: 0 });
  });

  it('rejects an invalid Payvol with a non-zero exit', () => {
    const result = run(['encode', '--recipient', 'payee::1220aabbcc']);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('MISSING_INSTRUMENT');
  });
});

describe('payvol decode', () => {
  it('parses a canton: URI to JSON', () => {
    const result = run(['decode', 'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=5']);
    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      amount: '5',
    });
  });

  it('fails on a malformed URI', () => {
    const result = run(['decode', 'canton:payee%3A%3A1220aabbcc']);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('MISSING_INSTRUMENT');
  });
});

describe('payvol encode → decode round-trip', () => {
  it('is stable end-to-end through the CLI', () => {
    const uri = run([
      'encode',
      '--recipient',
      'payee::1220aabbcc',
      '--instrument',
      'coin-xyz',
      '--amount',
      '42.50',
      '--label',
      'Acme Ltd',
    ]).stdout;
    const decoded = JSON.parse(run(['decode', uri]).stdout) as Record<string, unknown>;
    const reencoded = run(['encode', '--json', JSON.stringify(decoded)]).stdout;
    expect(reencoded).toBe(uri);
  });
});

describe('payvol inspect', () => {
  it('reports validity, canonical JSON, and sha256 for a valid URI', () => {
    const result = run(['inspect', 'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=5']);
    expect(result.exitCode).toBe(0);
    const report = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(report.valid).toBe(true);
    expect(report.canonical).toBe(
      '{"amount":"5","instrument":"coin-xyz","recipient":"payee::1220aabbcc",' +
        '"type":"transfer","version":"0.1"}',
    );
    expect(typeof report.sha256).toBe('string');
    expect((report.sha256 as string).length).toBe(64);
  });

  it('accepts a JSON Payvol and exits non-zero when invalid', () => {
    const invalid = run(['inspect', '{"type":"transaction","url":"http://x.example"}']);
    expect(invalid.exitCode).toBe(1);
    expect(JSON.parse(invalid.stdout)).toMatchObject({ valid: false, code: 'BAD_URL_SCHEME' });
  });

  it('reports MALFORMED for input that is neither URI nor JSON', () => {
    const result = run(['inspect', 'not-a-payvol']);
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({ valid: false, code: 'MALFORMED' });
  });
});

describe('payvol conformance', () => {
  it('runs the bundled vectors green', () => {
    const result = run(['conformance']);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/PASS: \d+ passed, 0 failed/);
  });

  it('rejects an unknown level', () => {
    const result = run(['conformance', '--level', 'L9']);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('unknown level');
  });
});

describe('payvol help / unknown', () => {
  it('prints help for help and exits non-zero for unknown commands', () => {
    expect(run(['help']).exitCode).toBe(0);
    expect(run([]).exitCode).toBe(1);
    const unknown = run(['frobnicate']);
    expect(unknown.exitCode).toBe(1);
    expect(unknown.stdout).toContain('unknown command');
  });
});

/**
 * The three CLI findings of the September 2026 independent review
 * (`tools/audit-2026-09`), each pinned by the reviewer's own repro.
 *
 * THESE ARE TESTS, NOT CONFORMANCE VECTORS, and that is deliberate. A vector
 * pins artifact behaviour that any independent implementation must reproduce;
 * these pin the behaviour of *our* command-line tool, which no other
 * implementation has. Filing them as vectors would put a claim in the
 * cross-implementation suite that nobody else can satisfy or refute.
 */
describe('the September 2026 review, CLI findings', () => {
  const VALID_JSON = JSON.stringify({
    version: '0.1',
    type: 'transfer',
    recipient: 'payee::1220aabbcc',
    instrument: 'coin-xyz',
    amount: '1',
    expiry: '2099-01-01T00:00:00Z',
  });

  it('F13: inspect carries the warnings core produced', () => {
    const result = run(['inspect', VALID_JSON]);
    const output = JSON.parse(result.stdout) as { warnings?: unknown[] };
    // `valid: true` alone said nothing about payability, so a CLI user could not
    // see the difference between "well formed" and "a network would take it".
    expect(Array.isArray(output.warnings)).toBe(true);
    expect(output.warnings?.length).toBeGreaterThan(0);
  });

  it('F13: inspect reports whether the signature was checked', () => {
    const output = JSON.parse(run(['inspect', VALID_JSON]).stdout) as {
      signatureVerified?: string;
    };
    // 'not-checked' is not a pass, and omitting the field read as one.
    expect(output.signatureVerified).toBeDefined();
  });

  it('F15: a misspelled flag fails instead of silently building the wrong request', () => {
    const result = run([
      'encode',
      '--ammount',
      '100',
      '--recipient',
      'payee::1220aabbcc',
      '--instrument',
      'coin-xyz',
    ]);
    // Every field is optional, so the typo used to produce a valid request with
    // no amount and exit 0: a valid artifact for the wrong thing.
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('unknown flag --ammount');
    expect(result.stdout).toContain('--amount');
  });

  it('F15: a flag the command does define is still accepted', () => {
    expect(run(['conformance', '--level', 'L1']).exitCode).toBeLessThanOrEqual(1);
    expect(run(['conformance', '--level', 'L1']).stdout).not.toContain('unknown flag');
  });
});
