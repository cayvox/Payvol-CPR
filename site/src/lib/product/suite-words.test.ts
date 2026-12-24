import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ConformanceVector } from '@payvol/conformance';
import { groupVectors, tellVector } from './suite-words';

const DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/payvol-conformance/vectors',
);
const vectors = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => JSON.parse(readFileSync(join(DIR, f), 'utf8')) as ConformanceVector[]);

describe('the suite in words', () => {
  it('puts every vector in exactly one named group', () => {
    const groups = groupVectors(vectors);
    expect(groups.every((g) => g.vectors.length > 0)).toBe(true);
    const ids = groups.flatMap((g) => g.vectors.map((v) => v.id));
    expect([...ids].sort()).toEqual(vectors.map((v) => v.id).sort());
  });

  it('stops on a category nobody has named', () => {
    const odd = { ...vectors[0]!, category: 'prepared-tx' as const };
    expect(() => groupVectors([odd])).toThrow('prepared-tx');
  });

  it('says what goes in and what must come out, for every vector', () => {
    for (const v of vectors) {
      const told = tellVector(v);
      expect(told, v.id).toMatch(/ must .+\.$/);
      expect(told, v.id).not.toMatch(/undefined|\[object|ADR-|audit/);
      const wants = (v.expect ?? {}) as { error?: string };
      if (wants.error) expect(told, v.id).toContain(wants.error);
    }
    const comma = vectors.find((v) => v.id === 'validate-0005')!;
    expect(tellVector(comma)).toBe(
      'A request with amount "12,34" must be refused with BAD_AMOUNT.',
    );
  });
});
