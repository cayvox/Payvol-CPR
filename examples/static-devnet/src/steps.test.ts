import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { decode } from '@payvol/core';

import {
  REASON_KEY,
  parseEnv,
  checkEnv,
  instrumentFromFixture,
  buildDemoRequest,
  reference,
  splitInstrument,
  artifactRoundTrip,
  buildTransferChoiceArgs,
  fingerprintOfParty,
  reconcileByReference,
} from './steps';

const fixture = {
  responses: {
    info: { adminId: 'DSO::1220aa' },
    instruments: { instruments: [{ id: 'Amulet' }] },
  },
};

describe('parseEnv / checkEnv', () => {
  it('parses KEY=value lines and ignores comments', () => {
    const env = parseEnv('# c\nPAYVOL_PAYER_PARTY=p::1\n\nPAYVOL_SCAN_BASE_URL=https://s\n');
    expect(env['PAYVOL_PAYER_PARTY']).toBe('p::1');
    expect(env['PAYVOL_SCAN_BASE_URL']).toBe('https://s');
  });

  it('reports missing required vars', () => {
    expect(checkEnv({})).toContain('PAYVOL_PAYER_PARTY');
    expect(
      checkEnv({
        PAYVOL_LEDGER_JSON_API_BASE_URL: 'x',
        PAYVOL_LEDGER_HOST_HEADER: 'x',
        PAYVOL_PAYER_PARTY: 'x',
        PAYVOL_PAYER_KEY_FILE: 'x',
        PAYVOL_RECIPIENT_PARTY: 'x',
        PAYVOL_SCAN_BASE_URL: 'x',
      }),
    ).toEqual([]);
  });
});

describe('instrumentFromFixture', () => {
  it('reads admin and id from the Q4 fixture shape', () => {
    expect(instrumentFromFixture(fixture)).toEqual({ admin: 'DSO::1220aa', id: 'Amulet' });
  });

  it('throws on a malformed fixture', () => {
    expect(() =>
      instrumentFromFixture({
        responses: { info: { adminId: '' }, instruments: { instruments: [] } },
      }),
    ).toThrow();
  });
});

describe('buildDemoRequest + round trip', () => {
  const request = buildDemoRequest({
    recipient: 'payee::1220bb',
    instrumentAdmin: 'DSO::1220aa',
    instrumentId: 'Amulet',
    amount: '1.5',
    date: '2026-08-01',
    expiry: '2026-08-02T00:00:00Z',
  });

  it('carries the reference in both reference and reason', () => {
    expect(request.reference).toBe('PAYVOL-DEMO-2026-08-01');
    expect(request.reason).toContain(reference('2026-08-01'));
  });

  it('packs instrument as admin/id and splits back', () => {
    expect(splitInstrument(request.instrument)).toEqual({ admin: 'DSO::1220aa', id: 'Amulet' });
  });

  it('survives the full artifact round trip and validation', () => {
    // Time is pinned: the fixture expiry is 2026-08-02, so a wall-clock
    // validate would start failing the day the demo date passes.
    const { uri } = artifactRoundTrip(request, new Date('2026-08-01T12:00:00Z'));
    expect(decode(uri)).toEqual(request);
  });
});

describe('buildTransferChoiceArgs', () => {
  const args = buildTransferChoiceArgs({
    instrumentAdmin: 'DSO::1220aa',
    instrumentId: 'Amulet',
    payer: 'payer::1220cc',
    recipient: 'payee::1220bb',
    amount: '1.5',
    requestedAt: '2026-08-01T10:00:00Z',
    executeBefore: '2026-08-01T22:00:00Z',
    holdingCids: ['00abc'],
    reason: 'Payvol demo invoice PAYVOL-DEMO-2026-08-01',
    registryContext: { values: { k: 'v' } },
  }) as {
    expectedAdmin: string;
    transfer: Record<string, unknown> & { meta: { values: Record<string, string> } };
    extraArgs: { context: unknown };
  };

  it('matches the Q2-verified Transfer record shape', () => {
    expect(args.expectedAdmin).toBe('DSO::1220aa');
    expect(args.transfer['sender']).toBe('payer::1220cc');
    expect(args.transfer['receiver']).toBe('payee::1220bb');
    expect(args.transfer['instrumentId']).toEqual({ admin: 'DSO::1220aa', id: 'Amulet' });
    expect(args.transfer['inputHoldingCids']).toEqual(['00abc']);
  });

  it('PLACES the reason under the verified metadata key in the arguments it builds', () => {
    // Deliberately named for what it proves. `args` is a SUBMISSION, so this
    // shows the argument was built correctly and nothing more. It is not
    // evidence that the value reaches the ledger: the M0 spike wrote a marker
    // into extraArgs.meta.values, watched it reach the prepared transaction,
    // and found it absent from the created contract
    // (docs/spike/01-MATRIX.md, row 2). The companion test below is the one
    // that checks survival, and it reads a created contract (ADR-0048).
    expect(args.transfer.meta.values[REASON_KEY]).toContain('PAYVOL-DEMO-2026-08-01');
  });

  it('and the key it uses is one a real settlement was observed to carry', () => {
    // Read off the committed devnet capture, not asserted from the submission.
    const captured = JSON.parse(
      readFileSync(
        new URL(
          '../../../packages/payvol-conformance/fixtures/reconciliation-devnet.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as {
      matches: { createArgument: { transfer: { meta: { values: Record<string, string> } } } }[];
    };
    const onLedger = captured.matches[0]!.createArgument.transfer.meta.values;
    expect(Object.keys(onLedger)).toContain(REASON_KEY);
  });

  it('passes the registry context through extraArgs verbatim', () => {
    expect(args.extraArgs.context).toEqual({ values: { k: 'v' } });
  });
});

describe('fingerprintOfParty', () => {
  it('returns the namespace suffix', () => {
    expect(fingerprintOfParty('p::1220ee')).toBe('1220ee');
    expect(() => fingerprintOfParty('no-namespace')).toThrow();
  });
});

describe('reconcileByReference', () => {
  it('finds only events whose create argument carries the reference', () => {
    const events = [
      {
        templateId: 'A',
        createArgument: { meta: { values: { [REASON_KEY]: 'x PAYVOL-DEMO-2026-08-01' } } },
      },
      { templateId: 'B', createArgument: { note: 'unrelated' } },
    ];
    const hits = reconcileByReference(events, 'PAYVOL-DEMO-2026-08-01');
    expect(hits.map((h) => h.templateId)).toEqual(['A']);
  });
});
