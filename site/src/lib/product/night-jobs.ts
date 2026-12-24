/**
 * One night of the Agent payments page: what two programs send each other, what
 * the library answers to a broken request, and a limit that is not the
 * library's.
 *
 * The agents, their jobs and the amounts are invented. What becomes of them is
 * not: every request here goes through `validate()`, `toCanonical()` and
 * `encode()`, and an answer the page does not expect stops the build.
 */
import { sha256, toCanonical, validate } from '@payvol/core';
import { SAMPLE_CLOCK, toEncoderInput, type RequestInput } from './request-shape';
import { runRequest } from './request-run';

export const ASKS = 'render-agent';
export const PAYS = 'studio-agent';

/** The request the night is about: one job, 2.40. */
export const jobInput = (input: RequestInput): RequestInput => ({
  payee: input.payee.replace(/^[^:]+/, ASKS),
  instrumentAdmin: input.instrumentAdmin,
  instrumentId: input.instrumentId,
  amount: '2.40',
  reference: 'JOB-7781',
});

/* ------------------------------------------------------------ any order */

export const FIELDS = [
  'version',
  'type',
  'recipient',
  'instrument',
  'amount',
  'reference',
] as const;
export type Field = (typeof FIELDS)[number];
/** How many orders the fields can be written in. */
export const ORDERS = FIELDS.reduce((n, _, i) => n * (i + 1), 1);

/** The request as a program would write it, its fields in this order. */
export function writtenIn(order: readonly Field[], job: RequestInput): Record<string, string> {
  const all = toEncoderInput(job) as unknown as Record<Field, string>;
  return Object.fromEntries(order.map((f) => [f, all[f]]));
}
/** The 64 characters that identify it, taken from the object in that order. */
export function identified(order: readonly Field[], job: RequestInput): string {
  const checked = validate(writtenIn(order, job), { now: SAMPLE_CLOCK });
  if (!checked.valid) throw new Error(`night: the job is refused with ${checked.code}.`);
  return sha256(toCanonical(checked.payvol));
}

/* ------------------------------------------------------------ refused */

export const FAULTS = {
  none: {},
  comma: { amount: '2,40' },
  nobody: { recipient: '' },
  old: { expiry: '2026-08-21T03:12:00Z' },
  future: { version: '9.9' },
} as const;
export type Fault = keyof typeof FAULTS;
/** What `validate()` answers to the job with that fault in it: 'valid', or its code. */
export function answerTo(job: RequestInput, fault: Fault): string {
  const r = validate({ ...toEncoderInput(job), ...FAULTS[fault] }, { now: SAMPLE_CLOCK });
  return r.valid ? 'valid' : r.code;
}

/* ------------------------------------------------------------ the limit */

/** The jobs of one night, as they came in. */
export const NIGHT = [
  ['JOB-7781', '2.40'],
  ['JOB-7782', '0.85'],
  ['JOB-7783', '3.10'],
  ['JOB-7784', '9.60'],
  ['JOB-7785', '1.20'],
  ['JOB-7786', '4.75'],
  ['JOB-7787', '0.40'],
  ['JOB-7788', '6.30'],
  ['JOB-7789', '2.05'],
  ['JOB-7790', '3.90'],
] as const;
/** The whole width of the picture, and the limit it opens on, in cents. */
export const MOST = 1000;
export const LIMIT = 500;

/** An amount in whole cents. The night's amounts have two decimals, and it says so. */
export function centsOf(amount: string): number {
  const m = /^(\d+)\.(\d\d)$/.exec(amount);
  if (!m) throw new Error(`night: "${amount}" is not written to the cent.`);
  return Number(m[1]) * 100 + Number(m[2]);
}
export const inUnits = (cents: number): string =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

/** Which jobs the paying program settles by itself under this limit, and what they come to. */
export function under(limit: number): { goes: boolean[]; spent: number; waits: number } {
  const goes = NIGHT.map(([, amount]) => centsOf(amount) <= limit);
  return {
    goes,
    spent: NIGHT.reduce((sum, [, amount], i) => (goes[i] ? sum + centsOf(amount) : sum), 0),
    waits: goes.filter((g) => !g).length,
  };
}

/** Every job as a line, so the page cannot list one the library would refuse. */
export function nightLines(job: RequestInput): string[] {
  return NIGHT.map(([reference, amount]) => {
    const out = runRequest({ ...job, amount, reference });
    if (!out.ok) throw new Error(`night: ${reference} is refused with ${out.code}.`);
    return out.artifact.uri;
  });
}
