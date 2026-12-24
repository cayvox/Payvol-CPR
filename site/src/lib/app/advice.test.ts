import { describe, expect, it } from 'vitest';
import { adviceFor } from './advice';

describe('advice is for a message somebody met, and says when', () => {
  it('Loop’s “Prepared transaction not found” gets the Classic theme workaround', () => {
    const said = adviceFor('Action failed: Prepared transaction not found');
    expect(said).toContain('Classic');
    expect(said).toMatch(/\b20\d\d\b/);
  });
  it('says nothing about a message nobody has met', () => {
    expect(adviceFor('User declined')).toBeNull();
    expect(adviceFor(undefined)).toBeNull();
  });
});
