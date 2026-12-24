import { describe, expect, it } from 'vitest';
import { payloadDigest } from './canonical';
import { draftPosting, writePostings, type PostingColumn } from './connect';
import { reconcile, type SettlementObservation } from './reconcile';
import type { PayvolPayload } from './types';

const COIN = { admin: 'registry::1220ab', id: 'Amulet' };
const PAYEE = 'northwind::1220cd';
const payload = {
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton:devnet', synchronizerPolicy: 'any' },
  payee: { party: PAYEE },
  requestedReceive: {
    amount: '1250.00',
    instrument: COIN,
    destination: { owner: PAYEE, provider: '', id: '' },
  },
  securityRequirement: { mode: 'unsignedAllowed', allowedSuites: [] },
  reference: 'INV-0045',
  dueDate: '2026-08-31',
} satisfies PayvolPayload;
const digest = payloadDigest(payload);

const seen = (n: number, over: Partial<SettlementObservation> = {}): SettlementObservation => ({
  observationId: `o-${n}`,
  updateId: `u-${n}`,
  lifecycle: 'settled',
  digest,
  profile: '0.2-draft',
  instrument: COIN,
  amount: '1250.00',
  receiver: PAYEE,
  effectiveAt: '2026-09-01T10:00:00Z',
  ...over,
});
const line = (observations: SettlementObservation[], paidBy?: string, p: PayvolPayload = payload) =>
  draftPosting({
    payload: p,
    observations,
    record: reconcile(p, payloadDigest(p), observations, { allowPartial: false }),
    ...(paidBy === undefined ? {} : { paidBy }),
  });
const COLUMNS: PostingColumn[] = [
  { name: 'Invoice', from: 'reference' },
  { name: 'Paid', from: 'amount' },
  { name: 'Payer', from: 'paidBy' },
  { name: 'Account', value: '1400' },
];

describe('draftPosting', () => {
  it('joins the request, the settlement and the record', () => {
    expect(line([seen(1)], 'acme::1220aa')).toMatchObject({
      reference: 'INV-0045',
      dueDate: '2026-08-31',
      settledAt: '2026-09-01T10:00:00Z',
      amount: '1250.00',
      instrument: 'Amulet',
      paidBy: 'acme::1220aa',
      timing: 'late',
      closureReadiness: 'requires-review',
      requestDigest: digest,
    });
  });
  it('leaves empty what nobody stated', () => {
    const p: PayvolPayload = { ...payload };
    delete p.reference;
    delete p.dueDate;
    const o = seen(1, { digest: payloadDigest(p) });
    expect(line([o], undefined, p)).toMatchObject({ reference: null, dueDate: null, paidBy: null });
  });
  it('dates two halves by the later one, whatever the offset', () => {
    const early = seen(1, { amount: '625.00', effectiveAt: '2026-08-30T23:30:00-02:00' });
    const later = seen(2, { amount: '625.00', effectiveAt: '2026-08-31T02:00:00Z' });
    expect(line([early, later])).toMatchObject({
      settledAt: '2026-08-31T02:00:00Z',
      settledOn: '2026-08-31',
    });
    expect(line([early]).settledOn).toBe('2026-08-31');
    expect(line([later, early]).amount).toBe('1250.00');
  });
  it('states no time when one settlement has none', () => {
    const blank = seen(2, { amount: '625.00' });
    delete blank.effectiveAt;
    expect(line([seen(1, { amount: '625.00' }), blank]).settledAt).toBeNull();
  });
  it('refuses a record about another request or other observations', () => {
    const record = reconcile(payload, digest, [seen(1)], { allowPartial: false });
    const other = { ...payload, reference: 'INV-0046' };
    expect(() => draftPosting({ payload: other, record, observations: [seen(1)] })).toThrow(
      /another request/,
    );
    expect(() => draftPosting({ payload, record, observations: [seen(2)] })).toThrow(
      /other observations/,
    );
  });
  it('refuses to draft a line without a total', () => {
    expect(() => line([seen(1, { instrument: { admin: 'x', id: 'USD' } })])).toThrow(/no total/);
  });
});

describe('writePostings', () => {
  const draft = line([seen(1)], 'Acme, "North"');

  it('writes RFC 4180: a header, CRLF, and quotes only where they are needed', () => {
    expect(writePostings([draft], { as: 'csv', columns: COLUMNS })).toBe(
      'Invoice,Paid,Payer,Account\r\nINV-0045,1250.00,"Acme, ""North""",1400\r\n',
    );
  });
  it('writes a decimal comma beside a semicolon, and only in the amount', () => {
    const out = writePostings([{ ...draft, reference: '20.26' }], {
      as: 'csv',
      columns: COLUMNS,
      delimiter: ';',
      decimalMark: ',',
    });
    expect(out.split('\r\n')[1]).toBe('20.26;1250,00;"Acme, ""North""";1400');
  });
  it('writes JSON under the same names, with the amount as text', () => {
    const [row] = JSON.parse(
      writePostings([{ ...draft, paidBy: null }], { as: 'json', columns: COLUMNS }),
    );
    expect(row).toEqual({ Invoice: 'INV-0045', Paid: '1250.00', Payer: null, Account: '1400' });
  });
  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\r=1', '\uFF1D1'])(
    'refuses %j, which a spreadsheet may run',
    (reference) => {
      expect(() =>
        writePostings([{ ...draft, reference }], { as: 'csv', columns: COLUMNS }),
      ).toThrow(/spreadsheet/);
    },
  );
  it('refuses columns that would lose a value', () => {
    const twice = [COLUMNS[0]!, { ...COLUMNS[1]!, name: 'Invoice' }] as PostingColumn[];
    for (const columns of [[], twice, [{ name: ' ', value: 'x' }]])
      expect(() => writePostings([draft], { as: 'json', columns })).toThrow();
  });
  it('writes the header alone when there is nothing to post', () => {
    expect(writePostings([], { as: 'csv', columns: COLUMNS })).toBe(
      'Invoice,Paid,Payer,Account\r\n',
    );
  });
});
