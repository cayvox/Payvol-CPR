import { PayvolError, sha256, toCanonical } from '@payvol/core';
import type { Payvol } from '@payvol/core';
import { describe, expect, it } from 'vitest';

import { loadVectorFile } from './load';

describe('json-canonical vectors', () => {
  for (const vector of loadVectorFile('json-canonical.json')) {
    it(`${vector.id}: ${vector.description}`, () => {
      const input = vector.input as { json: Payvol };
      /* Some vectors pin a REFUSAL rather than bytes: RFC 8785 §3.2.2.2 requires
         invalid Unicode to be rejected (audit F05), and "what must not
         canonicalize" is as much a part of the canonical form as "what must". */
      const expected = vector.expect as { canonical?: string; sha256?: string; error?: string };
      if (expected.error !== undefined) {
        try {
          toCanonical(input.json);
        } catch (error) {
          expect(error).toBeInstanceOf(PayvolError);
          expect((error as PayvolError).code).toBe(expected.error);
          return;
        }
        throw new Error(`expected ${expected.error}, but canonicalized`);
      }
      const canonical = toCanonical(input.json);
      expect(canonical).toBe(expected.canonical);
      expect(sha256(canonical)).toBe(expected.sha256);
    });
  }
});
