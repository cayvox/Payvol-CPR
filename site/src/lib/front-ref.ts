/**
 * The one rule for a number field, in one set of words.
 *
 * A number is never cut to fit a field: it is carried whole, or refused whole,
 * and then nothing else on the page changes. Where a drawing has no room for a
 * long one it prints it short, and the field it was typed in says so.
 */

/**
 * The longest reference every drawing prints whole, in characters. Long enough
 * for a year and a company in front of the number (`NORTHWIND-2026-INV-0045`).
 */
export const REF_CAP = 24;
export const isLongReference = (reference: string): boolean => [...reference].length > REF_CAP;

/** The longest one a field takes. The library takes more; a page has to draw it. */
export const REF_MAX = 64;
export const isTooLongReference = (reference: string): boolean => [...reference].length > REF_MAX;

/** What an empty field says. */
export const NO_NUMBER = 'No number, so nobody can tell which invoice this pays.';
/** What a field says about the length of the number in it, or '' when it fits everywhere. */
export function referenceNote(reference: string): string {
  if (isTooLongReference(reference)) return `Over ${REF_MAX} characters, so nothing changed.`;
  if (isLongReference(reference))
    return `Over ${REF_CAP} characters, so it is shown short in places. The code carries it whole.`;
  return '';
}

/** `1250.00` as `1,250.00`. The digits after the point are left as they are. */
export function groupAmount(decimal: string): string {
  const [whole = '', fraction] = decimal.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}
