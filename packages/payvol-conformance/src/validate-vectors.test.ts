import { validate } from '@payvol/core';
import { describe, expect, it } from 'vitest';

import { loadVectorFile } from './load';
import { expectsError } from './types';

describe('validate vectors', () => {
  for (const vector of loadVectorFile('validate.json')) {
    const input = vector.input as { json?: unknown; uri?: string; now?: string };
    const expectedOutcome = vector.expect;
    it(`${vector.id}: ${vector.description}`, () => {
      const options = input.now === undefined ? undefined : { now: new Date(input.now) };
      const subject = input.uri === undefined ? input.json : input.uri;
      const result = validate(subject, options);
      if (expectsError(expectedOutcome)) {
        expect(result).toMatchObject({ valid: false, code: expectedOutcome.error });
      } else {
        expect(result.valid).toBe(true);
      }
    });
  }
});
