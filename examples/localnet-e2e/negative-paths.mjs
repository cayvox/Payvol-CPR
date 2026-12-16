/**
 * The two outcomes that are not a payment, on a real ledger (A01).
 *
 * `localnet-e2e.mjs` proves pending -> accept. This proves the other two, which
 * is the half the September 12 review built and the half our model had no way
 * to record: a transfer the recipient REJECTS, and one the sender WITHDRAWS.
 * For each it asserts that the recipient gained nothing, that the offer left
 * the pending list, and that this library refuses to turn the offer observation
 * into a payment.
 *
 * The reject flow is adapted from `tools/audit-2026-09-c/live/rejected-payment.mjs`.
 * The withdraw flow is new: no withdraw update had been captured on any network
 * we had run, so `trust.mjs` carried no withdraw choice name. This script READS
 * the name out of the update the ledger produces rather than asserting one.
 *
 *   node negative-paths.mjs      # after setup-wallets.mjs and localnet-e2e.mjs
 */
import { SDK, CustomLogAdapter } from '@canton-network/wallet-sdk';
import { SignJWT } from 'jose';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';

import * as d from '@payvol/core/draft02';

import { HOLDING_INTERFACE_FILTER, LOCALNET_TRUST } from './trust.mjs';

const OUT = 'artifacts/localnet-negative-paths.json';
const state = existsSync(OUT)
  ? JSON.parse(readFileSync(OUT))
  : { kind: 'REAL LOCALNET REJECT AND WITHDRAW', startedAt: new Date().toISOString() };
const save = () => writeFileSync(OUT, JSON.stringify(state, null, 2));
const log = (m) => console.log(m);

const original = JSON.parse(readFileSync('artifacts/localnet-e2e.json'));
const keys = {
  payer: JSON.parse(readFileSync('secrets/payer.json')),
  payee: JSON.parse(readFileSync('secrets/payee.json')),
};
const sender = original.payer.partyId;
const receiver = original.payee.partyId;

const auth = {
  method: 'self_signed',
  issuer: 'unsafe-auth',
  credentials: {
    clientId: 'ledger-api-user',
    clientSecret: 'unsafe',
    audience: 'https://canton.network.global',
    scope: '',
  },
};
const validatorUrl = new URL('http://127.0.0.1:2903/api/validator');
const registryUrl = new URL(validatorUrl.href + '/v0/scan-proxy');

try {
  const sdk = await SDK.create({
    logAdapter: new CustomLogAdapter(() => {}),
    auth,
    ledgerClientUrl: 'http://127.0.0.1:2975',
    amulet: { auth, validatorUrl, registryUrl, scanApiUrl: 'http://127.0.0.1:5012/api/scan' },
    token: { auth, validatorUrl, registries: [registryUrl] },
  });

  const submit = async (tuple, party, key) => {
    const [commands, disclosedContracts] = tuple;
    return sdk.ledger
      .prepare({ partyId: party, commands, disclosedContracts })
      .sign(key.privateKey)
      .execute({ partyId: party });
  };

  const readUpdate = async (updateId, party) => {
    const jwt = await new SignJWT({ scope: '' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('unsafe-auth')
      .setSubject('ledger-api-user')
      .setAudience('https://canton.network.global')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('unsafe'));
    const body = {
      updateId,
      updateFormat: {
        includeTransactions: {
          eventFormat: {
            filtersByParty: {
              [party]: {
                cumulative: [
                  {
                    identifierFilter: {
                      WildcardFilter: { value: { includeCreatedEventBlob: true } },
                    },
                  },
                  {
                    identifierFilter: {
                      InterfaceFilter: {
                        value: {
                          interfaceId: HOLDING_INTERFACE_FILTER,
                          includeInterfaceView: true,
                          includeCreatedEventBlob: false,
                        },
                      },
                    },
                  },
                ],
              },
            },
            verbose: true,
          },
          transactionShape: 'TRANSACTION_SHAPE_LEDGER_EFFECTS',
        },
      },
    };
    const r = await fetch('http://127.0.0.1:2975/v2/updates/update-by-id', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + jwt },
      body: JSON.stringify(body),
    });
    const data = await r.json();
    assert.equal(r.ok, true, JSON.stringify(data));
    return data;
  };

  const intake = (observationId) => ({
    observationId,
    observedAt: new Date().toISOString(),
    metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
    trust: LOCALNET_TRUST,
  });

  /** Offer `amount`, read the offer back, and return its observation record. */
  const offer = async (key, amount, reference) => {
    const payload = structuredClone(original.request.payload);
    payload.reference = reference;
    payload.requestedReceive.amount = amount;
    const digest = d.payloadDigest(payload);
    const holdingsBefore = await sdk.token.utxos.list({ partyId: receiver });
    const submitted = await submit(
      await sdk.token.transfer.create({
        sender,
        recipient: receiver,
        instrumentId: 'Amulet',
        registryUrl,
        amount,
        meta: {
          values: { 'payvol.xyz/request-digest': digest, 'payvol.xyz/profile': '0.2-draft' },
        },
      }),
      sender,
      keys.payer,
    );
    const raw = await readUpdate(submitted.updateId, receiver);
    writeFileSync(`artifacts/localnet-${key}-offer-update.json`, JSON.stringify(raw, null, 2));
    const record = d.recordFromUpdate(raw, intake(`${key}-offer`));
    assert.equal(record.ok, true, JSON.stringify(record));
    assert.equal(record.record.lifecycle, 'offered');
    const pending = await sdk.token.transfer.pending(receiver);
    const contract =
      pending.find(
        (x) =>
          x.interfaceViewValue.transfer?.meta?.values?.['payvol.xyz/request-digest'] === digest,
      ) ?? pending.find((x) => x.contractId === record.record.contractId);
    assert.ok(contract, 'the offer must be pending');
    return {
      payload,
      digest,
      holdingsBefore,
      record: record.record,
      contractId: contract.contractId,
    };
  };

  const holdingShape = (hs) =>
    hs
      .map((x) => ({ contractId: x.contractId, amount: x.interfaceViewValue.amount }))
      .sort((a, b) => a.contractId.localeCompare(b.contractId));

  // --- pending -> reject ----------------------------------------------------
  if (!state.reject?.done) {
    const made = await offer('reject', '1.25', 'LIVE-REJECT');
    log('Second offer committed, 1.25 CC');
    const rejection = await submit(
      await sdk.token.transfer.reject({
        transferInstructionCid: made.contractId,
        registryUrl,
      }),
      receiver,
      keys.payee,
    );
    const raw = await readUpdate(rejection.updateId, receiver);
    writeFileSync('artifacts/localnet-reject-update.json', JSON.stringify(raw, null, 2));
    const resolved = d.resolveOffer(made.record, raw, intake('reject-resolved'));
    assert.equal(resolved.ok, true, JSON.stringify(resolved));
    assert.equal(resolved.record.lifecycle, 'rejected');
    assert.throws(() => d.toSettlementObservation(resolved.record), /rejected/);
    const holdingsAfter = await sdk.token.utxos.list({ partyId: receiver });
    assert.deepEqual(holdingShape(holdingsAfter), holdingShape(made.holdingsBefore));
    assert.ok(
      !(await sdk.token.transfer.pending(receiver)).some((x) => x.contractId === made.contractId),
      'the rejected offer must leave the pending list',
    );
    state.reject = {
      done: true,
      offerUpdateId: made.record.updateId,
      rejectUpdateId: rejection.updateId,
      choice: resolved.record.settlement?.choice ?? readChoice(raw, made.contractId),
      lifecycle: resolved.record.lifecycle,
      recipientHoldingsUnchanged: true,
      settlementObservationRefused: true,
    };
    save();
    log('Recipient rejected; resolveOffer says rejected, and it cannot become a settlement');
  }

  // --- pending -> withdraw --------------------------------------------------
  if (!state.withdraw?.done) {
    const made = await offer('withdraw', '0.75', 'LIVE-WITHDRAW');
    log('Third offer committed, 0.75 CC');
    const withdrawal = await submit(
      await sdk.token.transfer.withdraw({
        transferInstructionCid: made.contractId,
        registryUrl,
      }),
      sender,
      keys.payer,
    );
    const raw = await readUpdate(withdrawal.updateId, receiver);
    writeFileSync('artifacts/localnet-withdraw-update.json', JSON.stringify(raw, null, 2));
    // READ the choice name the ledger used, rather than asserting one.
    const observedChoice = readChoice(raw, made.contractId);
    log(`The ledger's withdraw choice is ${JSON.stringify(observedChoice)}`);
    const policy = {
      ...LOCALNET_TRUST,
      choices: { ...LOCALNET_TRUST.choices, withdraw: [observedChoice] },
    };
    const resolved = d.resolveOffer(made.record, raw, {
      ...intake('withdraw-resolved'),
      trust: policy,
    });
    assert.equal(resolved.ok, true, JSON.stringify(resolved));
    assert.equal(resolved.record.lifecycle, 'withdrawn');
    assert.throws(() => d.toSettlementObservation(resolved.record), /withdrawn/);
    // Under the SHIPPED policy: `withdrawn` once trust.mjs names the choice,
    // `unknown` while it does not. Either way it cannot become a settlement,
    // which is the point — an outcome we cannot name is not a payment.
    const underShipped = d.resolveOffer(made.record, raw, intake('withdraw-shipped'));
    assert.equal(underShipped.ok, true);
    assert.ok(
      ['withdrawn', 'unknown'].includes(underShipped.record.lifecycle),
      `shipped policy read ${underShipped.record.lifecycle}`,
    );
    assert.throws(() => d.toSettlementObservation(underShipped.record));
    const holdingsAfter = await sdk.token.utxos.list({ partyId: receiver });
    assert.deepEqual(holdingShape(holdingsAfter), holdingShape(made.holdingsBefore));
    assert.ok(
      !(await sdk.token.transfer.pending(receiver)).some((x) => x.contractId === made.contractId),
      'the withdrawn offer must leave the pending list',
    );
    state.withdraw = {
      done: true,
      offerUpdateId: made.record.updateId,
      withdrawUpdateId: withdrawal.updateId,
      choiceReadFromLedger: observedChoice,
      lifecycleWithChoiceNamed: resolved.record.lifecycle,
      lifecycleUnderShippedPolicy: underShipped.record.lifecycle,
      recipientHoldingsUnchanged: true,
      settlementObservationRefused: true,
    };
    save();
  }

  state.passed = true;
  state.finishedAt = new Date().toISOString();
  delete state.error;
  save();
  console.log(JSON.stringify({ reject: state.reject, withdraw: state.withdraw }, null, 2));
} catch (e) {
  state.passed = false;
  state.error = { name: e.name, message: e.message };
  save();
  console.error(e.stack);
  process.exitCode = 1;
}

/** The choice exercised on `contractId` in this update, as the ledger reports it. */
function readChoice(raw, contractId) {
  const events = raw?.update?.Transaction?.value?.events ?? [];
  const hit = events.find(
    (e) => e.ExercisedEvent?.contractId === contractId && e.ExercisedEvent?.consuming === true,
  );
  return hit?.ExercisedEvent?.choice;
}
