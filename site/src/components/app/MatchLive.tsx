/**
 * MATCH, READING THE LEDGER LIVE.
 *
 * WHAT IT KNOWS ABOUT AND WHAT IT DOES NOT. It takes a `LedgerTransport` and
 * nothing else: it cannot name a wallet, cannot reach one, and would work
 * unchanged against a validator. The transport is built at the edge in
 * `transports.ts`; the query lives in `read-source.ts`. See
 * `docs/WALLET-INDEPENDENCE.md` for why that separation is the point rather
 * than tidiness.
 *
 * THE THREE STATES ARE RENDERED AS THREE THINGS. A payment carrying a reference
 * nobody here recognises, and a payment carrying none at all, are what a real
 * party's view contains -- somebody paying against a request issued elsewhere, a
 * merge-split that was never a payment. Rendering either in the vocabulary of
 * failure would teach a reader to distrust a correct ledger, so only `matched`
 * is styled as a verdict and the other two are stated plainly.
 *
 * THE HEADLINE IS CHECKABLE. "Watching from offset N via your wallet (X)" is two
 * facts a person can hold against their own wallet. "Watching" alone is not, and
 * a screen that says only that is asking to be believed.
 */
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  EMPTY,
  addById,
  cannotReadLedger,
  pollOnce,
  summarise,
  watchingLine,
  type LiveMatchState,
} from '../../lib/app/match-live';
import { detailsIn, type LedgerTransport, type ObservedLeg } from '../../lib/app/read-source';
import { knownInstrument, shortParty } from '../../lib/app/instruments';

/**
 * One leg as a reader can check it: the instrument by symbol when the app knows
 * it (the full id stays in `title`), and whose holding it is when the update's
 * holding view said so. "You" only when the owner IS the connected party,
 * which the row can compare exactly; anyone else by their shortened id.
 */
function LegLine({ leg, party }: { leg: ObservedLeg; party: string }): JSX.Element {
  const known = leg.instrument === '' ? null : knownInstrument(leg.instrument);
  return (
    <>
      <b>{leg.amount}</b>{' '}
      {leg.instrument === '' ? (
        <span className="pva-pdet-none">instrument not stated in this part of the record</span>
      ) : (
        <span title={leg.instrument}>{known?.symbol ?? leg.instrument}</span>
      )}
      {leg.from === 'holding' && leg.owner !== undefined && (
        <span className="pva-pdet-owner" title={leg.owner}>
          {' '}
          · new holding of {leg.owner === party ? 'you' : shortParty(leg.owner)}
        </span>
      )}
    </>
  );
}

interface Props {
  transport: LedgerTransport | null;
  party: string | null;
  /** References this reader is expecting. Empty is legitimate: everything is then unknown. */
  references: readonly string[];
}

const STATE_COPY: Record<string, { label: string; note: string }> = {
  matched: { label: 'matched', note: 'carries a reference you are expecting' },
  'unknown-reference': {
    label: 'reference not known here',
    note: 'a real payment carrying a reference this browser has not seen — not an error',
  },
  'no-reference': {
    label: 'no reference',
    note: 'arrived carrying none, which is normal on a ledger — not an error',
  },
};

/**
 * THE SUMMARY CARDS, FILLED BY THE READ THAT PRODUCED THEM (ADR-0100).
 *
 * They were hidden the moment a wallet connected, on the reasoning that two sets
 * of numbers in one view is how a fixture was once mistaken for the visitor's
 * own. The reasoning was right and the remedy was not: hiding them left the
 * screen with no summary and pushed the only totals into a run-on line inside
 * the panel.
 *
 * There is still exactly one set of numbers, because these ARE the panel's
 * counts, portalled -- not a second computation that could disagree.
 *
 * AN EM DASH RATHER THAN A ZERO BEFORE THE FIRST READ. A zero is a claim about
 * the reader's ledger, and until `offset` is set nothing has been read; the
 * distinction is the same one the derived settled mark exists for.
 */
function SummaryCount({
  target,
  value,
  read,
  unit,
}: {
  target: string;
  value: number;
  read: boolean;
  unit: string;
}): JSX.Element | null {
  const node = typeof document === 'undefined' ? null : document.getElementById(target);
  if (node === null) return null;
  return createPortal(
    <>
      <span className={`pva-sum-n pva-sum-live${read ? '' : ' pva-sum-none'}`}>
        {read ? value : '—'}
      </span>
      <span className="pva-sum-u">{unit}</span>
    </>,
    node,
  );
}

/**
 * One payment, and what it actually carried when you open it.
 *
 * WHY A ROW OPENS AT ALL. The table answered "did this match" and nothing else.
 * A reader looking at their own ledger wants the next question too -- how much
 * moved, in what, between whom, and when -- and the answer is already in the
 * response we hold. Not fetching anything: `detailsIn` reads the update we
 * already have.
 *
 * WHAT IT REFUSES TO DO. It does not net the two legs into one number. A Token
 * Standard transfer writes a holdings change on each side, so the same value
 * appears twice, and summing them produces a figure nobody sent. It does not
 * invent a time when the response carried none. And it does not say "you
 * received" -- the tree names parties, and which of them is the reader is not
 * something this row can know.
 */
function PaymentRow({
  payment,
  party,
  open,
  onToggle,
}: {
  payment: {
    updateId: string;
    references: readonly string[];
    state: string;
    raw: unknown;
    holdingViews?: boolean;
  };
  party: string;
  open: boolean;
  onToggle: (id: string | null) => void;
}): JSX.Element {
  const d = detailsIn(payment.raw);
  const id = payment.updateId;
  const unnamed = d.legs.some((l) => l.instrument === '');
  const [copied, setCopied] = useState('');
  /* The response itself, for a record or a bug report. It is the reader's own
     ledger read; nothing is sent anywhere by copying it. */
  const copy = (): void => {
    navigator.clipboard
      .writeText(JSON.stringify(payment.raw, null, 2))
      .then(() => setCopied('Copied'))
      .catch(() => setCopied('Your browser refused the clipboard'));
  };

  return (
    <>
      <tr className="pva-live-row" data-open={open ? 'true' : undefined}>
        <td data-label="reference">
          <button
            type="button"
            className="pva-live-open"
            aria-expanded={open}
            aria-controls={`d-${id}`}
            onClick={() => onToggle(open ? null : id)}
          >
            <span className="pva-live-caret" aria-hidden="true">
              {open ? '\u25be' : '\u25b8'}
            </span>
            {payment.references.length === 0 ? '\u2014' : payment.references.join(', ')}
          </button>
        </td>
        {/* `data-label` carries the column name for the stacked layout below
            640, where the header row is hidden. */}
        <td className="pva-live-id" data-label="update id">
          {id}
        </td>
        <td data-label="state">
          <span className={`pva-live-state pva-live-${payment.state}`}>
            {STATE_COPY[payment.state]?.label}
          </span>
          <span className="pva-live-why">{STATE_COPY[payment.state]?.note}</span>
        </td>
      </tr>

      {open && (
        <tr className="pva-live-detail" id={`d-${id}`}>
          <td colSpan={3}>
            <dl className="pva-pdet">
              <dt>What moved</dt>
              <dd>
                {d.legs.length === 0 ? (
                  <span className="pva-pdet-none">
                    the response carried no amount we could read
                  </span>
                ) : (
                  <ul className="pva-pdet-legs">
                    {d.legs.map((l, i) => (
                      <li key={`${l.amount}-${l.instrument}-${String(i)}`}>
                        <LegLine leg={l} party={party} />
                      </li>
                    ))}
                  </ul>
                )}
                {d.legs.length > 1 && (
                  <p className="pva-pdet-note">
                    Both sides of the transfer, as the ledger wrote them. The same value appears
                    once per leg; it has not been added up.
                  </p>
                )}
                {/* Why a line can lack an instrument, said where the line is. */}
                {unnamed && (
                  <p className="pva-pdet-note">
                    A line without an instrument is an amount in a contract's own fields, which name
                    no Token Standard instrument.{' '}
                    {payment.holdingViews === false
                      ? 'This source declined the holding view that would name it and its owner.'
                      : 'No holding view in this response covers it.'}
                  </p>
                )}
              </dd>

              {/* "Parties named", NOT "between". The walk finds every party id in
                  the tree, and on a Token Standard transfer that includes the
                  instrument's admin — the DSO — which is not a counterparty.
                  Calling this "between" would tell a reader the DSO was one of
                  the two sides. It names what the response names. */}
              <dt>Parties named</dt>
              <dd>
                {d.parties.length === 0 ? (
                  <span className="pva-pdet-none">no party id in the response</span>
                ) : (
                  <ul className="pva-pdet-parties">
                    {d.parties.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                )}
              </dd>

              <dt>Recorded</dt>
              <dd>
                {d.recordedAt ?? (
                  <span className="pva-pdet-none">the response carried no time</span>
                )}
              </dd>

              <dt>Reference carried</dt>
              <dd>
                {d.references.length === 0 ? (
                  <span className="pva-pdet-none">none — which is normal on a ledger</span>
                ) : (
                  d.references.join(', ')
                )}
              </dd>

              <dt>Update id</dt>
              <dd className="pva-pdet-mono">{id}</dd>

              <dt>Ledger response</dt>
              <dd>
                <button type="button" className="pva-b pva-b-sec pva-b-sm" onClick={copy}>
                  Copy the ledger response
                </button>{' '}
                <span className="pva-pdet-none" aria-live="polite">
                  {copied}
                </span>
              </dd>
            </dl>
          </td>
        </tr>
      )}
    </>
  );
}

export default function MatchLive({ transport, party, references }: Props): JSX.Element {
  const [state, setState] = useState<LiveMatchState>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState('');
  /* One row open at a time. Two open detail panels in a list of near-identical
     rows is how a reader loses track of which payment they are reading. */
  const [open, setOpen] = useState<string | null>(null);

  const poll = useCallback(async () => {
    if (transport === null || party === null) return;
    setBusy(true);
    setState(await pollOnce(state, transport, party, references));
    setBusy(false);
  }, [transport, party, references, state]);

  /*
   * ONE POLL WHEN A SOURCE APPEARS, AND NOT A TIMER.
   *
   * A loop running unasked would make repeated network calls a reader never
   * requested, which is exactly the claim `flags.ts` makes about this app. So
   * the first read happens when a transport arrives and every later one is the
   * button.
   *
   * `poll` is deliberately not a dependency: it closes over `state`, so
   * including it would re-run this on every fold and turn the single read into
   * the timer this comment exists to avoid. The guard on `offset === null` is
   * what keeps it to once.
   */
  const shouldPoll = transport !== null && party !== null && state.offset === null;
  useEffect(() => {
    if (shouldPoll) void poll();
  }, [shouldPoll, poll]);

  if (transport === null || party === null) {
    /* The same sentence the page's own fallback carries. Two copies of one
       message is two chances to update only one, and this is the copy a visitor
       with JavaScript actually reads -- the Astro one only shows with no JS. */
    return (
      <p className="pva-live-note">
        Connect a wallet and Payvol reads your own party's view through it. Nothing is watched in
        the background: one read when the wallet arrives, and one more each time you ask.
      </p>
    );
  }

  const counts = summarise(state);
  /*
   * ONE OUTCOME AT A TIME, AND "NOTHING FOUND" IS REACHABLE ONLY FROM A
   * COMPLETED READ.
   *
   * The live run rendered three at once: "the last read did not complete",
   * "reading…", and "nothing found in the range read — that is an answer, not a
   * failure". The third is a FALSE VERDICT over a failed read, and it is the
   * pre-written-prose shape for the third time: a sentence written for one
   * condition printing under another (ADR-0079).
   *
   * So the outcome is computed, and a failure yields only the failure and the
   * wallet's own words. `match-live-render.test.ts` asserts the exclusivity on
   * the rendered output rather than trusting this comment.
   */
  const outcome: 'cannot-read' | 'failed' | 'reading' | 'empty' | 'results' = cannotReadLedger(
    state,
  )
    ? 'cannot-read'
    : state.lastError !== null
      ? 'failed'
      : busy && state.payments.length === 0
        ? 'reading'
        : state.payments.length === 0 && state.offset !== null
          ? 'empty'
          : state.payments.length > 0
            ? 'results'
            : 'reading';

  /* Read means a read completed, not that a wallet is attached: a wallet that
     cannot proxy ledger reads never sets an offset, and its cards must not
     report zeros as if it had looked and found nothing. */
  const read = state.offset !== null && !cannotReadLedger(state);

  return (
    <div className="pva-live" data-outcome={outcome}>
      <SummaryCount
        target="pva-sum-matched"
        value={counts.matched ?? 0}
        read={read}
        unit="payments carrying a reference you issued"
      />
      <SummaryCount
        target="pva-sum-look"
        value={(counts.unknownReference ?? 0) + (counts.noReference ?? 0)}
        read={read}
        unit="arrived without a reference you can match"
      />

      <p className="pva-live-head">{watchingLine(state)}</p>

      {outcome === 'cannot-read' ? (
        /*
         * A PERMANENT LIMIT, SAID ONCE, WITH THE TWO WAYS FORWARD.
         *
         * This wallet proxies no ledger route. That is a property of the wallet,
         * not a transient failure, so the raw refusal, the spinner and the retry
         * button all go: each of the three implied something was in progress.
         */
        <p className="pva-live-err">
          {state.sourceLabel ?? 'This wallet'} cannot read the ledger, so Payvol cannot see payments
          to your party through it. Either connect a wallet that proxies ledger reads, or paste an
          update id from this wallet's own transaction history below.
        </p>
      ) : outcome === 'failed' ? (
        <p className="pva-live-err">
          The last read did not complete, and the offset was not advanced. The wallet said:{' '}
          {state.lastError}
        </p>
      ) : (
        /* The two totals are in the cards above now. What is left here is the
           breakdown the cards deliberately merge, because "needs a look" is one
           thing to a reader and two things to the matcher. */
        <p className="pva-live-counts">
          {counts.unknownReference} carrying a reference this browser has not seen ·{' '}
          {counts.noReference} carrying none at all
        </p>
      )}

      <div className="pva-live-actions">
        {/* No retry on a wallet that cannot read: pressing it can only fail. */}
        {outcome !== 'cannot-read' && (
          <button type="button" onClick={() => void poll()} disabled={busy}>
            {busy ? 'reading…' : 'read again'}
          </button>
        )}
        <input
          type="text"
          value={pasted}
          placeholder="or paste an update id from your wallet's history"
          onChange={(e) => setPasted((e.target as HTMLInputElement).value)}
        />
        <button
          type="button"
          disabled={busy || pasted.trim().length === 0}
          onClick={() => {
            void (async () => {
              setBusy(true);
              setState(await addById(state, transport, pasted.trim(), party, references));
              setPasted('');
              setBusy(false);
            })();
          }}
        >
          add it
        </button>
      </div>

      {outcome === 'reading' && <p className="pva-live-note">Reading your party's view…</p>}

      {outcome === 'empty' && (
        <p className="pva-live-note">
          No payments to this party in the window read. That is an answer, not a failure.
        </p>
      )}

      {outcome === 'results' && (
        <table className="pva-live-table">
          <thead>
            <tr>
              <th>reference</th>
              <th>update id</th>
              <th>state</th>
            </tr>
          </thead>
          <tbody>
            {state.payments.map((p) => (
              <PaymentRow
                key={p.updateId}
                payment={p}
                party={party}
                open={open === p.updateId}
                onToggle={setOpen}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
