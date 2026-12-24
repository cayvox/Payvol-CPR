import { REGISTRY_SOURCE, instrumentString } from './instruments';
/**
 * Every example the app shows of its own behaviour, in one place, with the
 * exact result each one claims.
 *
 * THE RULE: no sample input, expected output or worked example in this app is
 * authored by hand. Each entry below declares an input and what the packages
 * do with it, and `examples.test.ts` runs the packages and asserts the claim is
 * right on every commit. A screen renders from here, so a screen cannot show
 * something the packages would not produce.
 *
 * This rule exists because it was broken. The Verify design source showed a
 * request with three failing rules, each with an identifier and a vector
 * citation. Run through the real packages that request is ACCEPTED: its amount
 * was a valid decimal, its expiry was in the future, and the raw `/` it
 * highlighted decodes fine. Verify is the screen a wallet author opens to find
 * a bug in their own implementation, and an example that does not produce the
 * findings it displays teaches them a rule that does not exist.
 *
 * See site/README, "Every example the app shows of its own behaviour is
 * produced by running the packages".
 */
import type { TransferPayvol } from '@payvol/core';

export interface Example {
  /** Where it is shown, for the test's failure message. */
  screen: string;
  /** Short name, used in copy and in the test report. */
  id: string;
  /** What a person would paste or the form would hold. */
  uri: string;
  /**
   * What `@payvol/core` does with it: the ordered reason codes the diagnostic
   * walk produces, empty when the request is accepted.
   */
  expectCodes: string[];
  /** Whether the input is already the canonical spelling `encode` would write. */
  expectCanonicalSpelling: boolean;
  /** One line on why this example is here, shown nowhere, read by a maintainer. */
  why: string;
}

/**
 * The instrument string every example uses.
 *
 * Not typed: it is the admin and id of the instrument in the captured devnet
 * settlement, joined the way the spec joins them. Kept here rather than
 * imported from `fixtures.ts` because that module reads JSON that must not
 * reach the browser bundle, and these examples do.
 */
/*
 * The devnet Canton Coin instrument, as the Q4 capture recorded it.
 *
 * This carried a 63-character fingerprint until 2026-09-04: the real value with
 * `881bb` missing from the middle. Not a clipped tail, which is what a terminal
 * or a copy-paste produces, but five characters dropped out of the middle --
 * a transcription error, made when this file was written on 24 August. It
 * rendered into the sample `canton:` URI on /app/verify for eleven days.
 * `party-ids.test.ts` is why it cannot happen again.
 */
const INSTRUMENT = instrumentString(REGISTRY_SOURCE);

/**
 * A payee with a whole party id, and a made-up one: the name says example and the
 * fingerprint is a repeated pair. It was a bare name, so the example that was to
 * be accepted named a payee no wallet can pay.
 */
const PAYEE = `example-merchant::1220${'0f'.repeat(32)}`;

/** Thirty days from when the page is open, so the example does not run out. */
const LATER = new Date(Date.now() + 30 * 86_400_000).toISOString().replace(/\.\d+Z$/, 'Z');

/** Build a `canton:` URI by hand, deliberately, to model what a person pastes. */
function uri(params: Record<string, string>): string {
  const query = Object.entries(params)
    .filter(([key]) => key !== 'recipient')
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  return `canton:${encodeURIComponent(params.recipient ?? '')}?${query}`;
}

export const EXAMPLES: readonly Example[] = [
  {
    screen: 'verify',
    id: 'accepted',
    uri: uri({
      recipient: PAYEE,
      instrument: INSTRUMENT,
      amount: '1245.40',
      reference: 'INV-2026-0045',
      expiry: LATER,
    }),
    expectCodes: [],
    expectCanonicalSpelling: true,
    why: 'the shape Verify should say yes to, and the one Create produces',
  },
  {
    screen: 'verify',
    id: 'two-failures',
    uri: uri({
      recipient: PAYEE,
      instrument: INSTRUMENT,
      amount: '12,45',
      reference: 'INV-2026-0045',
      expiry: '2026-01-01T00:00:00Z',
    }),
    // the walk finds the amount first, repairs it on a probe, then finds the expiry
    expectCodes: ['BAD_AMOUNT', 'EXPIRED'],
    expectCanonicalSpelling: true,
    why: 'the failing case the design source claimed but did not actually produce',
  },
  {
    screen: 'verify',
    id: 'not-canonical',
    // a raw `/` and raw `::` in the query: this DECODES, and a conforming wallet
    // accepts it. It is only an advisory, which is the point of including it.
    uri: `canton:${PAYEE}?instrument=${INSTRUMENT}&amount=1245.40&reference=INV-2026-0045&expiry=${LATER}`,
    expectCodes: [],
    expectCanonicalSpelling: false,
    why: 'accepted but not the spelling the encoder writes, so the advisory fires',
  },
];

/** Look one up, or fail loudly rather than render a blank. */
export function example(id: string): Example {
  const found = EXAMPLES.find((e) => e.id === id);
  if (!found)
    throw new Error(`no example named ${id}; known: ${EXAMPLES.map((e) => e.id).join(', ')}`);
  return found;
}

/** The request object the Request screen opens on. */
export type { TransferPayvol };
