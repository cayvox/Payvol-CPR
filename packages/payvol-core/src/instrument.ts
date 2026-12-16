/**
 * The one place a v0.1 instrument string is split into its two parts.
 *
 * v0.1 carries the instrument as one opaque string (SPEC.md §4.1, ADR-0011), and
 * everything that needs the Token Standard pair `{ admin, id }` has to split it.
 * Two splitters existed, and they disagreed: `validate()` took the admin up to
 * the FIRST `/`, and the app's Pay screen took it up to the LAST. For
 * `x/DSO::1220…/Amulet` that meant validate checked the admin `x`, while the
 * wallet was handed `x/DSO::1220…`. The party a payer is shown as checked and the
 * party their wallet is asked to pay were not the same string.
 *
 * So there is one splitter, and every caller uses it.
 *
 * @packageDocumentation
 */

/** An instrument's registry admin party and its id within that registry. */
export interface InstrumentParts {
  readonly admin: string;
  readonly id: string;
}

/**
 * Split a v0.1 `admin/id` instrument at its FIRST `/`.
 *
 * The first, because the admin is a party id, and a party id carries no `/`
 * (`name::fingerprint`; see `FULL_PARTY_ID` in `validate.ts`). Everything after
 * the first separator is the id, which may itself contain `/`.
 *
 * Returns `undefined` when there is no separator at all. An empty admin or an
 * empty id is returned as such rather than refused, so that each caller decides
 * what an empty part means for it: `validate()` warns that the admin is not a
 * party, and a screen that hands the pair to a wallet refuses outright.
 *
 * @example
 * splitInstrument('DSO::1220…471a/Amulet') // { admin: 'DSO::1220…471a', id: 'Amulet' }
 * splitInstrument('Amulet')                // undefined
 */
export function splitInstrument(instrument: string): InstrumentParts | undefined {
  const slash = instrument.indexOf('/');
  if (slash === -1) return undefined;
  return { admin: instrument.slice(0, slash), id: instrument.slice(slash + 1) };
}
