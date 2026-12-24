/**
 * What a person typed into Request, read before it becomes a request.
 *
 * The form used to hand whatever it held to `encode`, which writes any string:
 * `25,50`, `-5`, `tomorrow` and `alice` all became a link that could be copied
 * and that no wallet could pay. So each field is read here first, and a request
 * is only made when every one of them can be used.
 *
 * TWO KINDS OF ANSWER. What `@payvol/core` refuses is asked of `@payvol/core`.
 * What it accepts but nobody could mean (an amount of zero, no deadline) is this
 * screen's own rule, and Pay applies the same ones.
 *
 * NOTHING IS CHANGED SILENTLY. `25,50` is probably 25.50, and `1,234` could be
 * two different amounts. The reading is offered and the person picks it.
 */
import { validate } from '@payvol/core';
import type { TransferPayvol } from '@payvol/core';
import { customAdminProblem, scaleProblem } from './instruments';

export type FormField =
  | 'amount'
  | 'instrument'
  | 'reference'
  | 'expiry'
  | 'recipient'
  | 'label'
  | 'message';

export interface Problem {
  /** What is wrong and what to do, in one or two short sentences. */
  readonly text: string;
  /** Values the person may have meant. Pressing one writes it into the field. */
  readonly offers: readonly string[];
}

const problem = (text: string, ...offers: string[]): Problem => ({ text, offers });

const PLAIN = /^\d+(\.\d+)?$/;
/** Digits in threes with one separator between them: `1,234,567`. */
const GROUPED = (sep: string): RegExp => new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`);

/** Whether a plain decimal string is zero, however many zeros it carries. */
export const isZero = (amount: string): boolean => /^0+(\.0+)?$/.test(amount);

/** The plain decimals a written amount could stand for, most likely first. */
export function amountReadings(text: string): string[] {
  const s = text
    .replace(/[\s'’_]/g, '')
    .replace(/^[^\d.,]+|[^\d.,]+$/g, '')
    .replace(/^([.,])/, '0$1')
    .replace(/[.,]$/, '');
  if (PLAIN.test(s) && !(GROUPED('.').test(s) && (s.match(/\./g) ?? []).length > 1)) return [s];
  if (!/^\d[\d.,]*$/.test(s)) return [];

  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma !== -1 && dot !== -1) {
    /* Both: the last one is the decimal separator, the other only groups. */
    const [group, point] = comma > dot ? ['.', ','] : [',', '.'];
    const [whole = '', part = '', ...more] = s.split(point);
    if (more.length > 0 || !GROUPED(group).test(whole)) return [];
    return [`${whole.split(group).join('')}.${part}`];
  }
  const sep = comma !== -1 ? ',' : '.';
  const pieces = s.split(sep);
  const joined = pieces.join('');
  if (pieces.length > 2) return GROUPED(sep).test(s) ? [joined] : [];
  const decimal = pieces.join('.');
  /* `1,234`: a thousand to some readers, one and a bit to others. */
  return GROUPED(sep).test(s) ? [joined, decimal] : [decimal];
}

/** `null` when the amount can be used as typed. An empty one is the payer's to enter. */
export function amountProblem(
  text: string,
  scale: { readonly decimals: number; readonly symbol: string } | null = null,
): Problem | null {
  const t = text.trim();
  if (t === '') return null;
  if (/^[-−]/.test(t)) return problem('The amount must be more than 0.');
  if (/\d[eE][+-]?\d/.test(t)) return problem('Write the amount out in full, for example 1000.');
  if (!PLAIN.test(t)) {
    const readings = amountReadings(t);
    return readings.length > 0
      ? problem('Write the amount with digits and a full stop. Did you mean this?', ...readings)
      : problem('Write the amount with digits and a full stop, for example 1250.00.');
  }
  if (isZero(t)) return problem('The amount must be more than 0.');
  const places = scale === null ? null : scaleProblem(t, scale.decimals, scale.symbol);
  return places === null ? null : problem(places);
}

/** Core's own answer for one value, asked with everything else in order. */
const askCore = (over: Partial<TransferPayvol>, now: Date): ReturnType<typeof validate> =>
  validate(
    {
      version: '0.1',
      type: 'transfer',
      recipient: `a::1220${'0'.repeat(64)}`,
      instrument: `a::1220${'0'.repeat(64)}/A`,
      ...over,
    },
    { now },
  );

export function expiryProblem(text: string, now: Date): Problem | null {
  const t = text.trim();
  if (t === '') {
    return problem('Choose a date to pay by. A request with no deadline cannot be paid.');
  }
  const answer = askCore({ expiry: t }, now);
  if (answer.valid) return null;
  return answer.code === 'EXPIRED'
    ? problem('The date to pay by must be in the future.')
    : problem('Choose a date, or write it like 2027-01-31.');
}

export function recipientProblem(text: string, now: Date): Problem | null {
  const t = text.trim();
  if (t === '') return problem('Enter the party id that should be paid.');
  const answer = askCore({ recipient: t }, now);
  if (answer.valid && !answer.warnings.some((w) => w.field === 'recipient')) return null;
  const why = customAdminProblem(t);
  return problem(
    why === null
      ? 'This is not a complete party id. It is a name, then ::1220, then 64 more characters.'
      : `This is not a complete party id: ${why.replace('an admin is', 'it is')}.`,
  );
}

/** `2027-01-31`, the calendar day `days` from now, in UTC. */
export const dayFromNow = (now: Date, days: number): string =>
  new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** The deadline a chosen day stands for: the last second of it, in UTC. */
export const endOfDay = (day: string): string => (day === '' ? '' : `${day}T23:59:59Z`);

/** `31 January 2027`, from a day or a timestamp, read in UTC. */
export function dayInWords(iso: string): string {
  const at = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(at.getTime())
    ? iso
    : at.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
}

export interface FormReading {
  readonly request: TransferPayvol;
  /** One entry per field that cannot be used yet. Empty means the request can be made. */
  readonly problems: ReadonlyMap<FormField, Problem>;
}

export type FormValues = Partial<Record<FormField, string>>;

/** Read the whole form. `scale` is the chosen asset's decimal places, when known. */
export function readForm(
  values: FormValues,
  now: Date,
  scale: { readonly decimals: number; readonly symbol: string } | null = null,
): FormReading {
  const v = (name: FormField): string => (values[name] ?? '').trim();
  const request: TransferPayvol = {
    version: '0.1',
    type: 'transfer',
    recipient: v('recipient'),
    instrument: v('instrument'),
  };
  for (const name of ['amount', 'reference', 'expiry', 'label', 'message'] as const) {
    if (v(name) !== '') request[name] = v(name);
  }

  const problems = new Map<FormField, Problem>();
  const note = (field: FormField, found: Problem | null): void => {
    if (found !== null) problems.set(field, found);
  };
  note('amount', amountProblem(v('amount'), scale));
  note('expiry', expiryProblem(v('expiry'), now));
  note('recipient', recipientProblem(v('recipient'), now));
  if (v('instrument') === '') note('instrument', problem('Choose what to be paid in.'));

  /* The last word is the package's, over the request as a whole. */
  if (problems.size === 0) {
    const answer = validate(request, { now });
    if (!answer.valid) note('message', problem(answer.message));
    else for (const w of answer.warnings) note(w.field, problem(w.message));
  }
  return { request, problems };
}
