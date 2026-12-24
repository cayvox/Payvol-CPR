/** An answer a wallet gave is read whole or refused, and never read as an empty ledger. */
import { describe, expect, it } from 'vitest';

import { walletTransport } from './transports';

const read = (answer: unknown): Promise<unknown> =>
  walletTransport({ request: () => Promise.resolve(answer) }, 'w').request('GET', '/v2/x');

describe('a wallet’s ledger answer', () => {
  it.each([
    ['as text in `response`', { response: '[{"update":1}]' }],
    ['already parsed in `response`', { response: [{ update: 1 }] }],
    ['as the body itself', [{ update: 1 }]],
    ['as text', '[{"update":1}]'],
  ])('is the same %s', async (_how, answer) => {
    expect(await read(answer)).toEqual([{ update: 1 }]);
  });

  it('an empty list is an empty list', async () => {
    expect(await read({ response: '[]' })).toEqual([]);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an empty envelope', { response: undefined }],
    ['a page instead of JSON', { response: '<html>busy</html>' }],
    ['the ledger’s own error', { code: 'NOT_FOUND', cause: 'gone', grpcCodeValue: 5 }],
  ])('%s is a failed read, not an empty one', async (_what, answer) => {
    await expect(read(answer)).rejects.toThrow();
  });
});
