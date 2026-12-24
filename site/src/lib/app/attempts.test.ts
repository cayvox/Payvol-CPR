/** One payment's state never shows over another request, and a reload forgets nothing. */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { IDLE, LEFT_WAITING, attemptKey, createAttempts } from './attempts';
import { payLink, pastedRequest, requestInHash } from './link';
import { checkStatus, sameAmount, statusSentence } from './check-status';
import type { LedgerTransport } from './read-source';
import type { PaymentIntent } from './wallet';

const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
  const held = new Map<string, string>();
  return { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => void held.set(k, v) };
};
const A = attemptKey('a'.repeat(64), '77.00');
const B = attemptKey('b'.repeat(64), '77.00');

describe('each request has its own state', () => {
  it('a paid request does not mark the next one paid', () => {
    const attempts = createAttempts(memory());
    attempts.set(A, { phase: 'settled', updateId: '1220aa' });
    expect(attempts.get(B)).toEqual(IDLE);
    expect(attempts.get(null)).toEqual(IDLE);
    expect(attempts.get(A).updateId).toBe('1220aa');
  });

  it('another amount for the same request is another payment', () => {
    expect(attemptKey('x', '1')).not.toBe(attemptKey('x', '2'));
  });

  it('survives a reload, so a paid request is not offered twice', () => {
    const store = memory();
    createAttempts(store).set(A, { phase: 'settled', updateId: '1220aa' });
    expect(createAttempts(store).get(A)).toEqual({ phase: 'settled', updateId: '1220aa' });
  });

  it('a payment left with the wallet open comes back as unknown, not as new', () => {
    const store = memory();
    createAttempts(store).set(A, { phase: 'awaiting' });
    expect(createAttempts(store).get(A)).toEqual({ phase: 'unknown', reason: LEFT_WAITING });
  });

  it('works with no storage, and with storage holding rubbish', () => {
    const blocked = createAttempts(null);
    blocked.set(A, { phase: 'awaiting' });
    expect(blocked.get(A).phase).toBe('awaiting');
    for (const rubbish of ['{', '{}', '[1,[2,3],["k"],["k",{}]]', 'null']) {
      const store = { getItem: () => rubbish, setItem: () => undefined };
      expect(createAttempts(store).get('k')).toEqual(IDLE);
    }
  });

  it('tells its readers', () => {
    const attempts = createAttempts(null);
    let heard = 0;
    const stop = attempts.subscribe(() => (heard += 1));
    attempts.set(A, { phase: 'awaiting' });
    stop();
    attempts.set(A, { phase: 'failed', reason: 'x' });
    expect(heard).toBe(1);
  });

  it('the control reads it, and keeps no phase of its own', () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const island = readFileSync(join(src, 'components', 'app', 'AppConnect.tsx'), 'utf8');
    expect(island).toContain('attempts.get(key)');
    expect(island).not.toMatch(/setPhase\(/);
    expect(island).toContain("control.state === 'unknown' ? look");
  });
});

describe('a request in an address', () => {
  const uri = 'canton:a%3A%3A1220?instrument=b%2FC&amount=1.5';
  it('goes in and comes back unchanged', () => {
    const link = payLink(uri, 'https://payvol.xyz');
    expect(link).toBe(`https://payvol.xyz/app/pay#${uri}`);
    expect(requestInHash(new URL(link).hash)).toBe(uri);
    expect(pastedRequest(`  ${link}\n`)).toBe(uri);
  });
  it('is only taken when it is one', () => {
    for (const hash of ['', '#', '#main', '#reference=INV-1']) expect(requestInHash(hash)).toBe('');
    expect(pastedRequest('https://example.com/x')).toBe('https://example.com/x');
    expect(pastedRequest(' hello ')).toBe('hello');
  });
});

describe('looking for a payment with no answer', () => {
  const PAYEE = `shop::1220${'b'.repeat(64)}`;
  const intent: PaymentIntent = {
    recipient: PAYEE,
    instrument: 'x/Y',
    amount: '25.0',
    reference: 'INV-7',
    digest: 'd',
  };
  const update = (reference: string, amount: string, receiver = PAYEE): unknown => ({
    updateId: `1220${reference}`,
    arguments: {
      receiver,
      amount,
      meta: { values: { 'splice.lfdecentralizedtrust.org/reason': reference } },
    },
  });
  const ledger = (...updates: unknown[]): LedgerTransport => ({
    kind: 'wallet',
    label: 'test',
    request: (method) => Promise.resolve(method === 'GET' ? { offset: 9 } : updates),
  });

  it('finds it by number, payee and amount together', async () => {
    const seen = await checkStatus(ledger(update('INV-7', '25.0000000000')), 'me', intent);
    expect(seen).toMatchObject({ kind: 'found', updateId: '1220INV-7' });
  });

  it('does not take the number alone for the payment', async () => {
    for (const other of [
      update('INV-7', '26'),
      update('INV-7', '25', `other::1220${'c'.repeat(64)}`),
      update('INV-70', '25'),
    ]) {
      expect((await checkStatus(ledger(other), 'me', intent)).kind).toBe('not-seen');
    }
  });

  it('never calls a failed read an empty one, and never says it was not sent', async () => {
    const broken: LedgerTransport = {
      kind: 'wallet',
      label: 'test',
      request: () => Promise.reject(new Error('no such route')),
    };
    const failed = await checkStatus(broken, 'me', intent);
    expect(failed).toEqual({ kind: 'cannot-look', said: 'no such route' });
    const { reference: _none, ...bare } = intent;
    void _none;
    const answers = [
      failed,
      await checkStatus(ledger(), 'me', intent),
      await checkStatus(ledger(), 'me', bare),
    ];
    expect(answers.map((a) => a.kind)).toEqual(['cannot-look', 'not-seen', 'no-reference']);
    for (const a of answers) {
      if (a.kind === 'found') throw new Error('nothing was there to find');
      const said = statusSentence(a, intent);
      expect(said).toContain('before you pay again');
      expect(said).not.toMatch(/not sent|nothing was sent/i);
    }
  });

  it('compares amounts as written, without a float', () => {
    expect(sameAmount('25', '25.0000000000')).toBe(true);
    expect(sameAmount('007.10', '7.1')).toBe(true);
    expect(sameAmount('0.1', '0.10000000001')).toBe(false);
    expect(sameAmount('123456789012345678.1', '123456789012345679.1')).toBe(false);
  });
});
