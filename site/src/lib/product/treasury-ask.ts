/**
 * The one internal request of the Treasury page: what it says, what a change to
 * it does to its identifier, and whether it can still be paid on a given day.
 *
 * The desks, the sum and the days are invented. The request is not: the
 * packages check it, write it and refuse it, and one they do not take as
 * written stops the build.
 */
import { runRequest } from './request-run';
import type { RequestInput } from './request-shape';

export const DESK = 'acme-treasury';
export const NUMBER = 917;
export const numberOf = (n: number): string => `TREASURY-${String(n).padStart(4, '0')}`;

/** The day it was asked, its last moment, and when the payment landed. */
export const ASKED = '2026-09-17T12:00:00Z';
export const UNTIL = '2026-09-25T17:00:00Z';
export const LANDED = '2026-09-22T09:12:00Z';

export const askInput = (input: RequestInput): RequestInput => ({
  payee: input.payee.replace(/^[^:]+/, DESK),
  instrumentAdmin: input.instrumentAdmin,
  instrumentId: input.instrumentId,
  amount: '250000.00',
  reference: numberOf(NUMBER),
  expiry: UNTIL,
  reason: 'Quarter end funding',
  label: 'Acme Ltd, Treasury',
});

/** The request's line and identifier, judged on the day it was asked. */
export function written(ask: RequestInput): { uri: string; digest: string } {
  const out = runRequest(ask, new Date(ASKED));
  if (!out.ok) throw new Error(`treasury: ${ask.reference} is refused with ${out.code}.`);
  return { uri: out.artifact.uri, digest: out.artifact.digest };
}

/** The smallest changes somebody could make on the way. */
export const EDITS = {
  digit: { amount: '250009.00' },
  dot: { reason: 'Quarter end funding.' },
  day: { expiry: '2026-09-26T17:00:00Z' },
} as const satisfies Record<string, Partial<RequestInput>>;
export type Edit = keyof typeof EDITS;
export const edited = (ask: RequestInput, edit: Edit | null): RequestInput =>
  edit ? { ...ask, ...EDITS[edit] } : ask;

const DAY = 86_400_000;
/** Noon, `n` days after it was asked. */
export const dayAfter = (n: number): Date => new Date(Date.parse(ASKED) + n * DAY);
/** What the library says about the request on that day: null, or its code. */
export function refusedOn(ask: RequestInput, n: number): string | null {
  const out = runRequest(ask, dayAfter(n));
  return out.ok ? null : out.code;
}
