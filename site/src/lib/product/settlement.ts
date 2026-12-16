/**
 * The one settlement Payvol can prove, read from the committed captures.
 *
 * The landing's strongest moment is not a diagram. It is that a request was
 * asked for and paid on a real network, and that every number describing it can
 * be checked against a file in this repository.
 *
 * Every field goes through `need()`, so a capture that stops carrying one of
 * them fails the build with the name of the missing key rather than rendering a
 * blank. Nothing here is typed: the elapsed seconds are computed, the reason
 * metadata key is discovered by scanning the captured transfer's own metadata,
 * and the instrument's display name is read from what the registry itself
 * returned for that instrument id (ADR-0008).
 *
 * `lib/app/fixtures.ts` does the same job for the Proof screen. This is not a
 * copy of it: that module shapes the data for a six step timeline the app
 * renders, this one shapes the four values a landing hero shows. Sharing one
 * module would mean one of the two pages carrying fields it does not use, and
 * the fields are the part that must not rot.
 */
import { needsFrom } from '../need';
import prepare from '../../../../packages/payvol-conformance/fixtures/interactive-submission-prepare-devnet.json';
import execute from '../../../../packages/payvol-conformance/fixtures/interactive-submission-execute-devnet.json';
import reconciliation from '../../../../packages/payvol-conformance/fixtures/reconciliation-devnet.json';
import registry from '../../../../packages/payvol-conformance/fixtures/registry-devnet-scan-cc.json';

const need = needsFrom('the landing');

const transfer = need(
  reconciliation.matches?.[0]?.createArgument?.transfer,
  'the captured transfer',
);

const instrumentId = need(transfer.instrumentId?.id, 'the transfer instrument id');
const instrumentAdmin = need(transfer.instrumentId?.admin, 'the transfer instrument admin');
const requestedAt = need(transfer.requestedAt, 'the transfer requestedAt');
const recordTime = need(execute.response?.transaction?.recordTime, 'the execution recordTime');
const updateId = need(execute.response?.transaction?.updateId, 'the execution updateId');

/** The instrument's name as the registry itself returns it, never typed. */
const instrumentName = (() => {
  const list = registry.responses?.instruments?.instruments as
    | { id: string; name: string }[]
    | undefined;
  return need(
    list?.find((i) => i.id === instrumentId)?.name,
    `a registry name for instrument id ${instrumentId}`,
  );
})();

/** The metadata key the reference travelled in, read off the capture. */
const reasonKey = (() => {
  const values = transfer.meta?.values as Record<string, string> | undefined;
  return need(
    Object.keys(values ?? {}).find((k) => k.endsWith('/reason')),
    'the reason metadata key in the captured transfer',
  );
})();

/** The four values the landing shows, and the citations for each. */
export const settlement = {
  network: need(prepare.provenance?.network, 'the prepare provenance network'),
  amount: need(transfer.amount, 'the transfer amount'),
  instrumentName,
  instrumentId,
  instrumentAdmin,
  /** `admin/id`, the form v0.1 puts on the wire. */
  instrumentWire: `${instrumentAdmin}/${instrumentId}`,
  reference: need(reconciliation.reference, 'the reconciliation reference'),
  updateId,
  shortUpdateId: `${updateId.slice(0, 18)}…${updateId.slice(-4)}`,
  reasonKey,
  requestedAt,
  recordTime,
  /** Seconds from the request to the ledger record. Computed, not typed. */
  elapsedSeconds: ((Date.parse(recordTime) - Date.parse(requestedAt)) / 1000).toFixed(1),
};

/**
 * The amount as the ledger recorded it, trimmed for display.
 *
 * The capture carries `1.5000000000`, which is the registry's ten decimal
 * places. Showing all ten reads as noise; rounding would change the number. So
 * trailing zeros are dropped and nothing else is, and the untouched value stays
 * on `settlement.amount` for anywhere that needs it exactly.
 */
export const amountShown = settlement.amount.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
