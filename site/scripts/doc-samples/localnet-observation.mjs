// The reconciliation half of a LocalNet payment, in the shape the adapter reads.
//
// THE UPDATES BELOW ARE REPRESENTATIVE, NOT A REPLAY. They carry the structure
// of what a Ledger API `update-by-id` returns, and stand-in identifiers —
// `pkg`, `iface`, `holding-iface`, `offer-contract`, `payee-holding` — chosen
// so the sample reads. A real network's package ids are 64 hex characters and
// are its own; never copy these into a trust policy.
//
// The genuine captures, with real package ids and real interface views, are not
// part of the published packages, so a sample that installs them cannot read
// them.
//
// No network is touched either way.
import {
  recordFromUpdate,
  resolveOffer,
  toSettlementObservation,
  reconcile,
  payloadDigest,
} from '@payvol/core/draft02';

// The request that was paid, as it was on the wire.
const payload = {
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton-localnet', synchronizerPolicy: 'any' },
  payee: {
    party: 'payvol-030-payee::1220545378cb834f99674270bed3479adfbf38378d3a35225214f07ad18a2e557bdc',
  },
  requestedReceive: {
    instrument: {
      admin: 'DSO::12200eed16a671e197699ed457f66917dd732a38d489e5b059a0250086ae4d2a37ee',
      id: 'Amulet',
    },
    amount: '1.5',
    destination: {
      owner:
        'payvol-030-payee::1220545378cb834f99674270bed3479adfbf38378d3a35225214f07ad18a2e557bdc',
      provider: 'DSO::12200eed16a671e197699ed457f66917dd732a38d489e5b059a0250086ae4d2a37ee',
      id: '',
    },
  },
  expiry: '2026-09-08T13:09:53.927Z',
};
const digest = payloadDigest(payload);

// The offer, reduced to the fields the adapter reads. Stand-in identifiers; see
// the note at the top for where the genuine captures live.
const rawResponse = {
  update: {
    Transaction: {
      value: {
        updateId: '1220a157517ffc8ed0d02baea8cfaef1d38ce7a17e5b1e37901fa9897b008ce269a7',
        effectiveAt: '2026-09-08T11:09:53.927Z',
        events: [
          {
            CreatedEvent: {
              templateId: 'pkg:Splice.Api.Token.TransferInstructionV1:TransferInstruction',
              contractId: 'offer-contract',
              createArgument: {
                transfer: {
                  receiver:
                    'payvol-030-payee::1220545378cb834f99674270bed3479adfbf38378d3a35225214f07ad18a2e557bdc',
                  amount: '1.5',
                  instrumentId: {
                    admin:
                      'DSO::12200eed16a671e197699ed457f66917dd732a38d489e5b059a0250086ae4d2a37ee',
                    id: 'Amulet',
                  },
                  meta: {
                    values: {
                      'payvol.xyz/request-digest': digest,
                      'payvol.xyz/profile': '0.2-draft',
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
};

// The acceptance the recipient signed, which is what makes the offer a payment.
const acceptResponse = {
  update: {
    Transaction: {
      value: {
        updateId: '1220dca9433d631dbe0d67de51d4f8815aaee06e1c670003babcef3c0c9868280661',
        effectiveAt: '2026-09-08T11:09:55.104Z',
        events: [
          {
            ExercisedEvent: {
              contractId: 'offer-contract',
              consuming: true,
              choice: 'TransferInstruction_Accept',
              templateId: 'pkg:Splice.Api.Token.TransferInstructionV1:TransferInstruction',
              interfaceId: 'iface:Splice.Api.Token.TransferInstructionV1:TransferInstruction',
              exerciseResult: {
                output: {
                  tag: 'TransferInstructionResult_Completed',
                  value: { receiverHoldingCids: ['payee-holding'] },
                },
              },
            },
          },
          {
            CreatedEvent: {
              templateId: 'pkg:Splice.Amulet:Amulet',
              contractId: 'payee-holding',
              // The token standard's own view of the credited holding. The
              // Ledger API returns it only when the query asks for the
              // interface; a wildcard filter alone gives interfaceViews: [].
              interfaceViews: [
                {
                  interfaceId: 'holding-iface:Splice.Api.Token.HoldingV1:Holding',
                  viewStatus: { code: 0, message: '', details: [] },
                  viewValue: {
                    owner: payload.payee.party,
                    instrumentId: payload.requestedReceive.instrument,
                    amount: '1.5',
                    lock: null,
                  },
                },
              ],
            },
          },
        ],
      },
    },
  },
};

// Which templates and choices this deployment trusts. Payvol ships no default:
// the package ids a network runs are its own configuration, not a library fact.
const trust = {
  offerTemplates: [
    {
      packageId: 'pkg',
      module: 'Splice.Api.Token.TransferInstructionV1',
      entity: 'TransferInstruction',
    },
  ],
  offerInterfaces: [
    {
      packageId: 'iface',
      module: 'Splice.Api.Token.TransferInstructionV1',
      entity: 'TransferInstruction',
    },
  ],
  choices: {
    accept: ['TransferInstruction_Accept'],
    reject: ['TransferInstruction_Reject'],
    withdraw: [],
  },
  holdingInterfaces: [
    { packageId: 'holding-iface', module: 'Splice.Api.Token.HoldingV1', entity: 'Holding' },
  ],
  completedResultTag: 'TransferInstructionResult_Completed',
};
const input = {
  observationId: 'localnet-transfer',
  observedAt: '2026-09-08T11:10:02.000Z',
  metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
  trust,
};

const observed = recordFromUpdate(rawResponse, input);
console.log('adapter read ', 'ok =', observed.ok);
if (!observed.ok) {
  console.log('missing      ', observed.missing.join(', '));
} else {
  console.log('digest match ', observed.record.digest === digest);
  console.log('amount       ', observed.record.amount);
  console.log('receiver ok  ', observed.record.receiver === payload.payee.party);
  // Creating a TransferInstruction is an OFFER. It is not yet a payment.
  console.log('lifecycle    ', observed.record.lifecycle);

  const settled = resolveOffer(observed.record, acceptResponse, input);
  console.log('after accept ', settled.ok ? settled.record.lifecycle : settled.missing.join(', '));
  if (!settled.ok) throw new Error('the acceptance did not resolve');
  console.log('settled at   ', settled.record.effectiveAt);
  // What ARRIVED, read from the credited holding's own view.
  console.log('credited     ', settled.record.settlement.credited[0].amount);
  console.log('credited to  ', settled.record.settlement.credited[0].owner === payload.payee.party);

  const record = reconcile(payload, digest, [toSettlementObservation(settled.record)], {
    allowPartial: false,
    evidenceWindow: { from: '2026-09-08T00:00:00Z', to: '2026-09-09T00:00:00Z' },
  });
  console.log('amount       ', record.status.amount);
  console.log('timing       ', record.status.timing);
  console.log('instrument   ', record.status.instrument);
  console.log('receiver     ', record.status.receiver);
  console.log('flags        ', record.flags.length === 0 ? '(none)' : record.flags.join(','));
  console.log('readiness    ', record.closureReadiness);
}
