/**
 * **DRAFT** posting lines for profile `0.2-draft` (ADR-0131).
 *
 * The last step of a payment is somebody's existing finance system, and that
 * system reads files with its own column names. Two pure functions cover the
 * distance: {@link draftPosting} joins the request, the settlement and the
 * reconciliation record into one line, and {@link writePostings} writes lines in
 * the columns the caller names.
 *
 * What it does not do is the point of the design. It posts nothing, sends
 * nothing, picks no account and decides no tax. A line carries the record's
 * `closureReadiness` as it stands, so a payment that needs a person still says
 * so in the file.
 *
 * @packageDocumentation
 */

import { PayvolError } from '../types';
import { payloadDigest } from './canonical';
import { isUnsignedDecimal } from './decimal';
import type {
  AmountStatus,
  ClosureReadiness,
  ReconciliationRecord,
  SettlementObservation,
  TimingStatus,
} from './reconcile';
import type { PayvolPayload } from './types';

/** One payment as one flat line. Every value is text, or `null` when nobody stated it. */
export interface PostingDraft {
  /** The invoice number the request carries. */
  reference: string | null;
  /** RFC 3339 full-date, as the request states it. */
  dueDate: string | null;
  /**
   * When the money was there, RFC 3339: the latest effective time among the
   * settlements counted. `null` when any of them has none, because a later one
   * could be the one that is missing.
   */
  settledAt: string | null;
  /** The UTC day of `settledAt`, the calendar a due date is judged in. */
  settledOn: string | null;
  /** The record's total, digit for digit. Never rounded and never regrouped. */
  amount: string;
  /** The instrument's id within its registry, and the registry's party. */
  instrument: string;
  instrumentAdmin: string;
  /** The party the money was asked for. */
  payee: string;
  /** Who paid, under whatever name or id the caller states. The record does not hold it. */
  paidBy: string | null;
  amountStatus: AmountStatus;
  timing: TimingStatus;
  closureReadiness: ClosureReadiness;
  /** The reconciliation record this line was drafted from. */
  recordId: string;
  requestDigest: string;
}
export type PostingField = keyof PostingDraft;

export interface PostingInput {
  payload: PayvolPayload;
  /** What `reconcile()` returned for this payload and these observations. */
  record: ReconciliationRecord;
  observations: readonly SettlementObservation[];
  /** The payer. A ledger names it and an observation does not carry it. */
  paidBy?: string;
}

const refuse = (why: string): never => {
  throw new PayvolError('MALFORMED', why);
};

/**
 * Join a request, its settlements and its record into one line.
 *
 * @throws PayvolError `MALFORMED` when the three are not about the same payment,
 * or when the record holds no total. A line with a guessed amount is worse than
 * no line.
 */
export function draftPosting({
  payload,
  record,
  observations,
  paidBy,
}: PostingInput): PostingDraft {
  const digest = payloadDigest(payload);
  if (record.requestDigest !== digest) refuse('the record is about another request');
  const ids = observations.map((o) => o.observationId).sort();
  if (JSON.stringify(ids) !== JSON.stringify([...record.observations].sort()))
    refuse('the record was made from other observations');
  const total = record.aggregate?.total;
  if (!record.aggregate || !isUnsignedDecimal(total)) return refuse('the record holds no total');

  const times = observations.filter((o) => o.lifecycle === 'settled').map((o) => o.effectiveAt);
  const settledAt =
    times.length > 0 && times.every((t) => t !== undefined && !Number.isNaN(Date.parse(t)))
      ? (times as string[]).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a))
      : null;

  return {
    reference: payload.reference ?? null,
    dueDate: payload.dueDate ?? null,
    settledAt,
    settledOn: settledAt === null ? null : new Date(settledAt).toISOString().slice(0, 10),
    amount: total,
    instrument: record.aggregate.instrument.id,
    instrumentAdmin: record.aggregate.instrument.admin,
    payee: payload.payee.party,
    paidBy: paidBy ?? null,
    amountStatus: record.status.amount,
    timing: record.status.timing,
    closureReadiness: record.closureReadiness,
    recordId: record.recordId,
    requestDigest: digest,
  };
}

/** One column of the reader's file: their name for it, and what goes in it. */
export type PostingColumn =
  | { name: string; from: PostingField }
  /** The same text on every line, for what only the reader knows, such as an account code. */
  | { name: string; value: string };

export interface PostingFormat {
  as: 'csv' | 'json';
  columns: readonly PostingColumn[];
  /** CSV only. `,` unless stated. */
  delimiter?: ',' | ';' | '\t';
  /** CSV only: how the amount writes its decimal point. `.` unless stated. */
  decimalMark?: '.' | ',';
}

/**
 * What a spreadsheet may run as a formula when a cell starts with it (OWASP,
 * "CSV Injection"), with the full-width forms some locales read. A reference comes from outside, so it is refused rather than
 * quietly altered: an altered invoice number no longer matches anything.
 */
const FORMULA = /^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/;

function cell(text: string, name: string, delimiter: string): string {
  if (FORMULA.test(text)) refuse(`"${name}" starts with a character a spreadsheet would run`);
  /* RFC 4180, section 2, rules 5 to 7. */
  return text.includes(delimiter) || /["\r\n]/.test(text)
    ? `"${text.replaceAll('"', '""')}"`
    : text;
}

/**
 * Write lines in the reader's own columns.
 *
 * CSV follows RFC 4180: a header line, CRLF after every line, and quotes where a
 * value needs them. JSON is an array of objects keyed by the same names, with
 * amounts as text so no digit is lost to a float. A value nobody stated is an
 * empty cell, or `null`.
 *
 * @throws PayvolError `MALFORMED` for no columns, an unnamed or repeated column,
 * or a cell a spreadsheet would run as a formula.
 */
export function writePostings(drafts: readonly PostingDraft[], format: PostingFormat): string {
  const { as, columns, delimiter = ',', decimalMark = '.' } = format;
  if (columns.length === 0) refuse('no columns');
  if (columns.some((c) => c.name.trim() === '')) refuse('a column has no name');
  if (new Set(columns.map((c) => c.name)).size !== columns.length)
    refuse('two columns share a name');

  const read = (draft: PostingDraft, c: PostingColumn): string | null =>
    'from' in c ? draft[c.from] : c.value;

  if (as === 'json')
    return `${JSON.stringify(
      drafts.map((d) => Object.fromEntries(columns.map((c) => [c.name, read(d, c)]))),
      null,
      2,
    )}\n`;

  const lines = [
    columns.map((c) => cell(c.name, c.name, delimiter)),
    ...drafts.map((d) =>
      columns.map((c) => {
        const text = read(d, c) ?? '';
        const shown = 'from' in c && c.from === 'amount' ? text.replace('.', decimalMark) : text;
        return cell(shown, c.name, delimiter);
      }),
    ),
  ];
  return lines.map((l) => `${l.join(delimiter)}\r\n`).join('');
}
