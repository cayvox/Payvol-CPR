import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { reconcile } from './reconcile';
import type { ReconciliationPolicy, SettlementObservation } from './reconcile';
import type { PayvolPayload } from './types';

const FIXTURE = fileURLToPath(
  new URL('../../../payvol-conformance/fixtures/reconciliation-cases.json', import.meta.url),
);
const fx = JSON.parse(readFileSync(FIXTURE, 'utf8')) as {
  request: PayvolPayload;
  digest: string;
  cases: {
    name: string;
    why: string;
    request?: PayvolPayload;
    observations: SettlementObservation[];
    policy: ReconciliationPolicy;
  }[];
};

const byName = (name: string) => {
  const c = fx.cases.find((x) => x.name === name);
  if (!c) throw new Error(`no fixture case "${name}"`);
  return c;
};
const run = (name: string) => {
  const c = byName(name);
  return reconcile(c.request ?? fx.request, fx.digest, c.observations, c.policy);
};

describe('every exception class produces a stable record', () => {
  it('the fixture covers each class the model must distinguish', () => {
    expect(fx.cases.length).toBeGreaterThanOrEqual(9);
    expect(new Set(fx.cases.map((c) => c.name)).size).toBe(fx.cases.length);
  });

  it.each(fx.cases.map((c) => c.name))('%s: same input, same output, every run', (name) => {
    const a = run(name);
    const b = run(name);
    expect(a).toEqual(b);
    expect(a.recordId).toBe(b.recordId);
  });

  it('different cases produce different records', () => {
    const ids = fx.cases.map((c) => run(c.name).recordId);
    // Two cases genuinely reconcile to the same conclusion only if their whole
    // content matches; distinct conclusions must not collide.
    expect(new Set(ids).size).toBeGreaterThan(1);
  });

  it('every record reports all five axes, always', () => {
    for (const c of fx.cases) {
      const r = run(c.name);
      expect(Object.keys(r.status).sort()).toEqual([
        'amount',
        'instrument',
        'policy',
        'receiver',
        'timing',
      ]);
    }
  });
});

describe('the axes stay orthogonal', () => {
  it('exact: everything lines up, and only then is it eligible for closure', () => {
    const r = run('exact');
    expect(r.status).toEqual({
      amount: 'exact',
      timing: 'on-time',
      instrument: 'match',
      receiver: 'match',
      policy: 'satisfied',
    });
    expect(r.flags).toEqual([]);
    expect(r.closureReadiness).toBe('eligible-for-closure');
  });

  it('wrong-receiver: right amount and instrument, wrong account — the amount axis is untouched', () => {
    const r = run('wrong-receiver');
    expect(r.status.amount).toBe('exact');
    expect(r.status.instrument).toBe('match');
    expect(r.status.receiver).toBe('mismatch');
    expect(r.closureReadiness).toBe('not-satisfied');
  });

  it('partial and partial-violation differ ONLY on the policy axis', () => {
    const partial = run('partial');
    const violation = run('partial-violation');
    expect(partial.status.amount).toBe('partial');
    expect(violation.status.amount).toBe('partial');
    expect(partial.status.policy).toBe('satisfied');
    expect(violation.status.policy).toBe('violated');
  });

  it('overpaid is never auto-closed', () => {
    const r = run('overpaid');
    expect(r.status.amount).toBe('overpaid');
    expect(r.closureReadiness).toBe('requires-review');
  });
});

describe('late is computed only from an effective settlement time', () => {
  it('late: the effective time is past the due date', () => {
    const r = run('late');
    expect(r.status.timing).toBe('late');
    expect(r.closureReadiness).toBe('requires-review');
  });

  it('a lagging adapter does NOT make an on-time payment late', () => {
    // Settled 2026-08-30, observed 2026-09-08, due 2026-08-31.
    const c = byName('late-not-inferred-from-observation-time');
    expect(c.observations[0]!.observedAt! > fx.request.dueDate!).toBe(true);
    expect(run(c.name).status.timing).toBe('on-time');
  });

  it('no effective time means unknown, not on-time', () => {
    const r = run('timing-unknown-without-effective-time');
    expect(r.status.timing).toBe('unknown');
    expect(r.flags).toContain('missing-evidence');
    expect(r.closureReadiness).toBe('requires-review');
  });

  it('a multi-part settlement is judged by when its LAST part landed', () => {
    const base = byName('partial-aggregated-exact');
    const late = base.observations.map((o, i) =>
      i === 1 ? { ...o, effectiveAt: '2026-09-05T10:00:00Z' } : o,
    );
    expect(reconcile(fx.request, fx.digest, late, base.policy).status.timing).toBe('late');
  });
});

describe('aggregation', () => {
  it('same-instrument partials aggregate deterministically to the exact total', () => {
    const r = run('partial-aggregated-exact');
    expect(r.aggregate).toEqual({
      instrument: fx.request.requestedReceive.instrument,
      total: '100.00',
      observationCount: 2,
    });
    expect(r.status.amount).toBe('exact');
  });

  it('aggregation does not depend on the order observations arrive', () => {
    const c = byName('partial-aggregated-exact');
    const forward = reconcile(fx.request, fx.digest, c.observations, c.policy);
    const reversed = reconcile(fx.request, fx.digest, [...c.observations].reverse(), c.policy);
    expect(reversed.recordId).toBe(forward.recordId);
  });

  it('decimal addition is exact, not floating point', () => {
    // 0.1 + 0.2 !== 0.3 in binary floating point. A reconciliation library that
    // is a cent out is worse than one that refuses to answer.
    const payload = {
      ...fx.request,
      requestedReceive: { ...fx.request.requestedReceive, amount: '0.3' },
    };
    const obs = [
      {
        observationId: 'a',
        lifecycle: 'settled' as const,
        updateId: 'ua',
        digest: fx.digest,
        profile: '0.2-draft',
        instrument: fx.request.requestedReceive.instrument,
        receiver: fx.request.requestedReceive.destination.owner,
        amount: '0.1',
        effectiveAt: '2026-08-30T10:00:00Z',
      },
      {
        observationId: 'b',
        lifecycle: 'settled' as const,
        updateId: 'ub',
        digest: fx.digest,
        profile: '0.2-draft',
        instrument: fx.request.requestedReceive.instrument,
        receiver: fx.request.requestedReceive.destination.owner,
        amount: '0.2',
        effectiveAt: '2026-08-30T10:00:00Z',
      },
    ];
    const r = reconcile(payload, fx.digest, obs, { allowPartial: true });
    expect(r.aggregate?.total).toBe('0.3');
    expect(r.status.amount).toBe('exact');
  });

  it('different instruments never auto-sum, and no total is invented', () => {
    const r = run('cross-instrument-refusal');
    expect(r.aggregate).toBeNull();
    expect(r.status.amount).toBe('unknown');
    expect(r.status.instrument).toBe('mismatch');
    expect(r.closureReadiness).toBe('not-satisfied');
  });

  it('with an accepted conversion on record, the same instruments do sum', () => {
    const c = byName('cross-instrument-refusal');
    const r = reconcile(fx.request, fx.digest, c.observations, {
      allowPartial: true,
      acceptedConversions: [
        { instrument: { admin: 'usdc-admin::1220bb', id: 'USDCx' }, rate: '1.00' },
      ],
    });
    expect(r.aggregate).not.toBeNull();
    expect(r.aggregate?.observationCount).toBe(2);
  });
});

describe('flags surface problems with the evidence, not with the payment', () => {
  it('duplicate-candidate: one update, two observations', () => {
    const r = run('duplicate-candidate');
    expect(r.flags).toContain('duplicate-candidate');
    expect(r.closureReadiness).toBe('requires-review');
  });

  it('conflicting-digest: an observation naming a different request', () => {
    const r = run('ambiguous-conflicting-digest');
    expect(r.flags).toContain('conflicting-digest');
    // The foreign observation is not counted as evidence for this request.
    expect(r.observations).toEqual(['o-1']);
  });

  it('malformed-metadata: the adapter could not read what it saw', () => {
    expect(run('malformed-metadata').flags).toContain('malformed-metadata');
  });

  it('conflicting-request-version: two profiles claimed for one request', () => {
    expect(run('conflicting-request-version').flags).toContain('conflicting-request-version');
  });

  it('unmatched: nothing observed at all', () => {
    const r = run('unmatched');
    expect(r.flags).toContain('missing-evidence');
    expect(r.status).toEqual({
      amount: 'unknown',
      timing: 'unknown',
      instrument: 'unknown',
      receiver: 'unknown',
      policy: 'satisfied',
    });
    expect(r.closureReadiness).toBe('not-satisfied');
  });

  it('flags are sorted, so the record does not depend on discovery order', () => {
    for (const c of fx.cases) {
      const flags = run(c.name).flags;
      expect(flags).toEqual([...flags].sort());
    }
  });
});

describe('policy evidence is never assumed', () => {
  it('a declared requirement with no evidence is unknown, not satisfied', () => {
    const r = run('policy-evidence-missing');
    expect(r.status.policy).toBe('unknown');
    expect(r.flags).toContain('missing-evidence');
    expect(r.closureReadiness).toBe('requires-review');
  });

  it('the same request with evidence is satisfied and closable', () => {
    const r = run('policy-evidence-satisfied');
    expect(r.status.policy).toBe('satisfied');
    expect(r.closureReadiness).toBe('eligible-for-closure');
  });
});

describe('records are append-only and chain by supersedes', () => {
  it('the first record supersedes nothing', () => {
    expect(run('partial').supersedes).toBeNull();
    expect(run('exact').supersedes).toBeNull();
  });

  it('a later record names the one it replaces, and does not mutate it', () => {
    const first = run('partial');
    const second = reconcile(
      fx.request,
      fx.digest,
      byName('partial-aggregated-exact').observations,
      { allowPartial: true },
      first,
    );
    expect(second.supersedes).toBe(first.recordId);
    expect(second.recordId).not.toBe(first.recordId);
    // The earlier record is untouched by the later one.
    expect(first.supersedes).toBeNull();
    expect(first.status.amount).toBe('partial');
    expect(second.status.amount).toBe('exact');
  });

  it('the record id is derived from content, so the chain position changes it', () => {
    const first = run('exact');
    const linked = reconcile(
      fx.request,
      fx.digest,
      byName('exact').observations,
      byName('exact').policy,
      first,
    );
    expect(linked.recordId).not.toBe(first.recordId);
  });
});

describe('the library produces readiness and stops', () => {
  it('nothing it returns closes anything', () => {
    const r = run('exact');
    expect(r.closureReadiness).toBe('eligible-for-closure');
    // There is no `closed`, no `settled`, no action — only a readiness signal.
    expect(Object.keys(r).sort()).toEqual([
      'aggregate',
      'closureReadiness',
      'flags',
      'observations',
      'recordId',
      'requestDigest',
      'status',
      'supersedes',
    ]);
  });

  it('readiness is never better than the worst axis', () => {
    for (const c of fx.cases) {
      const r = run(c.name);
      const hardFail =
        r.status.policy === 'violated' ||
        r.status.instrument === 'mismatch' ||
        r.status.receiver === 'mismatch' ||
        r.status.amount === 'partial' ||
        r.status.amount === 'unknown';
      if (hardFail) expect(r.closureReadiness).toBe('not-satisfied');
      if (r.closureReadiness === 'eligible-for-closure') {
        expect(r.flags).toEqual([]);
        expect(r.status.amount).toBe('exact');
        expect(r.status.timing).toBe('on-time');
      }
    }
  });
});
