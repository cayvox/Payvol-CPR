import { describe, expect, it } from 'vitest';

import { loadAllVectors } from './load';
import { formatSummary, runVector } from './runner';
import { runAllVectors } from './run-all';
import type { ConformanceVector } from './types';

describe('conformance runner', () => {
  it('runs the full bundled vector set green at L2', () => {
    const summary = runAllVectors(loadAllVectors());
    expect(summary.failed).toBe(0);
    expect(summary.ok).toBe(true);
    expect(summary.passed).toBe(summary.total);
    expect(summary.total).toBeGreaterThan(0);
  });

  it('every bundled vector is currently verified (none skipped at L2)', () => {
    expect(runAllVectors(loadAllVectors()).skipped).toBe(0);
  });

  it('reports a clear failure when a vector does not hold', () => {
    const broken: ConformanceVector = {
      id: 'uri-encode-broken',
      category: 'uri-encode',
      description: 'deliberately wrong expectation',
      specVersion: '0.1',
      input: { version: '0.1', type: 'transfer', recipient: 'r', instrument: 'i' },
      expect: { uri: 'canton:WRONG' },
      unverified: false,
    };
    const outcome = runVector(broken);
    expect(outcome.status).toBe('failed');
    expect(outcome.detail).toContain('encode mismatch');
  });

  it('skips an unverified vector unless level L3 is requested', () => {
    const fixture: ConformanceVector = {
      id: 'token-standard-map-fixture',
      category: 'token-standard-map',
      description: 'OPEN Canton wiring fixture',
      specVersion: '0.1',
      input: {},
      unverified: true,
    };
    expect(runVector(fixture, 'L2').status).toBe('skipped');
    // At L3 there is no runner for this category yet, so it fails rather than passing silently.
    expect(runVector(fixture, 'L3').status).toBe('failed');
  });

  it('formats a summary with a final tally line', () => {
    const text = formatSummary(runAllVectors(loadAllVectors()));
    expect(text).toMatch(/PASS: \d+ passed, 0 failed/);
  });

  it('loadAllVectors returns a non-empty, deterministic set', () => {
    const first = loadAllVectors().map((v) => v.id);
    const second = loadAllVectors().map((v) => v.id);
    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(0);
  });
});
