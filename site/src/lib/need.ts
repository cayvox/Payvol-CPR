/**
 * `need()`: read a value from a committed fixture, or fail the build.
 *
 * The rule it enforces is the site's claims discipline (DESIGN-CONTRACT section
 * 7): a number on a page is derived from a fixture or from running the
 * packages, or it is not on the page. The failure it prevents is a fixture that
 * stops carrying a value and a page that renders an empty cell, or worse a
 * plausible looking blank, instead of stopping.
 *
 * WHY A FACTORY. The same four lines were written eight times: seven landing
 * components and `lib/app/need.ts`. They differed only in the subject of the
 * error message, which is the part that makes a build failure readable ("the
 * rail needs execution recordTime" tells you where to look; "something needs
 * execution recordTime" does not). So the subject is bound once per module and
 * the message stays exactly as specific as it was.
 *
 *   const need = needsFrom('the evidence row');
 *   const recordTime = need(execute.response?.transaction?.recordTime, 'recordTime');
 *
 * An empty string counts as missing. A fixture key present but blank is the
 * same failure as a fixture key absent, and it renders the same nothing.
 */

/** Reads a fixture value, or throws naming both the subject and the key. */
export type Need = <T>(value: T | undefined | null, what: string) => T;

/**
 * Bind a subject and get a `need` for it.
 *
 * @param subject - how the module refers to itself in a build error, e.g.
 * `'the rail'`, `'the app'`, `'the evidence row'`.
 */
export function needsFrom(subject: string): Need {
  return function need<T>(value: T | undefined | null, what: string): T {
    if (value === undefined || value === null || value === '') {
      throw new Error(`${subject} needs ${what}, and the fixture does not carry it`);
    }
    return value;
  };
}
