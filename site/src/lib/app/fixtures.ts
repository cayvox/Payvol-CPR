/**
 * The captured devnet settlement, read from the committed fixtures.
 *
 * BUILD-PROMPT section 6: "Proof reads only from fixtures. No value on that
 * screen may be typed." Every field below goes through `need()`, so a fixture
 * that stops carrying one of them fails the build with the name of the missing
 * key rather than rendering an empty cell.
 *
 * This module is imported from Astro frontmatter only, never from a client
 * island, so the fixture JSON stays out of the browser bundle.
 *
 * ---------------------------------------------------------------------------
 * WHERE THE DESIGN SOURCE AND THE FIXTURES DISAGREE, AND HOW IT IS RESOLVED
 *
 * `payvol-app-proof-reference.html` shows a five step timeline at 13:03:13.66,
 * 13:03:15.02, 13:03:17.41, 13:03:18.88 and 13:03:19.32. The first and last are
 * real: they are `requestedAt` and `recordTime`, and their difference is the
 * 5.7 seconds the landing also reports. THE THREE IN THE MIDDLE ARE NOT IN ANY
 * FIXTURE. The captures carry different moments, and typing the source's
 * numbers would be inventing three timestamps for a settlement that has exactly
 * one recorded history.
 *
 * So the timeline is built from what was actually captured, and the step the
 * source calls "Signed externally" carries no time, because none was recorded.
 * That is a stronger statement than a plausible number would have been: the
 * payer signed on their own device, and the reason Payvol cannot timestamp it
 * is the reason the page exists.
 * ------------------------------------------------------------------------- */
import prepare from '../../../../packages/payvol-conformance/fixtures/interactive-submission-prepare-devnet.json';
import execute from '../../../../packages/payvol-conformance/fixtures/interactive-submission-execute-devnet.json';
import reconciliation from '../../../../packages/payvol-conformance/fixtures/reconciliation-devnet.json';
import registry from '../../../../packages/payvol-conformance/fixtures/registry-devnet-scan-cc.json';
import { need } from './need';

const transfer = need(
  reconciliation.matches?.[0]?.createArgument?.transfer,
  'reconciliation transfer',
);

const instrumentAdmin = need(transfer.instrumentId?.admin, 'transfer instrument admin');
const instrumentId = need(transfer.instrumentId?.id, 'transfer instrument id');

const requestedAt = need(transfer.requestedAt, 'transfer requestedAt');
const recordTime = need(execute.response?.transaction?.recordTime, 'execution recordTime');
const effectiveAt = need(execute.response?.transaction?.effectiveAt, 'execution effectiveAt');
const prepareCaptured = need(prepare.provenance?.capturedUtc, 'prepare provenance capturedUtc');
const executeCaptured = need(execute.provenance?.capturedUtc, 'execute provenance capturedUtc');

/** One step of the timeline. `at` is null when nothing recorded that moment. */
export interface Step {
  title: string;
  at: string | null;
  note: string;
}

/** The whole settlement, as the Proof screen needs it. Nothing here is typed. */
export const settlement = {
  network: need(prepare.provenance?.network, 'prepare provenance network'),
  reference: need(reconciliation.reference, 'reconciliation reference'),
  amount: need(transfer.amount, 'transfer amount'),
  instrument: `${instrumentAdmin}/${instrumentId}`,
  instrumentAdmin,
  instrumentId,
  sender: need(transfer.sender, 'transfer sender'),
  receiver: need(transfer.receiver, 'transfer receiver'),
  updateId: need(execute.response?.transaction?.updateId, 'execution updateId'),
  preparedHash: need(prepare.response?.preparedTransactionHash, 'prepare preparedTransactionHash'),
  hashingScheme: need(prepare.response?.hashingSchemeVersion, 'prepare hashingSchemeVersion'),
  transferKind: need(
    prepare.provenance?.transferKindSelectedByRegistry,
    'prepare transferKindSelectedByRegistry',
  ),
  requestedAt,
  recordTime,

  /** Seconds from the request to the ledger record, computed not typed. */
  elapsedSeconds: ((Date.parse(recordTime) - Date.parse(requestedAt)) / 1000).toFixed(1),

  /**
   * WHETHER IT SETTLED, DERIVED (ADR-0064).
   *
   * The Proof page carried a typed `settled` chip beside values that were all
   * read from the capture. It was true for the committed fixture and would have
   * stayed green over one that had not settled, which is a verdict that cannot
   * fail by a route we had not written down: not a check over an empty input,
   * and not a default, but a literal describing data it never consults.
   *
   * NEITHER CAPTURE CARRIES A STATUS FIELD. Checked: the execute capture has
   * `updateId`, `recordTime`, `offset` and a provenance note, and the
   * reconciliation capture has `reference` and `matches`. There is no
   * `status: "settled"` to read. So it is derived from the two facts that are
   * only true of a settlement that happened:
   *
   *  - the ledger gave it a record time and an update id, and
   *  - the payee's own view matched it back, so somebody other than the sender
   *    saw it.
   *
   * WHAT THIS WOULD NOT CATCH, stated because the value is rendered next to it:
   * it asserts RECORDED AND SEEN, not CORRECT. A transfer recorded for the
   * wrong amount or the wrong receiver would still be settled by this
   * definition, and the amount and receiver rows beside it are what a reader
   * checks for that. The record time and update id cannot silently go missing:
   * `need()` above throws at build if either is absent, so a capture of
   * something that never settled fails the build rather than rendering a chip.
   */
  settled: (reconciliation.matches?.length ?? 0) > 0,

  /** Said next to the chip, so the reader knows what it was read from. */
  settledEvidence: `ledger record time ${recordTime}, and ${
    reconciliation.matches?.length ?? 0
  } payee-side match in the reconciliation capture`,

  /**
   * The metadata key the reference travels in. It is read out of the captured
   * transfer's own metadata rather than written here, so if the registry ever
   * changed the key the page would show the new one or fail.
   */
  reasonKey: (() => {
    const values = transfer.meta?.values as Record<string, string> | undefined;
    const key = Object.keys(values ?? {}).find((k) => k.endsWith('/reason'));
    return need(key, 'the reason metadata key in the captured transfer meta');
  })(),

  reasonValue: (() => {
    const values = transfer.meta?.values as Record<string, string> | undefined;
    const key = Object.keys(values ?? {}).find((k) => k.endsWith('/reason'));
    return need(key ? values?.[key] : undefined, 'the reason metadata value');
  })(),
};

/**
 * The five steps, each carrying only a moment that was actually captured.
 *
 * The signing step deliberately has no time. See the note at the top.
 */
export const steps: readonly Step[] = [
  {
    title: 'Request created',
    at: requestedAt,
    note: 'the payee encoded a canonical object',
  },
  {
    title: 'Transaction prepared',
    at: prepareCaptured,
    note: 'the validator returned a prepared transaction and its hash',
  },
  {
    title: 'Signed externally',
    at: null,
    note: 'the payer signed the hash with a key Payvol never saw, so nothing here recorded when',
  },
  {
    title: 'Effective on ledger',
    at: effectiveAt,
    note: 'the ledger time the transaction took effect',
  },
  {
    title: 'Recorded on ledger',
    at: recordTime,
    note: 'the transfer became final, visible to its two parties',
  },
  {
    title: 'Response captured',
    at: executeCaptured,
    note: 'the execute response was written to the fixture this page reads',
  },
];

/**
 * The example request, built from the SAME captured settlement rather than
 * typed, so Create opens on a request that provably existed.
 *
 * The amount is the fixture's `1.5000000000`. Create shows it as captured; a
 * person editing the field is editing their own request from then on.
 */
export const exampleRequest = {
  version: '0.1' as const,
  type: 'transfer' as const,
  /*
   * THE WHOLE PARTY ID, FINGERPRINT INCLUDED. This read
   * `settlement.receiver.split('::')[0]`, which threw the fingerprint away and
   * left `payvol-demo-recipient` -- a string that is not a Canton party id, that
   * `validate()` warns on as RECIPIENT_NOT_A_PARTY_ID, and that no wallet can
   * pay. The comment above says this request "provably existed"; truncated, it
   * provably did not. The example's own note calls the recipient "a party on the
   * Payvol project's own validator", which is only true at full length.
   *
   * Truncating protected nobody: the full id is published in README.md,
   * docs/SETTLEMENT-DEVNET.md and docs/WALLET-CONTRACT.md. What it did do was
   * hand a stranger who pressed "Use the 2026-08-01 example" an artifact their
   * wallet would refuse, which is the defect the maintainer hit from the other direction
   * on the recipient field.
   */
  recipient: settlement.receiver,
  instrument: settlement.instrument,
  amount: settlement.amount,
  reference: settlement.reference,
  /*
   * A DEADLINE, WHICH THE CAPTURE DOES NOT HAVE.
   *
   * The captured settlement carries no expiry, and it is not retrofitted: it
   * records what happened on 2026-08-01 and the requirement came afterwards
   * (ADR-0055). But the Request screen must not open on a request that cannot
   * be paid, so the default deadline is computed here rather than read from the
   * capture, and it is the one field on this screen that is ours rather than
   * the settlement's. Anyone editing it is editing their own request from then
   * on, which is already true of every other field.
   *
   * Thirty days, and the reason it is not thirty minutes: a request is handed
   * over out of band, on paper or in an email, so the deadline has to survive
   * the way it travels. Anyone who wants a tighter one changes the field.
   */
  expiry: defaultExpiry(),
};

/** Thirty days out, to the second, as an RFC 3339 instant with an offset. */
export function defaultExpiry(from: Date = new Date()): string {
  const at = new Date(from.getTime() + 30 * 24 * 60 * 60 * 1000);
  return `${at.toISOString().slice(0, 19)}Z`;
}

/**
 * The instrument's display name, READ FROM THE REGISTRY CAPTURE.
 *
 * ADR-0008: do not hard-code an instrument ticker or product name that has not
 * been verified on-chain. "Canton Coin" is the `name` the devnet Canton Coin
 * registry itself returns for instrument id `Amulet`, captured unauthenticated
 * on 2026-07-29 and cross-checked against a second scan host. The landing reads
 * it the same way.
 */
export const instrumentName = (() => {
  const list = registry.responses?.instruments?.instruments as
    | { id: string; name: string }[]
    | undefined;
  const match = list?.find((i) => i.id === instrumentId);
  return need(match?.name, `a registry name for instrument id ${instrumentId}`);
})();

/** The fixture files Proof links to, so the reader can check it themselves. */
export const sources = [
  {
    file: 'interactive-submission-prepare-devnet.json',
    what: 'prepared transaction and its hash',
  },
  { file: 'interactive-submission-execute-devnet.json', what: 'the submission and its update id' },
  { file: 'reconciliation-devnet.json', what: 'the recorded transfer, read back' },
  { file: 'RUNBOOK.md', what: 'how to reproduce it on your own validator' },
];
