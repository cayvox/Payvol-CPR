/**
 * Northwind's open invoices, and one morning's payments against twelve of them.
 *
 * Invented, like INV-0045 itself, which is among them with its own sum and its
 * own day. What each payment comes to is not: every one is held against its own
 * request by `reconcile()`, and the page only sorts what came back.
 */
import { grouped, weigh, type Paid } from './reconcile-run';
import { terms } from './route-request';
import { readTerms } from './route-terms';

/** The sums other pages of the site already show, and three more bills for the same one. */
const KNOWN: Record<number, string> = {
  31: '1250.00',
  38: '1250.00',
  42: '1900.00',
  43: '480.00',
  44: '2075.50',
  45: '1250.00',
  48: '410.00',
  53: '1250.00',
};
/** What invoice `n` asks for. */
export function sumOf(n: number): string {
  const made = `${((n * 389) % 47) * 100 + 60 + ((n * 7) % 9) * 5}.${['00', '50', '25', '00', '40'][n % 5]}`;
  return KNOWN[n] ?? made;
}

/** Who did not simply pay on the day. Everyone else did. */
const OTHERWISE: Record<number, Partial<Paid>> = {
  42: { amount: '950.00' },
  45: { day: '2026-09-01' },
  48: { times: 'twice' },
};
const FIRST = 39;
const DAY = '2026-09-01';

export interface Came {
  n: number;
  asked: string;
  paid: string;
  /** Every answer held, and the record says so too. */
  fits: boolean;
  says: string;
  cause: string;
}
export const morning: readonly Came[] = Array.from({ length: 12 }, (_, i) => {
  const n = FIRST + i;
  const amount = sumOf(n);
  const payload = {
    ...terms,
    reference: `INV-${String(n).padStart(4, '0')}`,
    dueDate: n === 45 ? terms.dueDate! : `2026-09-${String(3 + i * 2).padStart(2, '0')}`,
    requestedReceive: { ...terms.requestedReceive, amount },
  };
  const read = readTerms(payload);
  if (!read.ok) throw new Error(`morning: ${payload.reference} is refused (${read.message}).`);
  const paid: Paid = {
    amount,
    asset: 'coin',
    account: 'asked',
    day: DAY,
    times: 'once',
    ...OTHERWISE[n],
  };
  const { answers, record } = weigh(
    { payload, digest: read.digest, held: (terms.requirementDefs ?? []).map((r) => r.id) },
    paid,
  );
  const wrong = answers.filter((a) => a.standing !== 'on');
  const fits = wrong.length === 0;
  if (fits !== (record.closureReadiness === 'eligible-for-closure'))
    throw new Error(`morning: ${payload.reference} reads ${record.closureReadiness}.`);
  /* A rule that broke because the sum is short says nothing the sum does not. */
  const first = wrong[0];
  return {
    n,
    asked: grouped(amount),
    paid: grouped(paid.amount),
    fits,
    says: first ? first.says : 'In full, on time',
    cause: first ? first.cause : '',
  };
});
export const toRead = morning.filter((m) => !m.fits);
