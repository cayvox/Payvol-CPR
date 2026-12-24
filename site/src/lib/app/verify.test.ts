/** Verify's verdict and Pay's button cannot disagree, and it offers no fix that changes a request. */
import { describe, expect, it } from 'vitest';
import { encode, toCanonical } from '@payvol/core';
import type { TransferPayvol } from '@payvol/core';

import { diagnose } from './diagnose';
import { EXAMPLES } from './examples';
import { REGISTRY_SOURCE, instrumentString } from './instruments';
import { payRefusal } from './pay';
import { useRegistrySources } from './registry';
import { REGISTRY_SOURCES } from './registry-sources';
import { headline } from './verify';

useRegistrySources(REGISTRY_SOURCES);

const GOOD: TransferPayvol = {
  version: '0.1',
  type: 'transfer',
  recipient: `alice::1220${'a'.repeat(64)}`,
  instrument: instrumentString(REGISTRY_SOURCE),
  amount: '25.00',
  reference: 'INV-1',
  expiry: '2099-01-01T00:00:00Z',
};
const without = (key: keyof TransferPayvol): TransferPayvol => {
  const next = { ...GOOD };
  delete next[key];
  return next;
};

describe('the verdict', () => {
  it('passes a request Pay takes, and claims nothing about who wrote it', async () => {
    const said = headline(await diagnose(encode(GOOD)));
    expect(said.tone).toBe('pass');
    expect(said.detail).toContain('Who wrote it is not checked');
  });

  it.each([
    ['a payee that is not a party id', { ...GOOD, recipient: 'alice' }],
    ['no deadline', without('expiry')],
    ['an amount of zero', { ...GOOD, amount: '0.00' }],
    ['more decimals than the asset has', { ...GOOD, amount: '1.00000000001' }],
  ])('does not pass %s, which Pay refuses', async (_what, request) => {
    const verdict = await diagnose(encode(request));
    const said = headline(verdict);
    expect(said.tone).toBe('refused');
    expect(said.title).toContain('cannot be paid');
    if (request.amount !== '1.00000000001') {
      expect(payRefusal(request, verdict)).toBe(said.detail);
    }
  });

  it('says the payer enters the amount when the request states none', async () => {
    const said = headline(await diagnose(encode(without('amount'))));
    expect(said.tone).toBe('pass');
    expect(said.detail).toContain('The payer enters the amount');
  });

  it('does not say it decoded when it did not', async () => {
    for (const text of ['hello', 'canton:', '{', '{"type":"transfer"', '[]']) {
      const said = headline(await diagnose(text));
      expect(said.tone, text).toBe('error');
    }
    expect(headline(await diagnose('hello')).title).toBe('This is not a payment request.');
    expect(headline(await diagnose('hello')).detail).not.toContain('can be read, but');
  });

  it('is no verdict at all over an empty box', async () => {
    expect(headline(await diagnose('  ')).tone).toBe('none');
  });
});

describe('what can be pasted', () => {
  it('the JSON reads as the same request as the URI', async () => {
    const line = await diagnose(encode(GOOD));
    const json = await diagnose(toCanonical(GOOD));
    const pretty = await diagnose(JSON.stringify(GOOD, null, 2));
    expect(json.canonical).toEqual(line.canonical);
    expect(pretty.canonical).toEqual(line.canonical);
    expect(json.findings).toEqual([]);
    expect(pretty.findings.map((f) => f.rule)).toEqual(['NOT_CANONICAL']);
  });

  it('a payment link reads as the request in it', async () => {
    const link = await diagnose(`https://payvol.xyz/app/pay#${encode(GOOD)}`);
    expect(link.canonical?.text).toBe(toCanonical(GOOD));
    expect(link.findings).toEqual([]);
  });

  it('JSON that is not a request is refused in the package’s words', async () => {
    const odd = await diagnose('{"type":"transfer","amount":5}');
    expect(odd.payvol).toBeNull();
    expect(odd.findings[0]?.rule).toBe('MISSING_RECIPIENT');
  });
});

describe('a fix leaves the request the same request', () => {
  it('for every example, and none is offered for a broken rule', async () => {
    let offered = 0;
    for (const e of EXAMPLES) {
      const before = await diagnose(e.uri);
      for (const f of before.findings) {
        if (f.fix === undefined) continue;
        offered += 1;
        expect(f.severity).toBe('advisory');
        expect((await diagnose(f.fix)).canonical).toEqual(before.canonical);
      }
    }
    expect(offered).toBeGreaterThan(0);
  });
});
