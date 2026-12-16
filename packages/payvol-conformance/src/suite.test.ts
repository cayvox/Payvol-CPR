/**
 * Structural guards on the vector suite itself (docs/TEST-VECTORS.md §2/§6).
 *
 * These assert nothing about Payvol behaviour — the category tests do that.
 * They assert that the suite stays *countable from the data*: ids unique, every
 * vector declaring the profile it pins, and the whole-suite total equal to the
 * sum of its files. A count typed into prose can drift; a count derived here
 * cannot.
 */

import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';

import { loadAllVectors, loadVectorFile, VECTORS_DIR } from './load';
import { SUPPORTED_VERSIONS } from '@payvol/core';
import { DRAFT_VERSION } from '@payvol/core/draft02';

/** Profiles this repository can run vectors for: the shipped one, plus the draft. */
const RUNNABLE_PROFILES = [...SUPPORTED_VERSIONS, DRAFT_VERSION];

const FILES = readdirSync(VECTORS_DIR)
  .filter((n) => n.endsWith('.json'))
  .sort();

describe('vector suite integrity', () => {
  it('every vector id is unique across the whole suite', () => {
    const ids = loadAllVectors().map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('the suite total is the sum of its files, so the count is derivable', () => {
    const perFile = FILES.map((f) => loadVectorFile(f).length);
    const sum = perFile.reduce((a, b) => a + b, 0);
    expect(loadAllVectors().length).toBe(sum);
    expect(sum).toBeGreaterThan(0);
  });

  it('every vector declares the profile version it pins', () => {
    for (const v of loadAllVectors()) {
      expect(typeof v.specVersion, `${v.id} has no specVersion`).toBe('string');
      expect(v.specVersion.length, `${v.id} has an empty specVersion`).toBeGreaterThan(0);
    }
  });

  it('every vector pins a profile this repository can run', () => {
    for (const v of loadAllVectors()) {
      expect(RUNNABLE_PROFILES, `${v.id} pins ${v.specVersion}`).toContain(v.specVersion);
    }
  });

  it('both profiles are present at once, and neither set is empty (ADR-0037)', () => {
    const byProfile = new Map();
    for (const v of loadAllVectors()) {
      byProfile.set(v.specVersion, (byProfile.get(v.specVersion) ?? 0) + 1);
    }
    for (const profile of RUNNABLE_PROFILES) {
      expect(byProfile.get(profile) ?? 0, `no vectors pin ${profile}`).toBeGreaterThan(0);
    }
  });

  it('every superseded-profile vector is marked deprecated, and still runs (ADR-0037)', () => {
    // Deprecated is not skipped: these must keep passing, which is what makes
    // historical conformance checkable rather than merely remembered.
    for (const v of loadAllVectors()) {
      if (v.specVersion === DRAFT_VERSION) continue;
      expect(v.status, `${v.id} pins superseded ${v.specVersion} but is not marked`).toBe(
        'deprecated',
      );
    }
  });

  it('no vector is skipped by being marked deprecated', () => {
    const deprecated = loadAllVectors().filter((v) => v.status === 'deprecated');
    expect(deprecated.length).toBeGreaterThan(0);
    for (const v of deprecated) expect(v.unverified).toBe(false);
  });

  it('every vector states an expectation: a value or a reason code', () => {
    for (const v of loadAllVectors()) {
      expect(v.expect, `${v.id} has no expect`).toBeDefined();
    }
  });
});
