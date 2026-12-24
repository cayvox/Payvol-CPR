/**
 * What `reconcile()` says about the site's one invoice, in words a finance team
 * uses, for the home page and the Reconcile page.
 *
 * Pure: the caller passes the request and its digest, so the browser does not
 * load the module that builds and validates them. Every verdict is read off the
 * returned record. Nothing here decides one; it only words it.
 */
import { reconcile } from '@payvol/core/draft02';
import type {
  InstrumentId,
  PayvolPayload,
  ReconciliationRecord,
  SettlementObservation,
} from '@payvol/core/draft02';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export interface Asked {
  payload: PayvolPayload;
  digest: string;
  /** The conditions the caller holds evidence for, by id. Left out, nobody has said. */
  held?: readonly string[];
}

/** The sentence at the top of the page, as data. */
export interface Paid {
  amount: string;
  asset: 'coin' | 'dollars';
  account: 'asked' | 'old';
  /** The UTC day the ledger settled it. */
  day: string;
  times: 'once' | 'twice' | 'reread';
}
export type Word = keyof Paid;

/** One day late and paid in full: right about four things, wrong about one. */
export const OPENING: Paid = {
  amount: '1250.00',
  asset: 'coin',
  account: 'asked',
  day: '2026-09-01',
  times: 'once',
};

/** What each word with an arrow can become, in the sentence's own words. */
export const CHOICES: { [W in Word]: readonly { value: Paid[W]; says: string }[] } = {
  amount: ['1250.00', '1249.99', '625.00', '500.00', '1500.00'].map((value) => ({
    value,
    says: grouped(value),
  })),
  asset: [
    { value: 'coin', says: 'Canton Coin' },
    { value: 'dollars', says: 'dollar tokens' },
  ],
  account: [
    { value: 'asked', says: 'Northwind Supply' },
    { value: 'old', says: 'an old account' },
  ],
  day: ['2026-08-30', '2026-08-31', '2026-09-01', '2026-09-02'].map((value) => ({
    value,
    says: longDay(value),
  })),
  times: [
    { value: 'once', says: 'once' },
    { value: 'twice', says: 'twice' },
    { value: 'reread', says: 'once, seen twice' },
  ],
};

/** Invented, like the rest of the example: an asset the invoice did not ask for. */
export const DOLLARS: InstrumentId = { admin: `dollar-registry::1220${'1'.repeat(64)}`, id: 'USD' };
const OLD_ACCOUNT = `northwind-old::1220${'2'.repeat(64)}`;

/** The record's own key for each answer. */
export type Axis = keyof ReconciliationRecord['status'];
/**
 * Where an answer sits. `on` the light, `off` it, `blank` when the library could
 * not say, and `untold` for a policy that came back satisfied because the request
 * states no condition: no check passed there. INV-0045 states two.
 */
export type Standing = 'on' | 'off' | 'blank' | 'untold';
export interface Answer {
  axis: Axis;
  asks: string;
  says: string;
  /** Why it is off the light, or what one that is on it rests on. Else ''. */
  cause: string;
  /** The library's own word. */
  value: string;
  standing: Standing;
}
export interface Weighed {
  record: ReconciliationRecord;
  answers: Answer[];
  ready: string;
  /** The words of the sentence that made an answer fall, or put one in doubt. */
  causes: Word[];
}

/* ------------------------------------------------------------ words */

/** `2026-09-01` as `1 September`. */
function longDay(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
}
/** `2026-09-01` as `1 Sep`. */
export function shortDay(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]?.slice(0, 3)}`;
}

/** `1250.0000000000` as `1,250.00`: at least two decimals, never a float. */
export function grouped(decimal: string): string {
  const [whole = '0', rest = ''] = decimal.split('.');
  const frac = rest.replace(/0+$/, '').padEnd(2, '0');
  return `${whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${frac}`;
}

/** The distance between two decimals, exactly. */
export function apart(a: string, b: string): string {
  const scale = Math.max(...[a, b].map((d) => (d.split('.')[1] ?? '').length));
  const units = (d: string) => {
    const [w = '0', f = ''] = d.split('.');
    return BigInt(w + f.padEnd(scale, '0'));
  };
  const gap = units(a) - units(b);
  const digits = (gap < 0n ? -gap : gap).toString().padStart(scale + 1, '0');
  return grouped(
    `${digits.slice(0, digits.length - scale)}.${digits.slice(digits.length - scale)}`,
  );
}

const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
function daysLate(settledAt: string, due: string): string {
  const n = Math.round(
    (Date.parse(`${settledAt.slice(0, 10)}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) /
      86_400_000,
  );
  return `${COUNT[n] ?? n} ${n === 1 ? 'day' : 'days'} late`;
}

/** The line break is where a narrow screen breaks it, so each takes two lines there. */
const READY: Record<ReconciliationRecord['closureReadiness'], string> = {
  'eligible-for-closure': 'Ready for\nyou to close.',
  'requires-review': 'Someone should\nlook at this first.',
  'not-satisfied': 'This does not\nsettle the invoice.',
};

/* ------------------------------------------------------------ the run */

function settled(asked: Asked, n: number, over: Partial<SettlementObservation>) {
  return {
    observationId: `seen-${n}`,
    lifecycle: 'settled',
    updateId: `update-${n}`,
    digest: asked.digest,
    profile: asked.payload.version,
    instrument: asked.payload.requestedReceive.instrument,
    receiver: asked.payload.requestedReceive.destination.owner,
    ...over,
  } satisfies SettlementObservation;
}

/**
 * The one rule this page passes in: a total short of the request does not satisfy
 * it. Several payments that together reach it do. With it goes the evidence the
 * caller holds.
 */
const policyOf = ({ held = [] }: Asked) => ({
  allowPartial: false,
  policyEvidence: Object.fromEntries(held.map((id) => [id, true])),
});

/** The settlements a made-up payment leaves behind, as an adapter would report them. */
export function seenOf(asked: Asked, paid: Paid): SettlementObservation[] {
  const effectiveAt = `${paid.day}T10:00:00Z`;
  const payment = settled(asked, 1, {
    amount: paid.amount,
    effectiveAt,
    ...(paid.asset === 'dollars' ? { instrument: DOLLARS } : {}),
    ...(paid.account === 'old' ? { receiver: OLD_ACCOUNT } : {}),
  });
  const seen: SettlementObservation[] = [payment];
  if (paid.times === 'twice')
    seen.push({ ...payment, observationId: 'seen-2', updateId: 'update-2' });
  if (paid.times === 'reread') seen.push({ ...payment, observationId: 'seen-2' });
  return seen;
}

export function weigh(asked: Asked, paid: Paid): Weighed {
  const { payload, digest } = asked;
  const wanted = payload.requestedReceive.amount;
  const effectiveAt = `${paid.day}T10:00:00Z`;
  const seen = seenOf(asked, paid);

  const record = reconcile(payload, digest, seen, policyOf(asked));
  const { status, aggregate } = record;
  const total = aggregate?.total ?? '0';

  const amount: Omit<Answer, 'axis' | 'asks' | 'value'> =
    status.amount === 'exact'
      ? { says: 'In full', cause: '', standing: 'on' }
      : status.amount === 'unknown'
        ? {
            says: 'No total',
            cause: 'You accepted no rate, so nothing was converted.',
            standing: 'blank',
          }
        : status.amount === 'partial'
          ? {
              says: `${apart(total, wanted)} short`,
              cause: `${grouped(total)} arrived. ${grouped(wanted)} was asked.`,
              standing: 'off',
            }
          : {
              says: `${apart(total, wanted)} over`,
              cause: `${grouped(total)} counted. ${grouped(wanted)} was asked.`,
              standing: 'off',
            };

  const conditions: Omit<Answer, 'axis' | 'asks' | 'value'> =
    status.policy !== 'satisfied'
      ? { says: 'Nobody said', cause: 'A condition has no evidence.', standing: 'blank' }
      : payload.requirementDefs?.length
        ? { says: 'Both', cause: 'You hold evidence for both conditions.', standing: 'on' }
        : { says: 'None stated', cause: '', standing: 'untold' };

  const answers: Answer[] = [
    {
      axis: 'amount',
      asks: 'How much?',
      value: status.amount,
      ...amount,
      ...(record.flags.includes('duplicate-candidate') && amount.standing !== 'blank'
        ? { cause: 'One update, reported twice. Counted twice until you decide.' }
        : {}),
    },
    {
      axis: 'instrument',
      asks: 'In what?',
      value: status.instrument,
      ...(status.instrument === 'match'
        ? { says: 'Canton Coin', cause: '', standing: 'on' }
        : { says: 'Dollar tokens', cause: 'Canton Coin was asked.', standing: 'off' }),
    },
    {
      axis: 'receiver',
      asks: 'To whom?',
      value: status.receiver,
      ...(status.receiver === 'match'
        ? { says: 'Northwind', cause: '', standing: 'on' }
        : {
            says: 'Old account',
            cause: 'The invoice names another one.',
            standing: 'off',
          }),
    },
    {
      axis: 'timing',
      asks: 'When?',
      value: status.timing,
      ...(status.timing === 'on-time'
        ? { says: 'In time', cause: '', standing: 'on' }
        : {
            says: daysLate(effectiveAt, payload.dueDate ?? paid.day),
            cause: `It was due by the end of ${shortDay(payload.dueDate ?? paid.day)}, UTC.`,
            standing: 'off',
          }),
    },
    {
      axis: 'policy',
      value: status.policy,
      /* Evidence is held or not stated, never denied, so only the caller's own
         rule can be what failed. */
      ...(status.policy === 'violated'
        ? {
            asks: 'Against a rule?',
            says: 'One broken',
            cause: 'Yours: the total must not be short.',
            standing: 'off',
          }
        : { asks: 'Conditions met?', ...conditions }),
    },
  ];

  /* The amount is a word's fault only if it is wrong without the repeat. */
  const once =
    paid.times === 'once'
      ? status.amount
      : weigh(asked, { ...paid, times: 'once' }).record.status.amount;
  const blamed: Record<Word, boolean> = {
    amount: status.amount !== 'exact' && (once === 'partial' || once === 'overpaid'),
    asset: status.instrument !== 'match',
    account: status.receiver !== 'match',
    day: status.timing !== 'on-time',
    times:
      paid.times !== 'once' &&
      (status.amount === 'overpaid' || record.flags.includes('duplicate-candidate')),
  };

  return {
    record,
    answers,
    ready: READY[record.closureReadiness],
    causes: (Object.keys(blamed) as Word[]).filter((w) => blamed[w]),
  };
}

/** One settlement at an exact time: what the library calls it. */
export function timingAt(asked: Asked, effectiveAt: string, observedAt?: string) {
  const record = reconcile(
    asked.payload,
    asked.digest,
    [
      settled(asked, 1, {
        amount: asked.payload.requestedReceive.amount,
        effectiveAt,
        ...(observedAt ? { observedAt } : {}),
      }),
    ],
    policyOf(asked),
  );
  return { timing: record.status.timing, recordId: record.recordId };
}

/** Two part payments, and the record written after each. */
export function inTwoParts(asked: Asked, parts: readonly { amount: string; day: string }[]) {
  const seen = parts.map((p, i) =>
    settled(asked, i + 1, { amount: p.amount, effectiveAt: `${p.day}T10:00:00Z` }),
  );
  const records: ReconciliationRecord[] = [];
  seen.forEach((_, i) => {
    records.push(
      reconcile(asked.payload, asked.digest, seen.slice(0, i + 1), policyOf(asked), records[i - 1]),
    );
  });
  return records;
}

export interface Sum {
  /** The total in the asset asked for, or null when the library refuses one. */
  total: string | null;
  instrument: string;
  readiness: ReconciliationRecord['closureReadiness'];
  /** The rate was not a decimal the library can multiply by. */
  unusable: boolean;
}

/** The two assets of the rate section, with the rate the reader accepted, if any. */
export const MIXED = { coin: '1000.00', dollars: '250.00' } as const;
export function sumOf(asked: Asked, rate?: string): Sum {
  const at = '2026-08-30T10:00:00Z';
  const record = reconcile(
    asked.payload,
    asked.digest,
    [
      settled(asked, 1, { amount: MIXED.coin, effectiveAt: at }),
      settled(asked, 2, { amount: MIXED.dollars, instrument: DOLLARS, effectiveAt: at }),
    ],
    {
      ...policyOf(asked),
      ...(rate === undefined ? {} : { acceptedConversions: [{ instrument: DOLLARS, rate }] }),
    },
  );
  return {
    total: record.aggregate?.total ?? null,
    instrument: record.status.instrument,
    readiness: record.closureReadiness,
    unusable: record.malformed !== undefined,
  };
}

/** The longest rate the field takes. A longer one is refused whole, never cut. */
export const RATE_MAX = 12;
export type Rated =
  | {
      /** The total as printed. */
      total: string;
      /** The rate as the library was given it. */
      rate: string;
      says: string;
    }
  | { total: null; says: string };
/**
 * What the sum becomes for a rate as it was typed, and the words for it.
 *
 * One comma is read as the decimal point, because a phone set to many regions
 * has a comma on its number pad and no point. `1,250` could as well be a
 * thousand and more, so there the reader is asked: nothing here guesses a rate.
 */
export function rated(asked: Asked, typed: string): Rated {
  if (typed === '') return { total: null, says: 'Type a rate first.' };
  if (typed.length > RATE_MAX) return { total: null, says: `Use ${RATE_MAX} characters at most.` };
  const rate = /^\d+,\d+$/.test(typed) ? typed.replace(',', '.') : typed;
  if (/^[1-9]\d{0,2},\d{3}$/.test(typed)) {
    const small = rate.replace(/\.?0+$/, '');
    return {
      total: null,
      says: `${small} or ${typed.replace(',', '')}? Type the one you mean.`,
    };
  }
  const { total } = sumOf(asked, rate);
  if (total === null) return { total, says: 'Write it as a plain decimal, like 0.5.' };
  return {
    total: grouped(total),
    rate,
    says: /[1-9]/.test(rate)
      ? `${grouped(MIXED.dollars)} at ${rate} is ${apart(total, MIXED.coin)}. That is your rate, not a guess.`
      : `At a rate of ${rate} the dollar tokens count for nothing.`,
  };
}
