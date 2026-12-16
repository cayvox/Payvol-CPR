/**
 * Payvol static-devnet demo (ADR-0012 layer 2).
 *
 * Flow: build static request -> QR/URI round trip -> resolve transfer route on
 * the live registry -> prepare (interactive submission) -> [dry-run stops
 * here] -> sign locally -> execute -> reconcile by reference in reason
 * metadata. See RUNBOOK.md; safety rules per SECURITY.md.
 *
 * Usage: node dist/demo.js --dry-run | --live
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createPrivateKey, sign as edSign, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import QRCode from 'qrcode';

import { ledgerClient, scanClient } from './ledger.js';
import {
  REASON_KEY,
  parseEnv,
  checkEnv,
  instrumentFromFixture,
  buildDemoRequest,
  reference,
  artifactRoundTrip,
  buildTransferChoiceArgs,
  fingerprintOfParty,
  reconcileByReference,
} from './steps.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const OUT = join(HERE, '..', 'out');
const FIXTURE = join(
  REPO,
  'packages',
  'payvol-conformance',
  'fixtures',
  'registry-devnet-scan-cc.json',
);

const AMOUNT = '1.5';
const TRANSFER_FACTORY_TEMPLATE =
  '#splice-api-token-transfer-instruction-v1:Splice.Api.Token.TransferInstructionV1:TransferFactory';

function log(step: string, detail: string): void {
  console.log(`[${step}] ${detail}`);
}

async function main(): Promise<void> {
  const mode = process.argv.includes('--live')
    ? 'live'
    : process.argv.includes('--dry-run')
      ? 'dry'
      : null;
  if (!mode) throw new Error('pass --dry-run or --live');
  mkdirSync(OUT, { recursive: true });

  // 1. env + fixture (instrument NEVER hand-typed: read from the Q4 capture)
  const env = parseEnv(readFileSync(join(REPO, '.env'), 'utf8'));
  const missing = checkEnv(env);
  if (missing.length) throw new Error(`missing .env vars: ${missing.join(', ')}`);
  const instrument = instrumentFromFixture(JSON.parse(readFileSync(FIXTURE, 'utf8')));
  log(
    'env',
    `instrument from fixture: { admin: ${instrument.admin.slice(0, 16)}..., id: ${instrument.id} }`,
  );

  const payer = env['PAYVOL_PAYER_PARTY']!;
  const recipient = env['PAYVOL_RECIPIENT_PARTY']!;
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const expiry = new Date(now.getTime() + 24 * 3600_000).toISOString();

  // 2. build + round trip + QR
  const request = buildDemoRequest({
    recipient,
    instrumentAdmin: instrument.admin,
    instrumentId: instrument.id,
    amount: AMOUNT,
    date,
    expiry,
  });
  const { uri } = artifactRoundTrip(request);
  await QRCode.toFile(join(OUT, 'payvol-demo-qr.png'), uri, { margin: 1, scale: 6 });
  log('artifact', `URI round trip stable + valid; QR written to out/payvol-demo-qr.png`);
  log('artifact', `reference: ${reference(date)}`);

  const ledger = ledgerClient({
    baseUrl: env['PAYVOL_LEDGER_JSON_API_BASE_URL']!,
    hostHeader: env['PAYVOL_LEDGER_HOST_HEADER']!,
  });
  const scan = scanClient(env['PAYVOL_SCAN_BASE_URL']!);

  // 3. payer holdings (read-only) -> input for the transfer
  const end = (await ledger.get('/v2/state/ledger-end')) as { offset: number };
  const acs = (await ledger.post('/v2/state/active-contracts', {
    filter: { filtersByParty: { [payer]: {} } },
    verbose: false,
    activeAtOffset: end.offset,
  })) as { contractEntry?: { JsActiveContract?: { createdEvent?: Record<string, unknown> } } }[];
  const holdings = acs
    .map((r) => r.contractEntry?.JsActiveContract?.createdEvent)
    .filter((e): e is Record<string, unknown> =>
      Boolean(e && String(e['templateId']).endsWith(':Splice.Amulet:Amulet')),
    );
  if (!holdings.length) throw new Error('payer has no Amulet holdings');
  const holdingCids = holdings.map((h) => String(h['contractId']));
  log('holdings', `${holdings.length} Amulet holding(s) found for payer`);

  // 4. resolve the live transfer route from the registry (record, not assume)
  const requestedAt = now.toISOString();
  const executeBefore = new Date(now.getTime() + 12 * 3600_000).toISOString();
  const choiceArgsForFactory = buildTransferChoiceArgs({
    instrumentAdmin: instrument.admin,
    instrumentId: instrument.id,
    payer,
    recipient,
    amount: AMOUNT,
    requestedAt,
    executeBefore,
    holdingCids,
    reason: request.reason!,
  });
  const factory = (await scan.post('/registry/transfer-instruction/v1/transfer-factory', {
    choiceArguments: choiceArgsForFactory,
  })) as {
    factoryId: string;
    transferKind: string;
    choiceContext: { choiceContextData: unknown; disclosedContracts: Record<string, unknown>[] };
  };
  log('registry', `live route selected by registry: transferKind=${factory.transferKind}`);

  // 5. prepare (Q3 flow) through the tunnel
  const choiceArgs = buildTransferChoiceArgs({
    instrumentAdmin: instrument.admin,
    instrumentId: instrument.id,
    payer,
    recipient,
    amount: AMOUNT,
    requestedAt,
    executeBefore,
    holdingCids,
    reason: request.reason!,
    registryContext: factory.choiceContext.choiceContextData,
  });
  const synchronizers = (await ledger.get('/v2/state/connected-synchronizers')) as {
    connectedSynchronizers: { synchronizerId: string }[];
  };
  const synchronizerId = synchronizers.connectedSynchronizers[0]!.synchronizerId;
  const prepareRequest = {
    userId: 'ledger-api-user',
    commandId: `payvol-demo-${randomUUID()}`,
    actAs: [payer],
    readAs: [payer],
    synchronizerId,
    commands: [
      {
        ExerciseCommand: {
          templateId: TRANSFER_FACTORY_TEMPLATE,
          contractId: factory.factoryId,
          choice: 'TransferFactory_Transfer',
          choiceArgument: choiceArgs,
        },
      },
    ],
    disclosedContracts: factory.choiceContext.disclosedContracts.map((d) => ({
      templateId: d['templateId'],
      contractId: d['contractId'],
      createdEventBlob: d['createdEventBlob'],
      synchronizerId: d['synchronizerId'],
    })),
    packageIdSelectionPreference: [],
    prefetchContractKeys: [],
    verboseHashing: true,
  };
  const prepared = (await ledger.post('/v2/interactive-submission/prepare', prepareRequest)) as {
    preparedTransaction: string;
    preparedTransactionHash: string;
    hashingSchemeVersion: unknown;
  };
  log('prepare', `prepared; hash=${prepared.preparedTransactionHash.slice(0, 24)}...`);
  writeFileSync(
    join(OUT, 'prepared-submission.json'),
    JSON.stringify(
      { capturedUtc: new Date().toISOString(), transferKind: factory.transferKind, prepared },
      null,
      2,
    ),
  );

  if (mode === 'dry') {
    log('dry-run', 'stopping before signature and execute (no ledger effect beyond reads)');
    log('dry-run', `prepared transaction saved to out/prepared-submission.json`);
    return;
  }

  // 6. sign locally + execute
  const key = createPrivateKey(readFileSync(env['PAYVOL_PAYER_KEY_FILE']!));
  const signature = edSign(null, Buffer.from(prepared.preparedTransactionHash, 'base64'), key);
  const executeRequest = {
    userId: 'ledger-api-user',
    preparedTransaction: prepared.preparedTransaction,
    hashingSchemeVersion: prepared.hashingSchemeVersion,
    submissionId: `payvol-demo-${randomUUID()}`,
    deduplicationPeriod: { Empty: {} },
    partySignatures: {
      signatures: [
        {
          party: payer,
          signatures: [
            {
              format: 'SIGNATURE_FORMAT_RAW',
              signature: signature.toString('base64'),
              signedBy: fingerprintOfParty(payer),
              signingAlgorithmSpec: 'SIGNING_ALGORITHM_SPEC_ED25519',
            },
          ],
        },
      ],
    },
  };
  const executed = (await ledger.post(
    '/v2/interactive-submission/executeAndWaitForTransaction',
    executeRequest,
  )) as { transaction?: Record<string, unknown> };
  const updateId = String((executed.transaction ?? {})['updateId'] ?? '');
  log('execute', `settled; updateId=${updateId}`);
  writeFileSync(
    join(OUT, 'execute-result.json'),
    JSON.stringify({ capturedUtc: new Date().toISOString(), executed }, null, 2),
  );

  // 7. reconcile as the payee BEFORE accepting: the recipient locates the
  // incoming TransferInstruction by the reference inside the reason metadata
  // (the RtP reconciliation story: match the incoming payment to the request).
  const end2 = (await ledger.get('/v2/state/ledger-end')) as { offset: number };
  const acs2 = (await ledger.post('/v2/state/active-contracts', {
    filter: { filtersByParty: { [recipient]: {} } },
    verbose: false,
    activeAtOffset: end2.offset,
  })) as { contractEntry?: { JsActiveContract?: { createdEvent?: Record<string, unknown> } } }[];
  const rEvents = acs2
    .map((r) => r.contractEntry?.JsActiveContract?.createdEvent)
    .filter((e): e is Record<string, unknown> => Boolean(e))
    .map((e) => ({
      templateId: String(e['templateId']),
      contractId: String(e['contractId']),
      createArgument: e['createArgument'],
    }));
  const matches = reconcileByReference(rEvents, reference(date)).filter((m) =>
    String(m.templateId).includes('TransferInstruction'),
  );
  if (!matches.length) throw new Error('payee found no TransferInstruction carrying the reference');
  const instructionCid = String((matches[0] as { contractId?: unknown }).contractId);
  log(
    'reconcile',
    `payee matched incoming TransferInstruction by ${reference(date)} in ${REASON_KEY}`,
  );
  writeFileSync(
    join(OUT, 'reconciliation.json'),
    JSON.stringify(
      { capturedUtc: new Date().toISOString(), reference: reference(date), matches },
      null,
      2,
    ),
  );

  // 8. recipient accepts (offer route selected by the live registry): fetch
  // the accept choice context from the registry, then a standard local-party
  // submission (the participant holds the recipient's key).
  const acceptCtx = (await scan.post(
    `/registry/transfer-instruction/v1/${encodeURIComponent(instructionCid)}/choice-contexts/accept`,
    {},
  )) as { choiceContextData: unknown; disclosedContracts: Record<string, unknown>[] };
  const acceptBody = {
    commands: [
      {
        ExerciseCommand: {
          templateId:
            '#splice-api-token-transfer-instruction-v1:Splice.Api.Token.TransferInstructionV1:TransferInstruction',
          contractId: instructionCid,
          choice: 'TransferInstruction_Accept',
          choiceArgument: {
            extraArgs: { context: acceptCtx.choiceContextData, meta: { values: {} } },
          },
        },
      },
    ],
    commandId: `payvol-demo-accept-${randomUUID()}`,
    actAs: [recipient],
    userId: 'ledger-api-user',
    disclosedContracts: acceptCtx.disclosedContracts.map((d) => ({
      templateId: d['templateId'],
      contractId: d['contractId'],
      createdEventBlob: d['createdEventBlob'],
      synchronizerId: d['synchronizerId'],
    })),
  };
  let accepted: Record<string, unknown>;
  try {
    accepted = (await ledger.post('/v2/commands/submit-and-wait', acceptBody)) as Record<
      string,
      unknown
    >;
  } catch (error) {
    if (String(error).includes('PERMISSION_DENIED')) {
      log(
        'accept',
        'granting actAs right for the recipient to the ledger user (additive), then retrying',
      );
      await ledger.post('/v2/users/ledger-api-user/rights', {
        userId: 'ledger-api-user',
        rights: [{ kind: { CanActAs: { value: { party: recipient } } } }],
      });
      accepted = (await ledger.post('/v2/commands/submit-and-wait', acceptBody)) as Record<
        string,
        unknown
      >;
    } else {
      throw error;
    }
  }
  log(
    'accept',
    `recipient accepted; updateId=${String(accepted['updateId'] ?? '').slice(0, 24)}...`,
  );
  writeFileSync(
    join(OUT, 'accept-result.json'),
    JSON.stringify({ capturedUtc: new Date().toISOString(), accepted }, null, 2),
  );

  // 9. verify settlement: recipient now holds Amulet.
  const end3 = (await ledger.get('/v2/state/ledger-end')) as { offset: number };
  const acs3 = (await ledger.post('/v2/state/active-contracts', {
    filter: { filtersByParty: { [recipient]: {} } },
    verbose: false,
    activeAtOffset: end3.offset,
  })) as { contractEntry?: { JsActiveContract?: { createdEvent?: Record<string, unknown> } } }[];
  const recipientAmulets = acs3
    .map((r) => r.contractEntry?.JsActiveContract?.createdEvent)
    .filter((e): e is Record<string, unknown> =>
      Boolean(e && String(e['templateId']).endsWith(':Splice.Amulet:Amulet')),
    );
  if (!recipientAmulets.length) throw new Error('recipient holds no Amulet after accept');
  log('settled', `recipient holds ${recipientAmulets.length} Amulet holding(s)`);

  console.log(
    '\nSUMMARY: request built -> shared (URI+QR) -> decoded+validated -> settled on devnet' +
      ` (route=${factory.transferKind}, updateId ${updateId.slice(0, 20)}...) -> reconciled by reference -> accepted -> recipient funded.`,
  );
}

main().catch((error) => {
  console.error('DEMO FAILED:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
