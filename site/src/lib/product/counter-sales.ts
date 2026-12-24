/**
 * The counter of the Merchant and POS page: what it sells, the three sales the
 * page opens with, and the request for any sum a reader rings up.
 *
 * The shop, its goods and its prices are invented. Every request is not: it is
 * checked and written by the packages, and a sale they refuse stops the build.
 */
import { runRequest } from './request-run';
import type { RequestInput } from './request-shape';

export const GOODS = [
  { id: 'flat-white', name: 'Flat white', cents: 480 },
  { id: 'espresso', name: 'Espresso', cents: 290 },
  { id: 'doughnut', name: 'Doughnut', cents: 310 },
  { id: 'beans', name: 'Beans, 250 g', cents: 1250 },
] as const;
export type GoodId = (typeof GOODS)[number]['id'];
export const goodOf = (id: string) => {
  const good = GOODS.find((g) => g.id === id);
  if (!good) throw new Error(`counter: nothing is sold as "${id}".`);
  return good;
};

/** Whole cents as a decimal, so no sum on the page is ever a float. */
export const decimal = (cents: number): string =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
export const totalOf = (ids: readonly string[]): number =>
  ids.reduce((sum, id) => sum + goodOf(id).cents, 0);
export const orderOf = (n: number): string => `ORDER-${n}`;

/** Who is paid at this counter. */
export const COUNTER = 'corner-counter';
export const counterInput = (input: RequestInput): RequestInput => ({
  ...input,
  payee: input.payee.replace(/^[^:]+/, COUNTER),
});

/** The line for one sale. */
export function lineFor(base: RequestInput, cents: number, order: number): string {
  const out = runRequest({ ...base, amount: decimal(cents), reference: orderOf(order) });
  if (!out.ok) throw new Error(`counter: ${orderOf(order)} is refused with ${out.code}.`);
  return out.artifact.uri;
}

/** The three customers of the first scene, and what each one buys. */
export const QUEUE: readonly { order: number; good: GoodId }[] = [
  { order: 118, good: 'flat-white' },
  { order: 119, good: 'doughnut' },
  { order: 120, good: 'beans' },
];
/** The order the reader starts to ring up. */
export const YOURS = 121;
