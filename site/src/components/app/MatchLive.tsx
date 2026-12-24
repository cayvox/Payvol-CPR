/**
 * MATCH, READING THE LEDGER LIVE.
 *
 * It takes a `LedgerTransport` and nothing else: it cannot name a wallet and
 * would work unchanged against a validator (`docs/WALLET-INDEPENDENCE.md`). The
 * query lives in `read-source.ts`; which row says what is `book.ts`.
 *
 * NO FIGURE BEFORE A READ. A zero is a claim about somebody's ledger, so the
 * totals appear when a read has finished and not before, and a failed read is
 * never "nothing came in".
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  EMPTY,
  addById,
  cannotReadLedger,
  pollOnce,
  watchingLine,
  type LiveMatchState,
} from '../../lib/app/match-live';
import { ROW_WORDS, bookRows, totals, type BookRow, type RowState } from '../../lib/app/book';
import { dayInWords } from '../../lib/app/form';
import { knownInstrument, shortParty } from '../../lib/app/instruments';
import { forgetRequests, issuedRequests, knownReferences } from '../../lib/app/issued';
import type { Issued } from '../../lib/app/issued';
import { payLink } from '../../lib/app/link';
import {
  detailsIn,
  type LedgerTransport,
  type MatchedPayment,
  type ObservedLeg,
} from '../../lib/app/read-source';

interface Props {
  transport: LedgerTransport | null;
  party: string | null;
  onConnect: () => void;
}

const TONE: Partial<Record<RowState, string>> = {
  paid: 'ok',
  offered: 'warn',
  returned: 'warn',
  'amount-differs': 'warn',
  'paid-twice': 'warn',
  late: 'warn',
};

const symbolOf = (instrument: string): string =>
  instrument === '' ? '' : (knownInstrument(instrument)?.symbol ?? 'another asset');

function CopyButton({ text, children }: { text: () => string; children: string }): JSX.Element {
  const [said, setSaid] = useState('');
  return (
    <button
      type="button"
      className="pva-link"
      onClick={() => {
        navigator.clipboard
          .writeText(text())
          .then(() => setSaid('Copied'))
          .catch(() => setSaid('Your browser did not allow it'));
        setTimeout(() => setSaid(''), 1600);
      }}
    >
      <span aria-live="polite">{said === '' ? children : said}</span>
    </button>
  );
}

/**
 * One leg as a reader can check it: the asset by symbol when the app knows it,
 * and whose holding it is when the record's holding view said so.
 */
function LegLine({ leg, party }: { leg: ObservedLeg; party: string }): JSX.Element {
  const known = leg.instrument === '' ? null : knownInstrument(leg.instrument);
  return (
    <>
      <b>{leg.amount}</b>{' '}
      {leg.instrument === '' ? (
        'asset not stated in this part of the record'
      ) : (
        <span title={leg.instrument}>{known?.symbol ?? leg.instrument}</span>
      )}
      {leg.from === 'holding' && leg.owner !== undefined && (
        <span title={leg.owner}>
          , now held by {leg.owner === party ? 'you' : shortParty(leg.owner)}
        </span>
      )}
    </>
  );
}

/**
 * What one ledger update carried. Nothing is fetched: it is in the response we
 * hold. The two sides of a transfer are listed and never added up, and a party
 * named in it is not called a payer, because the asset's registry is named too.
 */
function Update({ payment, party }: { payment: MatchedPayment; party: string }): JSX.Element {
  const d = detailsIn(payment.raw);
  return (
    <dl className="pva-facts">
      <div>
        <dt>Recorded</dt>
        <dd>{d.recordedAt ?? 'the response carried no time'}</dd>
      </div>
      <div>
        <dt>What moved</dt>
        <dd>
          {d.legs.length === 0
            ? 'no amount this page could read'
            : d.legs.map((leg, i) => (
                <p key={`${leg.amount}-${String(i)}`}>
                  <LegLine leg={leg} party={party} />
                </p>
              ))}
          {d.legs.length > 1 && (
            <small>Each side of the payment as the ledger wrote it. It is not added up.</small>
          )}
        </dd>
      </div>
      <div>
        <dt>Parties named</dt>
        <dd className="ld-mono">
          {d.parties.length === 0 ? 'none' : d.parties.map((q) => <p key={q}>{q}</p>)}
        </dd>
      </div>
      <div>
        <dt>Update id</dt>
        <dd className="ld-mono">{payment.updateId}</dd>
      </div>
      <div>
        <dt>The whole record</dt>
        <dd>
          <CopyButton text={() => JSON.stringify(payment.raw, null, 2)}>
            Copy the ledger response
          </CopyButton>
        </dd>
      </div>
    </dl>
  );
}

function Row({
  row,
  party,
  said,
  open,
  onToggle,
}: {
  row: BookRow;
  party: string;
  /** Shown in place of the state while nothing has been read. */
  said?: string;
  open: boolean;
  onToggle: () => void;
}): JSX.Element {
  const words = ROW_WORDS[row.state];
  const amounts = row.amounts.length > 2 ? `${row.amounts.length} amounts` : row.amounts.join(', ');
  const asked = row.request?.amount ?? '';
  return (
    <li data-open={open ? '' : undefined}>
      <button type="button" aria-expanded={open} onClick={onToggle}>
        <span className="pva-book-n" data-none={row.reference === '' ? '' : undefined}>
          {row.reference === '' ? 'No number' : row.reference}
        </span>
        <span className="pva-book-a">
          <b>{amounts === '' ? 'any amount' : amounts}</b> {symbolOf(row.instrument)}
        </span>
        <span className="pva-book-w">{row.when === null ? '' : dayInWords(row.when)}</span>
        <span className="pva-st" data-tone={said === undefined ? TONE[row.state] : undefined}>
          {said ?? words.label}
        </span>
      </button>
      {open && (
        <div className="pva-book-d">
          <p>
            {said === undefined
              ? words.note
              : 'Connect the wallet this is paid to, and this page looks for it.'}
            {row.state === 'amount-differs' && asked !== '' && ` You asked for ${asked}.`}
          </p>
          {row.request !== undefined && (
            <dl className="pva-facts">
              <div>
                <dt>Handed over</dt>
                <dd>{dayInWords(row.request.at)}</dd>
              </div>
              <div>
                <dt>Pay by</dt>
                <dd>{dayInWords(row.request.expiry)}</dd>
              </div>
              <div>
                <dt>Paid to</dt>
                <dd className="ld-mono">{row.request.recipient}</dd>
              </div>
              <div>
                <dt>Its link</dt>
                <dd>
                  <CopyButton text={() => payLink(row.request!.uri, location.origin)}>
                    Copy it again
                  </CopyButton>
                </dd>
              </div>
            </dl>
          )}
          {row.payments.map((p) => (
            <Update key={p.updateId} payment={p} party={party} />
          ))}
        </div>
      )}
    </li>
  );
}

function Book({
  rows,
  party,
  said,
}: {
  rows: readonly BookRow[];
  party: string;
  said?: string;
}): JSX.Element {
  /* One row open at a time, so a reader keeps their place. */
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="pva-book">
      {rows.map((row) => (
        <Row
          key={row.key}
          row={row}
          party={party}
          {...(said === undefined ? {} : { said })}
          open={open === row.key}
          onToggle={() => setOpen(open === row.key ? null : row.key)}
        />
      ))}
    </ul>
  );
}

/** What the page is for, drawn, and marked as an example wherever it is read. */
function Example(): JSX.Element {
  return (
    <figure className="pva-example">
      <figcaption>An example</figcaption>
      <ul className="pva-book">
        {(
          [
            ['INV-0047', '96.40', '3 September 2026', 'Waiting', undefined],
            ['INV-0045', '1250.00', '1 September 2026', 'Paid', 'ok'],
            ['No number', '40.00', '30 August 2026', 'No number', undefined],
          ] as const
        ).map(([number, amount, when, state, tone]) => (
          <li key={number}>
            <div>
              <span className="pva-book-n" data-none={number === 'No number' ? '' : undefined}>
                {number}
              </span>
              <span className="pva-book-a">
                <b>{amount}</b> CC
              </span>
              <span className="pva-book-w">{when}</span>
              <span className="pva-st" data-tone={tone}>
                {state}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** The requests this browser keeps, and the way to be rid of them. */
function Kept({ count, onForget }: { count: number; onForget: () => void }): JSX.Element | null {
  const [sure, setSure] = useState(false);
  if (count === 0) return null;
  return (
    <p className="pva-keeps">
      This browser keeps the {count === 1 ? 'request' : `${count} requests`} you handed over from
      it. Nobody else has this list.{' '}
      <button
        type="button"
        className="pva-link"
        onBlur={() => setSure(false)}
        onClick={() => (sure ? onForget() : setSure(true))}
      >
        {sure ? 'Press again to clear it' : 'Clear it'}
      </button>
    </p>
  );
}

export default function MatchLive({ transport, party, onConnect }: Props): JSX.Element {
  const [state, setState] = useState<LiveMatchState>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [pasted, setPasted] = useState('');
  const [issued, setIssued] = useState<readonly Issued[]>([]);
  useEffect(() => setIssued(issuedRequests()), []);

  /* Another wallet is another ledger view: nothing read for the last one stays. */
  useEffect(() => setState(EMPTY), [party]);

  const poll = useCallback(async () => {
    if (transport === null || party === null) return;
    setBusy(true);
    setState(await pollOnce(state, transport, party, knownReferences()));
    setBusy(false);
  }, [transport, party, state]);

  /*
   * ONE READ WHEN A SOURCE APPEARS, AND NOT A TIMER. A loop running unasked would
   * make calls nobody requested. Every later read is the button.
   */
  const shouldPoll =
    transport !== null && party !== null && state.offset === null && state.lastError === null;
  useEffect(() => {
    if (shouldPoll && !busy) void poll();
  }, [shouldPoll]);

  const forget = (): void => {
    forgetRequests();
    setIssued([]);
  };
  const rows = useMemo(
    () => bookRows(issued, state.payments, party ?? '', new Date()),
    [issued, state.payments, party],
  );

  if (transport === null || party === null) {
    return (
      <div className="pva-live">
        <div className="pva-ask">
          <p>
            Connect the wallet you are paid into. This page then reads your payments through it,
            once, and again whenever you ask.
          </p>
          <button type="button" className="pva-b is-ink" onClick={onConnect}>
            Connect a wallet
          </button>
        </div>
        {rows.length > 0 ? <Book rows={rows} party="" said="Connect to see" /> : <Example />}
        <Kept count={issued.length} onForget={forget} />
      </div>
    );
  }

  /*
   * ONE OUTCOME AT A TIME. "Nothing came in" is reachable only from a read that
   * finished: it once stood under a failed one (ADR-0079).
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
  const read = state.offset !== null && !cannotReadLedger(state);
  const count = totals(rows);
  const top = document.getElementById('pva-totals');
  const says = read || state.payments.length > 0;

  return (
    <div className="pva-live" data-outcome={outcome}>
      {read && rows.length > 0 && top !== null
        ? createPortal(
            <dl aria-label="In what was read">
              <div>
                <dt>Paid</dt>
                <dd>{count.paid}</dd>
              </div>
              <div>
                <dt>Waiting</dt>
                <dd>{count.waiting}</dd>
              </div>
              <div>
                <dt>To look at</dt>
                <dd>{count.look}</dd>
              </div>
            </dl>,
            top,
          )
        : null}

      <div className="pva-ask" role="status">
        {outcome === 'cannot-read' && (
          <p>
            {(state.sourceLabel ?? 'this wallet').replace(/^./, (c) => c.toUpperCase())} cannot read
            the ledger, so this page cannot see your payments through it. Connect a wallet that
            proxies ledger reads, or add a payment below by its update id, from this wallet’s own
            transaction history.
          </p>
        )}
        {outcome === 'failed' && (
          <p>
            The last read did not finish, so this may not be all of it. The wallet said:{' '}
            {state.lastError}
          </p>
        )}
        {outcome === 'reading' && <p>Reading your payments…</p>}
        {outcome === 'empty' && (
          <p>
            The read finished, and no payment is in it.
            {issued.length === 0 && (
              <>
                {' '}
                <a className="pva-link" href="/app/request">
                  Make a request
                </a>
              </>
            )}
          </p>
        )}
        {outcome === 'results' && <p>Read from your own view of the ledger.</p>}
        {/* No retry on a wallet that cannot read: pressing it can only fail. */}
        {outcome !== 'cannot-read' && (
          <button
            type="button"
            className="pva-b is-ink"
            onClick={() => void poll()}
            disabled={busy}
          >
            {busy ? 'Reading' : 'Read again'}
          </button>
        )}
      </div>

      {rows.length > 0 && (
        <Book
          rows={rows}
          party={party}
          {...(says ? {} : { said: outcome === 'reading' ? 'Reading' : 'Not read' })}
        />
      )}

      <Kept count={issued.length} onForget={forget} />
      <details className="pva-more">
        <summary>Add a payment by its update id</summary>
        <form
          className="pva-add"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || pasted.trim() === '') return;
            void (async () => {
              setBusy(true);
              setState(await addById(state, transport, pasted.trim(), party, knownReferences()));
              setPasted('');
              setBusy(false);
            })();
          }}
        >
          <label htmlFor="m-id">The id from your wallet’s history</label>
          <input
            id="m-id"
            className="ld-mono"
            value={pasted}
            spellCheck={false}
            autoComplete="off"
            placeholder="1220…"
            onChange={(event) => setPasted(event.target.value)}
          />
          <button type="submit" className="pva-b is-ink" disabled={busy || pasted.trim() === ''}>
            Add it
          </button>
        </form>
      </details>
      <details className="pva-more">
        <summary>How this was read</summary>
        <p>{watchingLine(state)}</p>
        <p>
          Only your own party’s view is read, through your wallet, and nothing runs in the
          background. A payment you are not part of cannot appear here.
        </p>
      </details>
    </div>
  );
}
