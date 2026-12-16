import { decode, encode } from '@payvol/core';
import type { Payvol } from '@payvol/core';
import { describe, expect, it } from 'vitest';

import { loadVectorFile } from './load';
import { expectsError } from './types';

describe('uri-encode vectors', () => {
  for (const vector of loadVectorFile('uri-encode.json')) {
    it(`${vector.id}: ${vector.description}`, () => {
      const expected = vector.expect as { uri?: string; error?: string };
      /* A vector may pin a REFUSAL: a request can be valid and still not fit the
         URI transport (audit F04), which is a claim about the encoder. */
      if (expected.error !== undefined) {
        expect(() => encode(vector.input as Payvol)).toThrow(
          expect.objectContaining({ code: expected.error }),
        );
        return;
      }
      expect(encode(vector.input as Payvol)).toBe(expected.uri);
    });
  }
});

describe('uri-decode vectors', () => {
  for (const vector of loadVectorFile('uri-decode.json')) {
    const input = vector.input as { uri: string };
    const expectedOutcome = vector.expect;
    it(`${vector.id}: ${vector.description}`, () => {
      if (expectsError(expectedOutcome)) {
        expect(() => decode(input.uri)).toThrowError(
          expect.objectContaining({ code: expectedOutcome.error }),
        );
      } else {
        expect(decode(input.uri)).toEqual(expectedOutcome);
      }
    });
  }
});
