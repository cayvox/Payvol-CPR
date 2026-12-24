/**
 * How a posting line writes a date, an amount and an id. The line itself is in
 * `posting-record.ts`; the Modules page writes the same payment with these.
 */
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** `2026-08-31` or a full timestamp as `31 Aug 2026`, in UTC. */
export function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

/** `1250.00` as `1,250.00`. Digits are moved, never rounded. */
export function grouped(amount: string): string {
  const [whole = '', cents] = amount.split('.');
  const head = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return cents === undefined ? head : `${head}.${cents}`;
}

/** `8224…a2f3`: enough to recognize an id, never to use it. */
export const ends = (id: string, n = 4): string => `${id.slice(0, n)}…${id.slice(-n)}`;
