/**
 * Every rejection a reader can return, and what causes it.
 *
 * THE CODES COME FROM THE PACKAGES, never from a list typed here. A page that
 * kept its own copy would drift the first time the protocol lane added one, and
 * this file exists precisely so a reviewer can trust that the site's list is the
 * implementation's list. The descriptions are the site's; the codes are not.
 *
 * `reason-codes.test.ts` fails if a code exists in a package and has no
 * description here, which is how INVISIBLE_CHARACTER announced itself.
 */
import { PayvolReasonCode } from '@payvol/core';
import { Draft02ReasonCode } from '@payvol/core/draft02';

export interface ReasonCode {
  code: string;
  profile: '0.1' | '0.2-draft';
  /** What causes it, in the words of somebody who hit it. */
  cause: string;
}

const CAUSE: Record<string, string> = {
  MISSING_RECIPIENT: 'A transfer request arrived with no payee.',
  MISSING_INSTRUMENT: 'A transfer request named no asset, so there is nothing to move.',
  MISSING_URL: 'A dynamic request carried no endpoint to fetch from.',
  BAD_AMOUNT:
    'An amount that is not a plain decimal string: a sign, an exponent, whitespace, or a locale separator.',
  BAD_URL_SCHEME: 'A dynamic endpoint that is not https.',
  EXPIRED: 'The request passed its expiry before it was read.',
  MISSING_EXPIRY:
    'A request with no expiry at all. Required from 0.2-draft: without a deadline a request stays payable forever, which is where replay, double payment and "when is this closed" come from.',
  UNKNOWN_TYPE: 'A type this profile does not define.',
  UNKNOWN_VERSION:
    'A profile the reader does not implement. It stops rather than reading the parts it recognises.',
  BAD_SIGNATURE: 'A signature field that is not syntactically a base64 signature.',
  DOMAIN_MISMATCH:
    'A request that lists allowed hostnames and whose own endpoint is not one of them.',
  INPUT_TOO_LARGE: 'An artifact past the length limit, refused before it is parsed.',
  MALFORMED: 'Structurally not a request: wrong types, wrong shapes, or unparseable dates.',
  UNKNOWN_FIELD:
    'A key the profile does not define. Unknown keys are rejected rather than ignored, so an extension cannot change meaning silently.',
  MISSING_ENVELOPE: 'The payload requires a signature and none arrived.',
  UNSUPPORTED_SUITE: 'The envelope names a signature suite the payload does not allow.',
  NON_BASIC_ACCOUNT: 'A settlement destination that is not a basic account.',
  DUPLICATE_REQUIREMENT_ID: 'Two requirements, or two options, share an id.',
  UNRESOLVED_REQUIREMENT_REF:
    'An option references a requirement nothing defines, so a payer could not evaluate it. Refused rather than ignored.',
  BAD_EXECUTION_SCOPE:
    'The execution scope is absent, or its policy and synchronizer disagree with each other.',
  INVISIBLE_CHARACTER:
    'A string carried a Unicode control or format character. These are invisible and they change the identifier, so two requests that look identical to a payer could carry two different ones. Found by a property test in August 2026 (ADR-0051).',
};

function build(): ReasonCode[] {
  const out: ReasonCode[] = [];
  const missing: string[] = [];
  for (const [codes, profile] of [
    [PayvolReasonCode, '0.1'],
    [Draft02ReasonCode, '0.2-draft'],
  ] as const) {
    for (const code of Object.keys(codes)) {
      const cause = CAUSE[code];
      if (!cause) {
        missing.push(`${code} (${profile})`);
        continue;
      }
      out.push({ code, profile, cause });
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `reason-codes: the packages define codes this file has no cause for: ${missing.join(', ')}. ` +
        `Add one rather than letting the site show a code it cannot explain.`,
    );
  }
  return out;
}

export const REASON_CODES: readonly ReasonCode[] = build();

/* A verification that cannot fail is worse than none: an empty list would render
   a reason code section with no reason codes and read as a design choice. */
if (REASON_CODES.length === 0) throw new Error('reason-codes: the packages exported none.');
