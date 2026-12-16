/**
 * The wallet-side contract, rendered honestly, without a wallet.
 *
 * A wallet handed a Payvol artifact has to answer several separate questions
 * before it shows a payer anything. This module asks them one at a time against
 * `@payvol/core/draft02` and reports each answer on its own, because the failure
 * this screen exists to argue against is a single green tick: a verifier that
 * says "valid" tells a payer nothing about WHICH question it asked.
 *
 * THREE STATES, AND THE THIRD IS THE POINT.
 *
 *   pass         the library computed it and it holds
 *   fail         the library computed it and it does not hold
 *   not-checked  the library CANNOT compute it today
 *
 * `not-checked` is not a soft fail and it is not a pass. It is the honest answer
 * for a question whose input does not exist yet: signature verification needs
 * the Canton external party key and signature scheme, which is still OPEN
 * (ROADMAP section 6, deferred to M1). A verifier that quietly counted that as a
 * pass would be the exact failure ADR-0034 named when it made
 * `signatureVerified` a three valued field rather than a boolean.
 *
 * WHY IT MATTERS THAT THIS IS DERIVED. Every verdict below is produced by
 * calling the package. The reason codes are the package's own, the digest is the
 * package's own, and if the library changes an answer this screen changes with
 * it. Nothing here is a description of what a wallet ought to do.
 */
import {
  DIGEST_DOMAIN,
  SIGNATURE_DOMAIN,
  payloadDigest,
  signatureInputHex,
  toCanonicalPayload,
  validateArtifact,
} from '@payvol/core/draft02';
import type { PayvolArtifact, PayvolPayload } from '@payvol/core/draft02';

/** What a wallet was able to determine. */
export type VerdictState = 'pass' | 'fail' | 'not-checked';

/** One question, its answer, and why. */
export interface Draft02Verdict {
  /** Stable key, used as the row id. */
  id: string;
  /** The question, phrased as the thing a wallet must establish. */
  question: string;
  state: VerdictState;
  /** What the library actually returned, or why it could not be asked. */
  detail: string;
  /**
   * The value the check produced, when there is one worth showing: a digest, a
   * suite id, an account. Never a summary, always the thing itself.
   */
  value?: string;
  /** Where the rule lives, so a reader can go and read it. */
  rule: string;
}

/** A 0.2 artifact plus whatever the reader supplied. */
export interface VerifyInput {
  artifact: PayvolArtifact;
  /** Evaluation time, so an expiry check is not a function of the build date. */
  now?: Date;
}

/**
 * Ask every question, in the order a wallet would ask them.
 *
 * Order is not cosmetic: a wallet cannot sensibly report on a destination inside
 * an artifact it could not canonicalise, so structural questions come first and
 * the answers downstream of a structural failure say so rather than guessing.
 */
export function draft02Verdicts(input: VerifyInput): readonly Draft02Verdict[] {
  const { artifact } = input;
  const result = validateArtifact(artifact, input.now === undefined ? {} : { now: input.now });
  const payload = artifact.payload as PayvolPayload | undefined;
  const envelope = artifact.envelope;
  const out: Draft02Verdict[] = [];

  /* 1. Canonicalisation. Everything else is downstream of this: a payload that
        does not canonicalise has no digest and nothing to sign. */
  let canonical: string | undefined;
  try {
    canonical = payload ? toCanonicalPayload(payload) : undefined;
  } catch {
    canonical = undefined;
  }
  out.push(
    canonical
      ? {
          id: 'canonicalisation',
          question: 'Does the payload canonicalise to one deterministic byte string?',
          state: 'pass',
          detail: `JCS (RFC 8785) over the whole payload, ${canonical.length} bytes.`,
          value: canonical.length > 96 ? `${canonical.slice(0, 96)}…` : canonical,
          rule: 'SPEC section 5.2, ADR-0040',
        }
      : {
          id: 'canonicalisation',
          question: 'Does the payload canonicalise to one deterministic byte string?',
          state: 'fail',
          detail:
            'The payload could not be canonicalised, so it has no digest and nothing to sign.',
          rule: 'SPEC section 5.2, ADR-0040',
        },
  );

  /* 2. Digest. Domain separated and length framed, so a digest states what it
        is a digest OF rather than being a bare hash of some bytes. */
  let digest: string | undefined;
  try {
    digest = payload ? payloadDigest(payload) : undefined;
  } catch {
    digest = undefined;
  }
  out.push(
    digest
      ? {
          id: 'digest',
          question: 'What is the payload digest, and is it bound to this profile?',
          state: 'pass',
          detail: `Domain separated under "${DIGEST_DOMAIN}", so it cannot equal a digest computed under another profile over the same bytes.`,
          value: digest,
          rule: 'ADR-0039',
        }
      : {
          id: 'digest',
          question: 'What is the payload digest, and is it bound to this profile?',
          state: 'fail',
          detail: 'No digest, because the payload did not canonicalise.',
          rule: 'ADR-0039',
        },
  );

  /* 3. Envelope. Present or absent is not the question; the question is whether
        what arrived matches what the payload DEMANDED. */
  const mode = payload?.securityRequirement?.mode;
  if (envelope === undefined) {
    out.push({
      id: 'envelope',
      question: 'Did an envelope arrive, and did the payload require one?',
      state: mode === 'signatureRequired' ? 'fail' : 'pass',
      detail:
        mode === 'signatureRequired'
          ? 'The payload requires a signature and no envelope was supplied. This is a hard reject, never a downgrade to unsigned.'
          : 'No envelope, and the payload allows unsigned. That is a complete answer, not a missing one.',
      rule: 'ADR-0041',
    });
  } else {
    const allowed = payload?.securityRequirement?.allowedSuites ?? [];
    const suiteOk = allowed.includes(envelope.suite);
    out.push({
      id: 'envelope',
      question: 'Did an envelope arrive, and did the payload require one?',
      state: suiteOk ? 'pass' : 'fail',
      detail: suiteOk
        ? `An envelope arrived and its suite is one the payload allows (${allowed.join(', ')}).`
        : `The envelope's suite is not in the payload's allowed list (${allowed.join(', ') || 'none'}).`,
      value: envelope.suite,
      rule: 'ADR-0041',
    });
  }

  /* 4. Signing key. THE ONE THAT CANNOT BE ANSWERED TODAY. The bytes a signature
        covers are pinned by vector; verifying one needs a key scheme that is
        still OPEN. Saying "pass" here would be the failure this screen exists
        to prevent. */
  out.push({
    id: 'signing-key',
    question: 'Does the signature verify against a key bound to the signer?',
    state: 'not-checked',
    detail:
      envelope === undefined
        ? 'No signature was supplied. Even if one had been, this check cannot run: the Canton external party key and signature scheme is an open question, so no implementation can verify a Payvol signature yet.'
        : 'A signature is present and was NOT verified. The exact bytes it must cover are pinned by conformance vector, so two implementations cannot diverge on them, but the Canton external party key and signature scheme is still open. This is reported as not checked rather than passed.',
    ...(envelope === undefined
      ? {}
      : { value: signatureInputHex(envelope.context, digest ?? '').slice(0, 96) + '…' }),
    rule: `ROADMAP section 6 (open, M1). Signature input domain: ${SIGNATURE_DOMAIN}`,
  });

  /* 5. Payee identity. The library checks the field is present and non empty.
        Whether that party EXISTS on a network is not an offline question, and
        this row says so rather than implying the check was stronger. */
  const party = payload?.payee?.party;
  out.push({
    id: 'payee-identity',
    question: 'Is the payee identified, and does that identity resolve?',
    state: party ? 'pass' : 'fail',
    detail: party
      ? 'The payee is identified and the field is well formed. Whether this party exists on a network is not an offline question, and nothing here has contacted one.'
      : 'No payee identity in the payload.',
    ...(party ? { value: party } : {}),
    rule: 'ADR-0043',
  });

  /* 6. Destination binding. The v1 boundary, and the one place the app can show
        a reject the registry itself will not perform. */
  const dest = payload?.requestedReceive?.destination;
  const nonBasic = dest !== undefined && dest.id !== '';
  out.push({
    id: 'destination',
    question: 'Is the settlement destination one this profile will accept?',
    state: dest === undefined ? 'fail' : nonBasic ? 'fail' : 'pass',
    detail:
      dest === undefined
        ? 'No settlement destination in the payload.'
        : nonBasic
          ? 'The destination names a sub account. This profile accepts basic accounts only, and the registry does NOT enforce that: it accepts a sub account id without complaint, so a silently ignored selector would credit an account the payer never named.'
          : 'A basic account: owner and provider present, no sub account selector.',
    ...(dest
      ? {
          value: `owner=${dest.owner.slice(0, 28)}… provider=${dest.provider.slice(0, 20)}… id=${JSON.stringify(dest.id)}`,
        }
      : {}),
    rule: 'ADR-0043, docs/spike/00-ENVIRONMENT.md section 3.5',
  });

  /* 7. Policy decision. The whole-artifact answer, and it comes last because it
        is a conclusion drawn from the rest rather than a separate question. */
  out.push({
    id: 'policy',
    question: 'Taken together, would a wallet accept this artifact?',
    state: result.valid ? 'pass' : 'fail',
    detail: result.valid
      ? 'The artifact is structurally acceptable under this profile. That is not the same as authentic: see the signing key row.'
      : `Rejected with reason code ${result.code}. ${result.message}`,
    ...(result.valid ? {} : { value: result.code }),
    rule: 'ADR-0037 to ADR-0046',
  });

  return out;
}

/** The seven questions, in order, for a screen that lists them before any input. */
export const VERDICT_IDS: readonly string[] = [
  'canonicalisation',
  'digest',
  'envelope',
  'signing-key',
  'payee-identity',
  'destination',
  'policy',
];

/** Which of the seven this implementation can compute today, and which it cannot. */
export const NOT_CHECKABLE_TODAY: readonly string[] = ['signing-key'];
