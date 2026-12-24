import { describe, expect, it } from 'vitest';
import { day, ends, grouped } from './posting-line';

describe('the posting line', () => {
  it('writes dates, amounts and ids one way', () => {
    expect(ends('0123456789abcdef')).toBe('0123…cdef');
    expect(day('2026-08-31')).toBe('31 Aug 2026');
    expect(day('2026-09-01T00:00:00Z')).toBe('1 Sep 2026');
    expect(grouped('1250.00')).toBe('1,250.00');
    expect(grouped('500')).toBe('500');
    expect(grouped('1234567.5')).toBe('1,234,567.5');
  });
});
