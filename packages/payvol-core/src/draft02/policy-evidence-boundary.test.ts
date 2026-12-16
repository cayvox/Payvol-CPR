/**
 * Evidence is read from the table, never from the prototype chain (A02).
 *
 * The September 12 review declared a requirement whose id was `toString` and
 * passed `policyEvidence: {}`. `evidence[id]` found `Object.prototype.toString`,
 * a function, which is neither `undefined` nor falsy, so the requirement read
 * `satisfied` and the record reached `eligible-for-closure`: an independent
 * approval nobody ever gave, on an empty evidence table.
 *
 * The names that do this are not a fixed list to reject. `Object.prototype` is
 * where the boundary is, so this is a test over the class: EVERY inherited
 * name, in EVERY table shape a caller can hand us, must behave exactly as an
 * unknown requirement does. A requirement is satisfied only by an own property
 * whose value is literally `true` — which is what the declared type,
 * `Record<string, boolean>`, has always said.
 */
import { describe, expect, it } from 'vitest';

import { payloadDigest, reconcile } from './index';
import type { PayvolPayload, SettlementObservation } from './index';

/** Every name reachable on a plain `{}`, enumerable or not, accessor or not. */
const INHERITED = [
  ...new Set([
    ...Object.getOwnPropertyNames(Object.prototype),
    ...Object.getOwnPropertyNames(Function.prototype),
  ]),
];

const PAYLOAD = (requirementId: string): PayvolPayload =>
  ({
    version: '0.2-draft',
    type: 'transfer',
    executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
    payee: { party: 'payvol-demo-recipient::1220ffff' },
    requestedReceive: {
      instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
      amount: '100',
      destination: { owner: 'payvol-demo-recipient::1220ffff', provider: 'DSO::1220be58', id: '' },
    },
    expiry: '2027-01-01T00:00:00Z',
    requirementDefs: [{ id: requirementId, kind: 'independent-approval' }],
  }) as unknown as PayvolPayload;

const paid = (digest: string): SettlementObservation[] => [
  {
    observationId: 'obs-1',
    lifecycle: 'settled',
    updateId: 'update-1',
    effectiveAt: '2026-01-02T10:00:00Z',
    digest,
    profile: '0.2-draft',
    instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
    amount: '100',
    receiver: 'payvol-demo-recipient::1220ffff',
  },
];

/** The four table shapes a caller can produce, each holding the same content. */
const shapes = (content: Record<string, unknown>): [string, Record<string, boolean>][] => [
  ['object literal', { ...content } as Record<string, boolean>],
  ['null-prototype', Object.assign(Object.create(null), content) as Record<string, boolean>],
  ['JSON.parse', JSON.parse(JSON.stringify(content)) as Record<string, boolean>],
  ['frozen', Object.freeze({ ...content }) as Record<string, boolean>],
];

const judge = (
  requirementId: string,
  policyEvidence: Record<string, boolean> | undefined,
): { policy: string; closureReadiness: string; flags: string[] } => {
  const payload = PAYLOAD(requirementId);
  const digest = payloadDigest(payload);
  const r = reconcile(payload, digest, paid(digest), { allowPartial: false, policyEvidence });
  return { policy: r.status.policy, closureReadiness: r.closureReadiness, flags: [...r.flags] };
};

describe('an inherited name is not evidence', () => {
  it.each(INHERITED)('requirement id %s, empty evidence table, is unknown', (name) => {
    const r = judge(name, {});
    expect(r.policy).toBe('unknown');
    expect(r.flags).toContain('missing-evidence');
    expect(r.closureReadiness).toBe('requires-review');
  });

  it.each(INHERITED)('requirement id %s reads the same as an ordinary name', (name) => {
    expect(judge(name, {})).toEqual(judge('ordinary-requirement', {}));
  });

  it.each(shapes({}))('an empty %s table satisfies nothing', (_shape, table) => {
    for (const name of INHERITED) {
      expect(judge(name, table).policy).toBe('unknown');
    }
  });
});

describe('only an own property whose value is exactly true is evidence', () => {
  const cases: [string, unknown, string][] = [
    ['true', true, 'satisfied'],
    ['false', false, 'violated'],
    ['the string "true"', 'true', 'unknown'],
    ['the number 1', 1, 'unknown'],
    ['null', null, 'unknown'],
    ['undefined', undefined, 'unknown'],
    ['an object', {}, 'unknown'],
    ['a function', (): boolean => true, 'unknown'],
  ];

  for (const [label, value, expected] of cases) {
    for (const [shape, table] of shapes({ approval: value })) {
      it(`${label} in a ${shape} table reads ${expected}`, () => {
        expect(judge('approval', table).policy).toBe(expected);
      });
    }
  }

  it('a value read as unknown never reaches closure', () => {
    for (const [, value, expected] of cases) {
      if (expected !== 'unknown') continue;
      const r = judge('approval', { approval: value } as unknown as Record<string, boolean>);
      expect(r.closureReadiness).toBe('requires-review');
      expect(r.flags).toContain('missing-evidence');
    }
  });

  it('an ordinary requirement still passes on explicit true', () => {
    const r = judge('kyc', { kyc: true });
    expect(r.policy).toBe('satisfied');
    expect(r.closureReadiness).toBe('eligible-for-closure');
  });

  it('an inherited name passes on its own explicit true, like any other name', () => {
    const r = judge('toString', { toString: true } as unknown as Record<string, boolean>);
    expect(r.policy).toBe('satisfied');
    expect(r.closureReadiness).toBe('eligible-for-closure');
  });
});
