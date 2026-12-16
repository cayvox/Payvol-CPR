/**
 * RFC 3339 §5.6, one implementation for every profile.
 *
 * WHY ONE MODULE (audit N04). The 0.1 validator and the 0.2-draft validator
 * each carried their own date parser. When the first review found hour 24
 * accepted (F03), the bound went into the 0.1 helper, and the draft's copy —
 * same regex, same reliance on `Date.parse` normalisation — kept accepting
 * `2027-07-01T24:00:00Z`. Fixing a shared rule in one of its copies is how the
 * second review's finding was manufactured, so now there is exactly one copy
 * for the rule to live in.
 *
 * Deliberately **not** `Date.parse` alone, which is implementation-defined
 * outside the ISO 8601 subset and normalises out-of-range components instead of
 * refusing them (ADR-0036).
 */

const RFC3339_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/;

const RFC3339_FULL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Is `y-m-d` a real calendar date? The pattern alone admits `2027-02-30`. */
function isRealDate(y: string, m: string, d: string): boolean {
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Parse an RFC 3339 `date-time` to epoch milliseconds, or return `undefined`.
 *
 * Every component is bounded to the grammar: hour 00-23, minute 00-59, second
 * 00-60 (the leap second, which `Date.parse` then refuses — a pre-existing
 * behaviour left alone), offset hour 00-23 and minute 00-59.
 */
export function parseRfc3339DateTime(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const m = RFC3339_DATE_TIME.exec(value);
  if (!m || !isRealDate(m[1]!, m[2]!, m[3]!)) return undefined;
  const inRange = (part: string, max: number): boolean => {
    const n = Number(part);
    return Number.isInteger(n) && n >= 0 && n <= max;
  };
  if (!inRange(m[4]!, 23) || !inRange(m[5]!, 59) || !inRange(m[6]!, 60)) return undefined;
  if (m[7] !== undefined && (!inRange(m[8]!, 23) || !inRange(m[9]!, 59))) return undefined;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? undefined : ms;
}

/** Is `value` an RFC 3339 `full-date` naming a real calendar day? */
export function isRfc3339FullDate(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const m = RFC3339_FULL_DATE.exec(value);
  return m !== null && isRealDate(m[1]!, m[2]!, m[3]!);
}
