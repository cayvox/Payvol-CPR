/**
 * `need()`: read a value from a committed fixture, or fail the build.
 *
 * The Proof screen may not contain a typed value. Every number, hash, party and
 * timestamp on it is read out of the captured devnet responses, and if a
 * fixture stops carrying one of them the build stops rather than the page
 * quietly rendering an empty cell or, worse, a plausible looking blank.
 *
 * The landing already does this and defines the same four lines in seven
 * components. It is duplicated rather than shared because moving it would touch
 * all seven and this change is proving the landing byte identical; the app gets
 * its own copy here and the landing's copies are left alone.
 */
export function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null || value === '') {
    throw new Error(`the app needs ${what}, and the fixture does not carry it`);
  }
  return value;
}
