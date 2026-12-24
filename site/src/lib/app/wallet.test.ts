/**
 * The wallet boundary holds, and it holds by test rather than by comment.
 *
 * Two things are checked here and they are different in kind.
 *
 * ONE, the state machine. Six states plus the one that is true today, each
 * reachable, each saying something a payer can act on. These are pure and cheap
 * to pin, and pinning them is what makes wiring a real wallet a substitution:
 * if the states are already right, the only thing left to write is the handover.
 *
 * TWO, the vocabulary. The app must never hold a prepared transaction, its
 * hash, a signature over one, or a key. That is not a style preference: it is
 * the property that makes SPEC.md section 10's clear-signing rule structurally
 * true rather than promised, because an application that never holds the
 * material cannot blind-sign with it. So the app's own source is scanned for
 * the words that would mean it had crossed the line.
 *
 * THE SCAN PROVES IT CAN FAIL FIRST, for the same reason `fixture-mode.test.ts`
 * does: a matcher that fires on nothing passes silently and is worse than no
 * matcher at all.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { splitInstrument, validate } from '@payvol/core';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  payControl,
  handOver,
  transferArgs,
  walletFailure,
  walletFailureReason,
  REQUIRED_CAPABILITY,
  type WalletConnection,
} from './wallet';
import type { PayableRequest } from './intent-store';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/*
 * THE FIXTURE USES THE LITERAL THE SDK PUBLISHES, NOT OUR CONSTANT.
 *
 * It used to read `declares: [REQUIRED_CAPABILITY]`, which is why the suite
 * passed for a whole build while the constant was `'canton:transfer'` and no
 * wallet on earth could satisfy it. A test that constructs its input from the
 * value under test asserts self-consistency: it stays green for any value,
 * including a wrong one.
 *
 * So the literal below is the one PartyLayer's `CapabilityKey` union declares,
 * typed here as a plain string on purpose, and the block after it asserts our
 * constant equals it.
 */
const SDK_TRANSFER_KEY = 'transfer';

const capable: WalletConnection = {
  name: 'Example Wallet',
  partyId: 'payvol-demo-recipient::1220be58',
  declares: [SDK_TRANSFER_KEY],
};
const incapable: WalletConnection = { ...capable, declares: ['signMessage'] };

/* A request that decoded, conforms and carries a deadline: the only case in
   which the wallet's own state is the thing worth reporting. */
const PAYABLE: PayableRequest = {
  kind: 'payable',
  intent: {
    recipient: 'payvol-demo-recipient::1220be58',
    amount: '1.5000000000',
    instrument: 'DSO::1220be58/Amulet',
    expiry: '2027-01-01T00:00:00Z',
    digest: '2c7385c6de8bb3e52493a1f0c9d4e7b6a8f3d1c05e2b9a74f68c3d21e0a5b7c94',
  },
};

describe('the capability we require is the one the SDK declares', () => {
  it('is the published key, with no prefix of our own', () => {
    expect(REQUIRED_CAPABILITY).toBe(SDK_TRANSFER_KEY);
    expect(REQUIRED_CAPABILITY).not.toContain(':');
  });

  it('is a member of the SDK union, checked by the compiler and again here', () => {
    /* `CapabilityKey` is a type, so it cannot be enumerated at runtime. This
       list is transcribed from `@partylayer/core`, and the point of it is that a
       key we invent fails here as well as at typecheck. */
    const published = [
      'connect',
      'disconnect',
      'restore',
      'signMessage',
      'signTransaction',
      'submitTransaction',
      'ledgerApi',
      'transfer',
      'events',
      'deeplink',
      'popup',
      'injected',
      'remoteSigner',
    ];
    expect(published).toContain(REQUIRED_CAPABILITY);
    expect(published).not.toContain('canton:transfer');
  });

  it('there is ONE constant, and the picker path re-exports it', async () => {
    /* Two constants for one concept is what let a wallet pass the pre-flight
       and then be refused by the sign control under a different name. */
    const { TRANSFER } = await import('./partylayer');
    expect(TRANSFER).toBe(REQUIRED_CAPABILITY);
  });
});

describe('the six states, each reachable', () => {
  it('disconnected offers to connect, and says whose wallet pays', () => {
    const c = payControl({ connection: null, request: PAYABLE, phase: 'idle' });
    expect(c.state).toBe('disconnected');
    expect(c.enabled).toBe(true);
    expect(c.label).toBe('Connect a wallet to pay');
    expect(c.detail).toContain('never holds your key');
  });

  it('capability-missing NAMES the wallet, and says the request is not at fault', () => {
    const c = payControl({ connection: incapable, request: PAYABLE, phase: 'idle' });
    expect(c.state).toBe('capability-missing');
    expect(c.label).toContain('Example Wallet');
    expect(c.detail).toContain('Example Wallet');
    expect(c.detail).toContain('Nothing is wrong with the request');
    expect(c.enabled).toBe(false);
  });

  it('ready can be pressed', () => {
    const c = payControl({ connection: capable, request: PAYABLE, phase: 'idle' });
    expect(c.state).toBe('ready');
    expect(c.enabled).toBe(true);
  });

  it('awaiting-approval points at the wallet, since that is where the payer is', () => {
    const c = payControl({ connection: capable, request: PAYABLE, phase: 'awaiting' });
    expect(c.state).toBe('awaiting-approval');
    expect(c.enabled).toBe(false);
    expect(c.label).toContain('wallet');
  });

  it('settled is terminal and cannot be pressed again', () => {
    const c = payControl({ connection: capable, request: PAYABLE, phase: 'settled' });
    expect(c.state).toBe('settled');
    expect(c.enabled).toBe(false);
  });

  it('failed carries the wallet reason verbatim and can be retried', () => {
    const c = payControl({
      connection: capable,
      request: PAYABLE,
      phase: 'failed',
      failure: 'You rejected the transfer.',
    });
    expect(c.state).toBe('failed');
    expect(c.detail).toBe('You rejected the transfer.');
    expect(c.enabled).toBe(true);
  });

  it('connected, but the request itself cannot be paid, blames the request', () => {
    const c = payControl({
      connection: capable,
      request: { kind: 'refused', reason: 'This request expired on 20 Sep 2026.' },
      phase: 'idle',
    });
    expect(c.state).toBe('connected');
    expect(c.enabled).toBe(false);
    expect(c.detail).toContain('expired');
  });
});

describe('order of precedence', () => {
  it('a finished submission outranks the connection state', () => {
    // Once the payer has approved something, the control reports what happened
    // to it rather than re-deriving whether it could have been offered.
    const c = payControl({
      connection: null,
      request: { kind: 'refused', reason: 'anything' },
      phase: 'settled',
    });
    expect(c.state).toBe('settled');
  });

  it('an unpayable request outranks a missing capability', () => {
    const c = payControl({
      connection: incapable,
      request: { kind: 'refused', reason: 'The signature over this request does not verify.' },
      phase: 'idle',
    });
    expect(c.state).toBe('connected');
  });
});

describe('the one call site, now wired', () => {
  /*
   * `handOver` reaches a wallet, so these assert the part that does NOT need
   * one: what it refuses to send, and how it maps a failure. Connecting and
   * signing need a browser and a real wallet and are listed as unverified.
   */
  /* Every intent below carries a deadline, because ADR-0055 requires one and
     the boundary refuses without it before it reaches anything else. */
  const DEADLINE = '2027-01-01T00:00:00Z';

  it('refuses an intent with no deadline, which is what a wallet refuses', async () => {
    /* Console rejects a transfer with no `executeBefore` rather than inventing
       one. On a real run that surfaced after the payer had committed. The
       boundary refuses it here too: a boundary that trusts its caller is not
       one. */
    const out = await handOver({
      recipient: 'p::1',
      instrument: 'DSO::1220be58/Amulet',
      amount: '1',
      digest: 'x',
    });
    expect(out.kind).toBe('failed');
    expect(out.kind === 'failed' && out.reason).toContain('no expiry');
  });

  it('refuses an instrument it cannot split, rather than guessing an admin', async () => {
    /* A v0.1 instrument is one opaque string and the wallet's intent wants
       { admin, id }. Sending a half-formed instrument would be worse than
       refusing, because the payer would approve something we made up. */
    const out = await handOver({
      recipient: 'payvol-demo-recipient::1220be58',
      instrument: 'Amulet',
      amount: '1.5',
      expiry: DEADLINE,
      digest: 'deadbeef',
    });
    expect(out.kind).toBe('failed');
    expect(out.kind === 'failed' && out.reason).toContain('admin and an id');
  });

  it('refuses a trailing separator too, which would give an empty id', async () => {
    const out = await handOver({
      recipient: 'p::1',
      instrument: 'DSO::1220be58/',
      amount: '1',
      expiry: DEADLINE,
      digest: 'x',
    });
    expect(out.kind).toBe('failed');
  });

  it('NEVER discards what the dependency said', () => {
    /*
     * The regression this pins. Console refused a transfer with a message
     * naming the exact cause, and the old mapper replaced it with a sentence
     * that was wrong about the wallet. An error message from a dependency is
     * evidence.
     */
    const consoleSaid =
      'transfer — Console Wallet requires an explicit deadline; set intent.executeBefore (ISO 8601)';
    const shown = walletFailureReason({
      code: 'CAPABILITY_NOT_SUPPORTED',
      message: consoleSaid,
    });
    expect(shown).toContain(consoleSaid);
    expect(shown, 'the old wording claimed the wallet was incapable').not.toContain(
      'cannot authorise a transfer',
    );
  });

  it('carries the message through for every code it classifies', () => {
    for (const code of [
      'USER_REJECTED',
      'TIMEOUT',
      'CAPABILITY_NOT_SUPPORTED',
      'NETWORK_MISMATCH',
      'INSUFFICIENT_TRAFFIC',
    ]) {
      const shown = walletFailureReason({ code, message: 'the specific thing' });
      expect(shown, `${code} dropped the message`).toContain('the specific thing');
    }
  });

  it('frames with our words and explains with theirs, in that order', () => {
    const shown = walletFailureReason({
      code: 'USER_REJECTED',
      message: 'user cancelled at step 2',
    });
    expect(shown.indexOf('Nothing was sent')).toBeLessThan(shown.indexOf('user cancelled'));
  });

  it('a code we do not classify passes the message through unaltered', () => {
    expect(walletFailureReason({ code: 'SOMETHING_NEW', message: 'exact words' })).toBe(
      'exact words',
    );
    expect(walletFailureReason({ message: 'exact words' })).toBe('exact words');
  });

  it('our words stand alone only when there is no message at all', () => {
    expect(walletFailureReason({ code: 'TIMEOUT' })).toContain('did not answer in time');
    expect(walletFailureReason({ code: 'TIMEOUT' })).not.toContain('It said:');
    expect(walletFailureReason({})).toBe('Your wallet did not complete the transfer.');
  });

  it('says nothing was sent only where that is proven', () => {
    for (const code of ['USER_REJECTED', 'CAPABILITY_NOT_SUPPORTED']) {
      expect(walletFailureReason({ code, message: 'x' })).toContain('Nothing was sent');
    }
    expect(walletFailureReason({ code: 'TIMEOUT', message: 'x' })).not.toContain(
      'Nothing was sent',
    );
  });
});

/*
 * A TIMEOUT IS NOT A FAILURE, AND NOTHING MAY INVITE A SECOND PAYMENT.
 *
 * This file used to require "Nothing was sent" for a timeout, and the control
 * offered "Try again" for every failure. `@partylayer/core` classifies a
 * timeout, a lost connection and an internal error as unknown and says never to
 * resend one, so the old behaviour could have paid twice.
 */
describe('an outcome nobody knows is never offered as a retry', () => {
  it.each(['TIMEOUT', 'TRANSPORT_ERROR', 'INTERNAL_ERROR', 'SUBMISSION_OUTCOME_UNKNOWN'])(
    '%s is unknown, in our words and then the wallet’s',
    (code) => {
      const out = walletFailure({ code, message: 'the specific thing' });
      expect(out.kind).toBe('unknown');
      expect(out.reason).toContain('may still go through');
      expect(out.reason).toContain('the specific thing');
      expect(out.reason).not.toContain('Nothing was sent');
    },
  );

  it.each(['USER_REJECTED', 'NETWORK_MISMATCH', 'POPUP_BLOCKED', 'INVALID_REQUEST'])(
    '%s is proven not sent, so it can be tried again',
    (code) => {
      expect(walletFailure({ code, message: 'x' }).kind).toBe('failed');
    },
  );

  it('an error with no code at all is unknown, not a failure', () => {
    expect(walletFailure(new Error('boom')).kind).toBe('unknown');
    expect(walletFailure(undefined).kind).toBe('unknown');
  });

  it('the control looks, and does not say try again', () => {
    const c = payControl({ connection: capable, request: PAYABLE, phase: 'unknown' });
    expect(c.state).toBe('unknown');
    expect(c.label).toBe('Check status');
    expect(c.detail).toContain('before you pay again');
  });
});

/* ---------------------------------------------------------------------------
 * The vocabulary scan
 * ------------------------------------------------------------------------ */

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(astro|ts)$/.test(entry) && !/\.test\.ts$/.test(entry)) out.push(full);
  }
  return out;
}

const APP_SOURCE = [
  ...walk(join(SRC, 'pages', 'app')),
  ...walk(join(SRC, 'lib', 'app')),
  ...walk(join(SRC, 'components', 'app')),
].filter((f) => existsSync(f));

/** Commentary explaining what the app does NOT hold is not the app holding it. */
function codeOf(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

/**
 * The words that would mean the boundary had been crossed.
 *
 * Deliberately NOT the bare word "signature". A Payvol request may itself carry
 * `signer` and `signature` fields (SPEC.md section 5.2), which is a signature
 * over a REQUEST and is a different object from a signature over a transaction.
 * Banning the word would fire on the spec's own vocabulary and would be the kind
 * of over-broad matcher that gets deleted the first time it is inconvenient.
 */
const FORBIDDEN = [
  /\bpreparedTransaction\b/,
  /\bpreparedTransactionHash\b/,
  /\bhashingSchemeVersion\b/,
  /interactive-submission/,
  /\bexecuteSubmission\b/,
  /\bprivateKey\b/,
  /\bsecretKey\b/,
  /\bseedPhrase\b/,
  /\bmnemonic\b/,
];

/**
 * ONE file is exempt, by name, with its reason, and the exemption is asserted
 * to be exactly this file so it cannot quietly spread.
 *
 * `lib/app/fixtures.ts` reads the CAPTURED prepare and execute responses from
 * the devnet settlement of 2026-08-01 and hands Proof the hash the payer
 * actually signed. That is evidence of a transfer that already happened, read
 * from a committed JSON at build time. It is not transaction material for a
 * live payment: nothing can be signed with it, no endpoint is called to get it,
 * and it never enters the Pay path.
 *
 * The distinction the boundary rule is drawing is between HOLDING material in
 * order to act on it and QUOTING material that is already history. Proof exists
 * to quote it. If a second file ever needs the same exemption, this list stops
 * the build and the question gets asked again rather than answered by whoever
 * is editing at the time.
 */
const EXEMPT = ['lib/app/fixtures.ts'];

describe('the app never holds transaction material', () => {
  it('found app source to scan', () => {
    expect(APP_SOURCE.length).toBeGreaterThan(5);
  });

  it('exempts exactly one file, and it is the fixture reader', () => {
    expect(EXEMPT).toEqual(['lib/app/fixtures.ts']);
    expect(existsSync(join(SRC, 'lib', 'app', 'fixtures.ts'))).toBe(true);
  });

  it('the exempt file quotes a capture and calls nothing', () => {
    /* The reason it is safe is that its matches are imports of committed JSON
       and reads out of them, never a request. If that stops being true the
       exemption is wrong, so it is checked rather than assumed. */
    const src = readFileSync(join(SRC, 'lib', 'app', 'fixtures.ts'), 'utf8');
    const code = codeOf(src);
    for (const line of code.split('\n')) {
      if (!/interactive-submission|preparedTransaction|hashingSchemeVersion/.test(line)) continue;
      const quotesAFixture =
        /^\s*import .* from '.*fixtures\/.*\.json'/.test(line) ||
        /need\(/.test(line) ||
        /file:/.test(line);
      expect(quotesAFixture, `fixtures.ts line is not a capture read: ${line.trim()}`).toBe(true);
    }
  });

  it('the scan can actually fail', () => {
    const planted = 'const h = response.preparedTransactionHash;';
    expect(FORBIDDEN.some((re) => re.test(codeOf(planted)))).toBe(true);
    // and it does not fire on the request signature the spec does define
    const legitimate = 'if (request.signature !== undefined) verifyLater(request.signer);';
    expect(FORBIDDEN.some((re) => re.test(codeOf(legitimate)))).toBe(false);
  });

  it('no app file names a prepared transaction, its hash, or a key', () => {
    const hits: string[] = [];
    for (const file of APP_SOURCE) {
      const rel = relative(SRC, file);
      if (EXEMPT.includes(rel)) continue;
      const code = codeOf(readFileSync(file, 'utf8'));
      for (const re of FORBIDDEN) {
        if (re.test(code)) hits.push(`${rel} matches ${re}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('the intent that crosses the boundary carries no transaction', () => {
    /* Read as source rather than as a type, because a type is erased and the
       thing being asserted is that there is nowhere to put a transaction. */
    const src = readFileSync(join(SRC, 'lib', 'app', 'wallet.ts'), 'utf8');
    const intent = /export interface PaymentIntent \{([\s\S]*?)\n\}/.exec(src);
    expect(intent, 'PaymentIntent is not declared where this test expects it').not.toBeNull();
    const body = intent?.[1] ?? '';
    for (const word of ['transaction', 'hash', 'signature', 'key', 'token']) {
      expect(codeOf(body).toLowerCase(), `PaymentIntent mentions ${word}`).not.toContain(word);
    }
  });
});

/**
 * AN EMPTY BOX IS NOT A VERDICT, AND THIS IS A PROPERTY RATHER THAN AN ORDER.
 *
 * A screen shipped showing "Connect a wallet to pay" and "Cannot be paid. This
 * request did not pass its checks." at the same time, over an empty input. Two
 * answers, both false: nothing had been pasted, so no check had run and no
 * wallet was needed yet.
 *
 * The obvious repair is to order the branches. An ordering is not enough: a
 * later edit can reorder them and still compile, and nothing would fail. So the
 * assertion is on the OUTPUT, across every connection state and both wordings.
 * Reversing the precedence makes these fail no matter how the branches are
 * arranged.
 */
describe('with nothing pasted, neither message applies', () => {
  const EMPTY: PayableRequest = { kind: 'empty' };
  const connections: ReadonlyArray<readonly [string, WalletConnection | null]> = [
    ['no wallet', null],
    ['a wallet that can transfer', capable],
    ['a wallet that cannot', incapable],
  ];

  for (const [label, connection] of connections) {
    it(`says neither "cannot be paid" nor "connect a wallet", with ${label}`, () => {
      const c = payControl({ connection, request: EMPTY, phase: 'idle' });
      const said = `${c.label} ${c.detail}`.toLowerCase();

      /* The request verdict must not appear: no check has run. */
      expect(said).not.toContain('cannot be paid');
      expect(said).not.toContain('did not pass its checks');

      /* The wallet prompt must not appear either: a wallet is not the
         missing thing when the box is empty. */
      expect(said).not.toContain('connect a wallet');
      expect(said).not.toContain('no wallet is connected');

      expect(c.state).toBe('nothing-to-pay');
      expect(c.enabled).toBe(false);
    });
  }

  it('says what IS true: there is nothing to check yet', () => {
    const c = payControl({ connection: null, request: EMPTY, phase: 'idle' });
    expect(c.detail).toContain('nothing to check');
  });

  it('a refused request still says so, so the empty case has not swallowed it', () => {
    const c = payControl({
      connection: capable,
      request: { kind: 'refused', reason: 'This request expired on 20 Sep 2026.' },
      phase: 'idle',
    });
    expect(c.label).toBe('Cannot be paid');
    expect(c.detail).toContain('expired');
  });

  it('a finished submission still outranks an empty box', () => {
    const c = payControl({ connection: capable, request: EMPTY, phase: 'settled' });
    expect(c.state).toBe('settled');
  });
});

/**
 * THE CORRELATION CARRIER IS `memo`, AND THAT IS NOW A SPEC CLAIM.
 *
 * Both call sites sent `meta: { reference }` for as long as they existed, and
 * every wallet that implements `requestTransfer` refused it -- correctly, since
 * the adapters' contract requires rejecting a metadata map they cannot carry
 * rather than dropping keys silently. A live devnet transfer settled where the
 * one string each wallet does carry actually lands:
 * `splice.lfdecentralizedtrust.org/reason`, the key the read side already uses.
 *
 * This is pinned by source scan rather than by calling the wallet, because the
 * value under test is what we HAND to an SDK we do not run here. A scan is the
 * honest instrument for that, and it is written to fail loudly if either call
 * site drifts back -- which is the whole point, since nothing caught the
 * original shape for the life of the file.
 */
describe('the reference travels to a wallet as `memo`', () => {
  const CALL_SITES = [
    join(SRC, 'lib', 'app', 'wallet.ts'),
    join(SRC, 'components', 'app', 'AppConnect.tsx'),
  ];

  it('scans files that exist, so the check cannot pass vacuously', () => {
    for (const file of CALL_SITES) expect(existsSync(file)).toBe(true);
  });

  it('hands the reference over under the `memo` key at every call site', () => {
    const wrong: string[] = [];
    for (const file of CALL_SITES) {
      const text = readFileSync(file, 'utf8');
      /* Only the object literal handed to `requestTransfer`. Prose and comments
         may name the old shape -- ADR-0076 has to be able to describe it. */
      if (/meta:\s*\{\s*reference\s*:/.test(text)) wrong.push(relative(SRC, file));
    }
    expect(wrong).toEqual([]);
  });

  /* The literal is built in ONE place now, `transferArgs`, and both call sites
     hand over what it built. So "every call site sends one" is two checks: the
     builder sends it, and neither call site builds its own. */
  it('the builder sends the reference as `memo`, and nothing when there is none', () => {
    const base = {
      recipient: `alice::1220${'a'.repeat(64)}`,
      instrument:
        'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a/Amulet',
      amount: '1',
      expiry: '2027-01-01T00:00:00Z',
      digest: 'x',
    };
    const withRef = transferArgs({ ...base, reference: 'INV-1' });
    expect(withRef.ok && withRef.args.meta).toEqual({ memo: 'INV-1' });
    const without = transferArgs(base);
    expect(without.ok && 'meta' in without.args).toBe(false);
  });

  it('every call site hands over what the builder built, rather than its own', () => {
    const missing = CALL_SITES.filter(
      (file) => !/requestTransfer\(built\.args\)/.test(readFileSync(file, 'utf8')),
    ).map((file) => relative(SRC, file));
    expect(missing).toEqual([]);
  });
});

/*
 * THE ADMIN A WALLET IS GIVEN IS THE ADMIN THAT WAS CHECKED.
 *
 * Pay split the instrument at its LAST `/` and `validate()` at its FIRST. For
 * `x/<admin>/Amulet` the payer saw the request refused because its admin `x` is
 * not a party, while the code that builds the wallet's intent would have sent
 * the admin `x/<admin>`. Both now go through `transferArgs`, which uses core's
 * `splitInstrument`, the function `validate()` uses.
 */
describe('the instrument is split once, the way validate() splits it', () => {
  const CC = 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a';
  const intent = (instrument: string) => ({
    recipient: `alice::1220${'a'.repeat(64)}`,
    instrument,
    amount: '1',
    /* Far in the future: this test pins the instrument warning alone, and a
       passed expiry adds a second warning on the day it passes. */
    expiry: '2099-01-01T00:00:00Z',
    digest: 'x',
  });

  it('a separator in front of the admin: the wallet gets what validate checked', () => {
    const input = `x/${CC}/Amulet`;
    const built = transferArgs(intent(input));
    expect(built.ok && built.args.instrumentId).toEqual({ admin: 'x', id: `${CC}/Amulet` });
    /* The old split would have handed the wallet this admin. */
    expect(built.ok && built.args.instrumentId.admin).not.toBe(`x/${CC}`);
    /* And validate warns about exactly that admin, which is why Pay refuses. */
    const v = validate({ version: '0.1', type: 'transfer', ...intent(input) });
    expect(v.valid && (v.warnings ?? []).map((w) => w.code)).toEqual([
      'INSTRUMENT_ADMIN_NOT_A_PARTY_ID',
    ]);
  });

  it('a separator inside the id stays in the id', () => {
    const built = transferArgs(intent(`${CC}/Amulet/x`));
    expect(built.ok && built.args.instrumentId).toEqual({ admin: CC, id: 'Amulet/x' });
  });

  it('for any instrument, the admin sent is the admin validate reads, and has no separator', () => {
    fc.assert(
      fc.property(fc.string(), (instrument) => {
        const built = transferArgs(intent(instrument));
        if (!built.ok) return;
        expect(built.args.instrumentId.admin).toBe(splitInstrument(instrument)?.admin);
        expect(built.args.instrumentId.admin).not.toContain('/');
      }),
    );
  });

  it('the live call site uses the builder and splits nothing itself', () => {
    const src = codeOf(readFileSync(join(SRC, 'components', 'app', 'AppConnect.tsx'), 'utf8'));
    expect(src).toContain('transferArgs(request.intent)');
    expect(src).toContain('requestTransfer(built.args)');
    expect(src).not.toMatch(/instrument\.(last)?[iI]ndexOf\('\/'\)/);
  });
});
