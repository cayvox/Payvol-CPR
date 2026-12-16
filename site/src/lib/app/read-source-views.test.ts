/**
 * MATCH NAMES WHAT MOVED THROUGH THE TOKEN STANDARD'S HOLDING VIEW.
 *
 * On payvol.xyz (2026-10-19) a cBTC payment read through the payee's wallet
 * showed "0.19 CBTC" twice beside "0.19 instrument not named" and "0.61
 * instrument not named". The named lines came from the transfer's own
 * arguments, which carry a Token Standard `instrumentId`. The unnamed ones came
 * from the registry's holding contracts, whose own fields carry an amount and
 * no `instrumentId`. Match asked for no interface view, so it had nothing to
 * name them with.
 *
 * Every fixture here is synthetic and uses only public shapes: the JSON Ledger
 * API's event fields and the Holding interface view (CIP-0056). The registry
 * template is a stand-in with made-up field names, because what matters is that
 * its fields are not the standard's.
 */
import { describe, expect, it } from 'vitest';
import {
  HOLDING_INTERFACE,
  detailsIn,
  eventFormatFor,
  readUpdateById,
  type LedgerTransport,
} from './read-source';

const ADMIN = `registrar::1220${'a'.repeat(64)}`;
const PAYER = `payer::1220${'b'.repeat(64)}`;
const PAYEE = `payee::1220${'c'.repeat(64)}`;
const VIEW_ID = `${'f'.repeat(64)}:Splice.Api.Token.HoldingV1:Holding`;

/** A created holding as a participant returns it: registry fields, plus the view when asked. */
const holding = (owner: string, amount: string, withView: boolean): Record<string, unknown> => ({
  CreatedEvent: {
    value: {
      templateId: `${'d'.repeat(64)}:Some.Registry:RegistryHolding`,
      /* Not the standard's names, on purpose. */
      createArgument: { holder: owner, amount, asset: { code: 'X' } },
      ...(withView
        ? {
            interfaceViews: [
              {
                interfaceId: VIEW_ID,
                viewValue: {
                  owner,
                  instrumentId: { admin: ADMIN, id: 'CBTC' },
                  amount,
                  lock: null,
                  meta: { values: {} },
                },
              },
            ],
          }
        : {}),
    },
  },
});

/** The transfer's own exercise, which carries the standard record. */
const exercise = {
  ExercisedEvent: {
    value: {
      choice: 'TransferFactory_Transfer',
      choiceArgument: {
        transfer: {
          sender: PAYER,
          receiver: PAYEE,
          amount: '0.1900000000',
          instrumentId: { admin: ADMIN, id: 'CBTC' },
        },
      },
    },
  },
};

const update = (withView: boolean): unknown => ({
  update: {
    Transaction: {
      value: {
        updateId: '1220' + '9'.repeat(64),
        recordTime: '2026-10-19T13:56:47Z',
        events: [
          exercise,
          holding(PAYEE, '0.1900000000', withView),
          holding(PAYER, '0.6100000000', withView),
        ],
      },
    },
  },
});

describe('the request asks for the Holding view', () => {
  it('keeps everything the party sees and adds the standard view', () => {
    const f = eventFormatFor(PAYEE, true) as {
      filtersByParty: Record<string, { cumulative: unknown[] }>;
    };
    const cumulative = f.filtersByParty[PAYEE]?.cumulative ?? [];
    expect(JSON.stringify(cumulative[0])).toContain('WildcardFilter');
    expect(JSON.stringify(cumulative[1])).toContain(HOLDING_INTERFACE);
    expect(JSON.stringify(cumulative[1])).toContain('"includeInterfaceView":true');
    expect(eventFormatFor(PAYEE, false)).toEqual({
      filtersByParty: { [PAYEE]: {} },
      verbose: true,
    });
  });
});

describe('what moved, read through the view', () => {
  it('names every created holding, with its owner, and leaves nothing unnamed', () => {
    const legs = detailsIn(update(true)).legs;
    expect(legs.filter((l) => l.instrument === '')).toEqual([]);
    expect(legs.filter((l) => l.from === 'holding')).toEqual([
      { amount: '0.1900000000', instrument: `${ADMIN}/CBTC`, from: 'holding', owner: PAYEE },
      { amount: '0.6100000000', instrument: `${ADMIN}/CBTC`, from: 'holding', owner: PAYER },
    ]);
    /* The transfer's own record is still shown, as before. */
    expect(legs.filter((l) => l.from === 'record').map((l) => l.amount)).toEqual(['0.1900000000']);
  });

  it('without the view, reproduces what the screen showed: amounts with no instrument', () => {
    const unnamed = detailsIn(update(false)).legs.filter((l) => l.instrument === '');
    expect(unnamed.map((l) => l.amount)).toEqual(['0.1900000000', '0.6100000000']);
  });

  it('still collects the parties named inside a viewed holding’s own fields', () => {
    expect(detailsIn(update(true)).parties).toEqual(expect.arrayContaining([PAYER, PAYEE, ADMIN]));
  });
});

describe('a source that refuses the view still answers', () => {
  it('retries without the view, and says it did', async () => {
    const bodies: unknown[] = [];
    const transport: LedgerTransport = {
      kind: 'wallet',
      label: 'a test wallet',
      request: async (_m, _r, body) => {
        bodies.push(body);
        if (JSON.stringify(body).includes('InterfaceFilter'))
          throw new Error('400 unknown interface');
        return update(false);
      },
    };
    const read = await readUpdateById(transport, 'u', PAYEE);
    expect(bodies).toHaveLength(2);
    expect(read.holdingViews).toBe(false);
    expect(read.reference).toBeNull();
  });

  it('uses the view when the source accepts it', async () => {
    const transport: LedgerTransport = {
      kind: 'wallet',
      label: 'w',
      request: async () => update(true),
    };
    expect((await readUpdateById(transport, 'u', PAYEE)).holdingViews).toBe(true);
  });
});
