/**
 * The wallet boundary: what the app hands over, and what it gets back.
 *
 * THE RULE THIS FILE EXISTS TO KEEP. The app passes an INTENT and receives a
 * RESULT. It never calls an interactive submission endpoint, never holds a
 * prepared transaction or its hash, never handles a signature, and never sees a
 * key. Everything between the intent and the result happens inside the wallet,
 * where the payer reviews it and where the key already lives.
 *
 * WHY THAT SHAPE AND NOT THE OTHER ONE. OPEN 1 was answered by
 * reading PartyLayer at 45b0b6d. What it found:
 *
 *  - `/v2/interactive-submission/prepare` is called in one place, for cost
 *    estimation, and `preparedTransaction` and `preparedTransactionHash` are
 *    read by nothing and returned to nobody.
 *  - `/v2/interactive-submission/execute` appears nowhere in the repository.
 *  - No adapter surfaces a prepared transaction hash at all.
 *  - What DOES exist is one step inside the wallet: Send's `prepareExecuteAndWait`
 *    prepares, signs and executes, and the dApp calls `submitTransaction`.
 *
 * So the wallet-side flow is the one that exists, and the payer reviews the
 * transaction in the wallet's own surface rather than in ours. That is also the
 * better boundary on its own merits: SPEC.md section 10 requires clear-signing
 * and forbids blind-signing, and an application that never holds the material
 * cannot blind-sign with it.
 *
 * A SECOND FINDING FROM THAT READ, and it is the reason `updateId` is typed as
 * carefully as it is: several PartyLayer adapters return a FABRICATED value in
 * their `transactionHash` field, including `tx_${Date.now()}_${Math.random()}`.
 * None of those is a Canton transaction hash. Payvol cannot show a payer a
 * value that looks like evidence and is not, so `Settled` carries only what the
 * ledger actually returned and the screen says where it came from.
 *
 * WIRING THE REAL THING IS A SUBSTITUTION. `handOver` is the only call site.
 * When a wallet path exists, its body changes and nothing else does: the state
 * machine below, the six states it produces and every screen that renders them
 * are already written against the result type.
 */

import { splitInstrument } from '@payvol/core';
import { submissionErrorOutcome } from '@partylayer/core';
import type { CapabilityKey, TransferIntent } from '@partylayer/core';
import type { AttemptPhase } from './attempts';
import type { PayableRequest } from './intent-store';

/**
 * What the app hands to a wallet.
 *
 * Every field here comes from the request the payer is looking at. There is no
 * transaction in this type, and there is deliberately nowhere to put one.
 */
export interface PaymentIntent {
  /** The payee, as the artifact carries it. Opaque to us. */
  readonly recipient: string;
  /** The Token Standard instrument id, as the artifact carries it. */
  readonly instrument: string;
  /** Decimal string. Never a float, never a locale-formatted number. */
  readonly amount: string;
  /** The correlation id the payee will match against, carried in the clear. */
  readonly reference?: string;
  /** RFC 3339 with an offset. The wallet is expected to refuse an expired one. */
  readonly expiry?: string;
  /** The digest of the canonical request, so a wallet can pin what it was given. */
  readonly digest: string;
}

/** The wallet accepted it, and the ledger recorded a transfer. */
export interface Settled {
  readonly kind: 'settled';
  /**
   * The ledger's own update id. NOT an adapter's `transactionHash`, which
   * several PartyLayer adapters fabricate. If a wallet cannot give us the real
   * one, this is absent and the screen says the transfer settled without an id
   * rather than showing an invented one.
   */
  readonly updateId?: string;
}

/** The wallet, the payer or the ledger refused. */
export interface Failed {
  readonly kind: 'failed';
  /** Shown to the payer verbatim, so it must be a sentence rather than a code. */
  readonly reason: string;
}

/**
 * The wallet stopped answering, or answered with something that proves nothing.
 * The transfer may still go through, so this is never offered as a retry.
 */
export interface Unknown {
  readonly kind: 'unknown';
  readonly reason: string;
}

/** No wallet path exists to hand this to. Today's answer, and it is not an error. */
export interface Unavailable {
  readonly kind: 'unavailable';
  readonly reason: string;
}

export type PaymentOutcome = Settled | Failed | Unknown | Unavailable;

/**
 * A connected wallet, as the app is allowed to know it.
 *
 * `declares` is what the WALLET says it can do, not what we hope it can do. A
 * wallet that does not declare the capability is named and told the truth about
 * rather than offered a button that will fail.
 */
export interface WalletConnection {
  /** The wallet's own name, for saying which one is connected. */
  readonly name: string;
  /** The connected party, in the form the ledger uses: `name::1220...`. */
  readonly partyId: string;
  /**
   * Capability keys the wallet declares. Absent capability is not an error.
   *
   * TYPED AS THE SDK'S UNION, NOT AS `string[]` (ADR-0057). It was
   * `readonly string[]`, which forced a cast at the one place that fills it
   * (`session.capabilitiesSnapshot` is `CapabilityKey[]`), and a cast is where
   * the compiler stops checking. With the union erased, a key renamed upstream
   * makes `includes()` return false for ever and nothing fails to build: the
   * app would quietly tell every wallet it lacked a capability, which is
   * exactly the defect that shipped once already under `'canton:transfer'`.
   */
  readonly declares: readonly CapabilityKey[];
}

/**
 * The capability a Payvol transfer needs a wallet to declare.
 *
 * TYPED AS THE SDK'S OWN UNION, WHICH IS THE POINT. `CapabilityKey` is
 * `'connect' | ... | 'transfer' | ...` in `@partylayer/core`, so this literal is
 * checked against the package rather than against our memory of it. The import
 * is type-only and erases, so nothing about it reaches the browser or the build.
 *
 * WHAT THIS REPLACED, AND HOW IT SURVIVED. This constant was `'canton:transfer'`,
 * a name invented before PartyLayer published anything, carrying a comment
 * saying the real key had to be confirmed against a live wallet "before this is
 * compared to anything real". It was then compared to something real without
 * that confirmation, and no wallet could ever satisfy it: the published key is
 * `transfer`, with no prefix.
 *
 * It survived because wiring the wallet introduced a SECOND constant,
 * `TRANSFER = 'transfer'`, used for the picker's pre-flight, and left this one
 * gating the sign control. So a wallet passed the pre-flight and was then told
 * it lacked a capability under a different name. One constant now, and it is
 * this one.
 *
 * And it survived the test suite because `wallet.test.ts` built its own fixture
 * as `declares: [REQUIRED_CAPABILITY]`. A test that constructs its input from
 * the constant under test asserts self-consistency and can never catch a wrong
 * value. That test now asserts the literal against the SDK's union instead.
 */
export const REQUIRED_CAPABILITY: CapabilityKey = 'transfer';

/** Where a handover has got to. The screen owns this; the boundary does not. */
export type SubmissionPhase = AttemptPhase;

/**
 * The six states the Pay control can be in, plus the one that is true today.
 *
 * These are states of the CONTROL, not of the payment: what the payer is
 * looking at and whether it can be pressed. Keeping them in one pure function
 * is what makes the real wallet a substitution rather than a redesign.
 */
export type PayState =
  /** Nothing is pasted. Not a verdict, and not a wallet problem. */
  | 'nothing-to-pay'
  /** The request leaves the amount to the payer, who has not entered one. */
  | 'needs-amount'
  | 'disconnected'
  | 'connected'
  | 'capability-missing'
  | 'ready'
  | 'awaiting-approval'
  | 'settled'
  | 'failed'
  /** Nobody knows yet. The control looks; it never sends again. */
  | 'unknown';

export interface PayControl {
  readonly state: PayState;
  /** The control's own words. */
  readonly label: string;
  /** The line under it, which must be true at the moment it is rendered. */
  readonly detail: string;
  /** Whether the control does anything. A control that cannot act is disabled. */
  readonly enabled: boolean;
}

export interface PayInputs {
  /** Null when nothing is connected, which is the state the app ships in. */
  readonly connection: WalletConnection | null;
  /**
   * The request, as one of three named cases rather than a boolean.
   *
   * `payable: boolean` plus an optional reason could not distinguish an empty
   * box from a failed check, so an empty box asserted a failed check. The union
   * makes the compiler require all three.
   */
  readonly request: PayableRequest;
  readonly phase: SubmissionPhase;
  /** Set when the phase is 'failed' or 'unknown'. */
  readonly failure?: string;
}

/**
 * The state machine.
 *
 * Order matters and is not arbitrary. A submission in flight or finished
 * outranks everything, because once the payer has approved something the
 * control must report what happened to it rather than re-deriving whether it
 * could have been offered. Below that, the request's own validity outranks the
 * wallet, because an unpayable request should say so whether or not a wallet is
 * attached.
 */
export function payControl(input: PayInputs): PayControl {
  if (input.phase === 'settled') {
    return {
      state: 'settled',
      label: 'Paid',
      detail: 'The transfer settled. The payee can match it by the reference it carried.',
      enabled: false,
    };
  }

  if (input.phase === 'failed') {
    return {
      state: 'failed',
      label: 'Try again',
      detail: input.failure ?? 'The wallet did not complete the transfer.',
      enabled: true,
    };
  }

  if (input.phase === 'unknown') {
    return {
      state: 'unknown',
      label: 'Check status',
      detail: input.failure ?? OUTCOME_UNKNOWN,
      enabled: true,
    };
  }

  if (input.phase === 'awaiting') {
    return {
      state: 'awaiting-approval',
      label: 'Waiting for your wallet',
      detail: 'Approve or reject it there. Check that it shows these:',
      enabled: false,
    };
  }

  /*
   * NOTHING PASTED OUTRANKS EVERY OTHER VERDICT, AND THE TEST IS ON THE OUTPUT.
   *
   * With an empty box there is nothing to judge, so neither the request's
   * verdict nor the wallet's state applies. `payControl.test.ts` asserts this
   * as a property over every connection state rather than as an ordering: an
   * ordering can be reversed by a later edit and still compile, and the two
   * messages this replaced were both false at once on a screen a person saw.
   */
  if (input.request.kind === 'empty') {
    return {
      state: 'nothing-to-pay',
      label: 'Open a request first',
      detail: 'Nothing is open yet, so there is nothing to check.',
      enabled: false,
    };
  }

  if (input.request.kind === 'needs-amount') {
    return {
      state: 'needs-amount',
      label: 'Enter the amount',
      detail: 'This request leaves the amount to you.',
      enabled: false,
    };
  }

  if (input.request.kind === 'refused') {
    return {
      state: input.connection ? 'connected' : 'disconnected',
      label: 'Cannot be paid',
      detail: input.request.reason,
      enabled: false,
    };
  }

  if (input.connection === null) {
    return {
      state: 'disconnected',
      label: 'Connect a wallet to pay',
      detail: 'You pay from your own wallet. Payvol never holds your key.',
      enabled: true,
    };
  }

  if (!input.connection.declares.includes(REQUIRED_CAPABILITY)) {
    return {
      state: 'capability-missing',
      /* NAMING THE WALLET IS THE POINT. "Not supported" sends the payer looking
         for the fault in the request. The wallet is the thing that cannot do
         it, so the wallet is what the sentence is about. */
      label: `${input.connection.name} cannot sign this`,
      detail: `${input.connection.name} is connected but does not declare ${REQUIRED_CAPABILITY}, so it cannot authorise a Token Standard transfer. Nothing is wrong with the request.`,
      enabled: false,
    };
  }

  return {
    state: 'ready',
    label: 'Review in your wallet',
    detail: `${input.connection.name} shows you the payment, and nothing is sent until you approve it there.`,
    enabled: true,
  };
}

/**
 * The intent a wallet's `requestTransfer` receives, built from ours, or the
 * sentence that says why there is none.
 *
 * ONE BUILDER, because there were two and they disagreed with the package.
 * Both copies split the instrument at its LAST `/`, while `validate()`, whose
 * verdict Pay shows the payer, splits at the FIRST. For an instrument like
 * `x/DSO::1220…/Amulet` the payer saw a request refused for its admin `x`, and
 * a wallet would have been asked to pay the admin `x/DSO::1220…`. The live copy
 * in `AppConnect.tsx` also lacked the guard against an empty part. Both call
 * sites now take this, and this takes `splitInstrument` from `@payvol/core`,
 * which is the function `validate()` uses: one split, so the admin a wallet is
 * given is the admin that was checked.
 */
export function transferArgs(
  intent: PaymentIntent,
): { ok: true; args: TransferIntent } | { ok: false; reason: string } {
  /* Unreachable from the Pay screen, which refuses earlier. Kept because this
     is the boundary and a boundary that trusts its caller is not one: ADR-0055
     requires the deadline and this is where it is enforced for anything that
     calls in. */
  if (intent.expiry === undefined || intent.expiry === '') {
    return {
      ok: false,
      reason:
        'This request carries no expiry, and a wallet will not authorise a transfer without a deadline.',
    };
  }
  /* An empty amount is not a decimal. The Pay screen refuses a request that
     states none before the control is pressable (`payRefusal`); this is the
     boundary half, for anything else that calls in. */
  if (intent.amount === '') {
    return {
      ok: false,
      reason: 'This request states no amount, and a wallet cannot be asked to transfer nothing.',
    };
  }
  /* A string with no separator, or with nothing on one side of it, cannot be
     paid and says so rather than being sent as a half-formed instrument. */
  const parts = splitInstrument(intent.instrument);
  if (parts === undefined || parts.admin === '' || parts.id === '') {
    return {
      ok: false,
      reason:
        `This request names the instrument as "${intent.instrument}", and a wallet needs it as ` +
        `an admin and an id. Payvol cannot split that safely without guessing.`,
    };
  }
  return {
    ok: true,
    args: {
      receiver: intent.recipient,
      amount: intent.amount,
      instrumentId: { admin: parts.admin, id: parts.id },
      /* `memo`, not `reference` (ADR-0076). The one unkeyed string every
         wallet that implements `requestTransfer` accepts, and the one a live
         devnet transfer proved lands on
         `splice.lfdecentralizedtrust.org/reason`, the key the read side
         already looks under. `AppConnect.tsx` carries the full reasoning. */
      ...(intent.reference === undefined ? {} : { meta: { memo: intent.reference } }),
      /* ALWAYS SENT. Console refuses an intent with no `executeBefore` rather
         than inventing one, and it is right to: showing a payer a deadline they
         did not set would be putting words in their mouth. */
      executeBefore: intent.expiry,
    },
  };
}

/**
 * THE ONE CALL SITE, now wired.
 *
 * This is the only function in the application that talks to a wallet. It hands
 * over an intent and awaits a result. It does not prepare a transaction, hold a
 * prepared transaction or its hash, receive a signature, or touch a key: the
 * wallet builds the command, shows the payer what they are authorising, takes
 * their approval, signs, executes, and returns the ledger's own update id.
 *
 * WHAT CHANGED WHEN IT WAS WIRED, AND WHAT DID NOT. The body below is the whole
 * of the change. `PaymentIntent`, `PaymentOutcome`, `payControl()` and its six
 * states, and every screen that renders them, are exactly as they were written
 * before any adapter existed. That was the point of shaping them this way.
 *
 * THE MAPPING TO THE WALLET'S OWN INTENT, field by field, because two of them
 * are not obvious:
 *
 *   recipient   -> receiver          the payee party, as the artifact carries it
 *   amount      -> amount            a decimal STRING; the SDK rejects a number
 *                                    rather than coercing it, and so do we
 *   instrument  -> instrumentId      SPLIT into { admin, id }. Our v0.1 profile
 *                                    carries one opaque string and the wallet
 *                                    wants the structured pair, so this is the
 *                                    seam ADR-0011's follow-up names. We split
 *                                    with core's `splitInstrument`, at the FIRST
 *                                    slash, and refuse if either part is empty,
 *                                    rather than guessing an admin.
 *   reference   -> meta              the correlation id, carried as metadata the
 *                                    payer is shown as part of what they approve
 *   expiry      -> executeBefore     the deadline, unchanged
 *
 * `digest` deliberately does NOT cross. The wallet has no use for it and the
 * intent is narrowed to allowlisted fields before any adapter sees it anyway.
 */
export async function handOver(intent: PaymentIntent): Promise<PaymentOutcome> {
  const { walletClient } = await import('./partylayer');

  const built = transferArgs(intent);
  if (!built.ok) return { kind: 'failed', reason: built.reason };

  try {
    const result = await walletClient().requestTransfer(built.args);
    /* `updateId` is the ledger's own and the SDK's type says it is always real.
       It is passed through untouched: this application never invents one, which
       is the reason the Proof screen can be trusted. */
    return { kind: 'settled', updateId: result.updateId };
  } catch (error) {
    return walletFailure(error);
  }
}

/** Said whenever the outcome is not known, with the wallet's words after it. */
export const OUTCOME_UNKNOWN =
  'Your wallet did not say how this ended. It may still go through, so check before you pay again.';

/**
 * What a failed `requestTransfer` proves, and what the payer is told.
 *
 * EVERY failure used to be offered as "Try again", and a timeout was reported as
 * "Nothing was sent." The wallet library says the opposite: a timeout, a lost
 * connection or an internal error is unknown, it "may still commit", and it must
 * never be resent. Pressing the button then could have paid twice. Which of the
 * two it is comes from the library's own classifier, not from a list of ours.
 */
export function walletFailure(error: unknown): Failed | Unknown {
  if (submissionErrorOutcome(error) !== 'unknown') {
    return { kind: 'failed', reason: walletFailureReason(error) };
  }
  const said = ((error as { message?: string } | null)?.message ?? '').trim();
  return {
    kind: 'unknown',
    reason: said === '' ? OUTCOME_UNKNOWN : `${OUTCOME_UNKNOWN} It said: ${said}`,
  };
}

/**
 * A wallet failure, in the wallet's own words, with ours only as context.
 *
 * THE DEFECT THIS REPLACES, AND IT IS THE WORST ONE THIS APP HAS HAD. The old
 * version switched on `code` and RETURNED ITS OWN SENTENCE, discarding the
 * adapter's. On a real run Console refused a transfer and said exactly why:
 *
 *   "transfer — Console Wallet requires an explicit deadline;
 *    set intent.executeBefore (ISO 8601)"
 *
 * and the screen said "This wallet cannot authorise a transfer", which is not
 * what happened and is wrong about the wallet. The adapter author had written a
 * precise diagnostic and we deleted it in favour of a guess.
 *
 * SO THE RULE: an error message from a dependency is EVIDENCE. Classification
 * by `code` is still useful, because a code is stable and a message is not, but
 * it decides the framing sentence only. The dependency's own words are always
 * carried through verbatim.
 *
 * The shape is "our context, then theirs", so a payer gets the reassurance that
 * matters first ("nothing was sent") and the specifics after, and an operator
 * reading a screenshot sees the string the wallet actually produced.
 */
export function walletFailureReason(error: unknown): string {
  const e = error as { code?: string; message?: string; name?: string };
  const said = (e?.message ?? '').trim();

  /* Context for a code, never a replacement for the message. */
  const context: Record<string, string> = {
    USER_REJECTED: 'You rejected this in your wallet. Nothing was sent.',
    TIMEOUT: 'Your wallet did not answer in time. It may still have sent this.',
    CAPABILITY_NOT_SUPPORTED: 'Your wallet refused this. Nothing was sent.',
    NETWORK_MISMATCH: 'Your wallet is on a different network from the one this request names.',
    INSUFFICIENT_TRAFFIC: 'Your wallet reported not enough traffic credit to submit this.',
  };

  const ours = e?.code === undefined ? undefined : context[e.code];

  /* Nothing to carry: our sentence, or the last resort. Note that a missing
     message is the ONLY case in which our words stand alone. */
  if (said === '') {
    return ours ?? 'Your wallet did not complete the transfer.';
  }
  /* Both: ours frames, theirs explains. */
  if (ours !== undefined) return `${ours} It said: ${said}`;
  /* A code we do not classify: theirs, unaltered. */
  return said;
}
