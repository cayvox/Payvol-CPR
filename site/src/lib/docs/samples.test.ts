/**
 * Every captured sample is a real run, and every document that shows one shows
 * the version it ran against.
 *
 * This does NOT re-run the samples: that needs the network and a registry
 * install, which belongs in `capture-samples --check` rather than in the unit
 * suite. What it checks is that the committed captures are well formed, agree
 * on one version, and are not empty — the three ways a capture file can exist
 * and still be worthless.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'content', 'samples');
const files = readdirSync(SAMPLES).filter((f) => f.endsWith('.json'));

describe('captured documentation samples', () => {
  it('there are some, because a document with no runnable sample is prose', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('each carries code, real output, a version and a capture date', () => {
    for (const file of files) {
      const record = JSON.parse(readFileSync(join(SAMPLES, file), 'utf8'));
      expect(record.code.length, `${file} has no code`).toBeGreaterThan(40);
      expect(record.output.length, `${file} captured no output`).toBeGreaterThan(0);
      expect(record.version, `${file} names no version`).toMatch(/^\d+\.\d+\.\d+$/);
      expect(record.capturedAt, `${file} has no capture date`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('all ran against the same version, so a page can cite one', () => {
    const versions = new Set(
      files.map((f) => JSON.parse(readFileSync(join(SAMPLES, f), 'utf8')).version),
    );
    expect([...versions], 'samples captured against different versions').toHaveLength(1);
  });

  it('no output is an error message that was captured as if it were a result', () => {
    for (const file of files) {
      const record = JSON.parse(readFileSync(join(SAMPLES, file), 'utf8'));
      expect(record.output, `${file} captured a stack trace`).not.toMatch(/^\s*at\s+\S+/m);
    }
  });
});
