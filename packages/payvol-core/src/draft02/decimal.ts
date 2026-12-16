/**
 * Fixed-point decimal arithmetic over strings, shared by the two modules that
 * need it.
 *
 * Not floating point: `0.1 + 0.2 !== 0.3` in binary floating point, and a
 * reconciliation library that is a cent out is worse than one that refuses to
 * answer. Everything here scales to a common integer scale with `BigInt`.
 *
 * It lives in its own module because `reconcile` sums the amounts a request was
 * paid with and `observe` sums the holdings a ledger says were credited, and a
 * second copy of this is how two answers about the same money come to differ.
 *
 * @packageDocumentation
 */

const split = (s: string): [string, string] => {
  const i = s.indexOf('.');
  return i === -1 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
};

/** Does this string denote an UNSIGNED decimal these functions may compute with? */
export function isUnsignedDecimal(s: unknown): s is string {
  return typeof s === 'string' && /^\d+(\.\d+)?$/.test(s);
}

/** `a + b`, exactly, keeping the wider scale of the two. */
export function addDecimal(a: string, b: string): string {
  const [ai, af] = split(a);
  const [bi, bf] = split(b);
  const scale = Math.max(af.length, bf.length);
  const toInt = (int: string, frac: string): bigint => BigInt(int + frac.padEnd(scale, '0'));
  const sum = toInt(ai, af) + toInt(bi, bf);
  if (scale === 0) return sum.toString();
  const s = sum.toString().padStart(scale + 1, '0');
  return `${s.slice(0, s.length - scale)}.${s.slice(s.length - scale)}`;
}
