import { describe, expect, it } from 'vitest';

import { PayvolError, PayvolReasonCode } from './types';

describe('PayvolError', () => {
  it('defaults its message to the code', () => {
    const err = new PayvolError('MALFORMED');
    expect(err.message).toBe('MALFORMED');
    expect(err.code).toBe('MALFORMED');
    expect(err.name).toBe('PayvolError');
    expect(err).toBeInstanceOf(Error);
  });
});

describe('PayvolReasonCode', () => {
  it('maps every code name to its own string value (stable codes)', () => {
    for (const [key, value] of Object.entries(PayvolReasonCode)) {
      expect(value).toBe(key);
    }
  });
});
