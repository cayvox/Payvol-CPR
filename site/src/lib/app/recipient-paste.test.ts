/**
 * The recipient field holds no value to paste into, and Pay refuses a recipient
 * no ledger can resolve.
 *
 * WHAT HAPPENED, on payvol.xyz, on a real attempt. The recipient field carried
 * its instruction as the input's VALUE. Pasting into a field that already holds
 * text inserts at the caret, so a pasted party id landed inside the sentence:
 *
 *   paste the party ywalley-anil::1220c054…ou are asking to pay you
 *
 * Request encoded that and said "encodes cleanly". Pay called it valid and
 * enabled the sign control. The wallet refused at prepare — the furthest
 * possible point from where the mistake was made, and in the wallet's words.
 *
 * Two halves, and either alone still ships the bug: the field must not hold a
 * value to paste into, and the screen that offers to pay must refuse what no
 * ledger can resolve.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '@payvol/core';
import { payRefusal } from './pay';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (...p: string[]): string => readFileSync(join(SRC, ...p), 'utf8');
const codeOf = (s: string): string =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/*
 * The exact string a real paste produced. Not a representative one.
 *
 * THE PARTY ID IS REAL, and it has to be. It is the receiver recorded in
 * `fixtures/wallet-memo-devnet.json`, which is the party this app was actually
 * used against. An invented one would be a fabricated external fact, and
 * `party-ids.test.ts` refuses it: the first draft of this file carried a
 * hand-typed 64-hex fingerprint and that guard caught it, which is the whole
 * reason the guard exists. If you shorten this for readability, shorten the
 * comment instead.
 */
const CORRUPTED =
  'paste the party ywalley-anil::1220c054793a22f7fea2cdda635e3aa13391d429932d62f53d8d824d28dc7107ea87ou are asking to pay you';

describe('the recipient field holds no value to paste into', () => {
  it('the instruction is a placeholder attribute, not a value', () => {
    const field =
      /<textarea\b[^>]*\bname="recipient"[^>]*>/s.exec(
        read('pages', 'app', 'request.astro'),
      )?.[0] ?? '';
    expect(field, 'no recipient field found').not.toBe('');
    /* A textarea's value is its content, so it closes where it opens. */
    expect(read('pages', 'app', 'request.astro')).toContain(`${field}</textarea>`);
    expect(field).toMatch(/placeholder="[^"]*1220[^"]*"/);
    /* It has to FIT at 390, or it is cut mid-word and teaches the shape to
       nobody. The first version ran to 48 characters and rendered as
       "name::1220… — the party you are askir". Measured: 33 characters is 260px
       against 296px of field at 390, so 40 is the ceiling with room to spare. */
    const placeholder = /placeholder="([^"]*)"/.exec(field)?.[1] ?? '';
    expect(placeholder.length, 'too long to render at 390').toBeLessThanOrEqual(40);
  });

  it('nothing writes an instruction into the recipient as a value', () => {
    /* By name AND by sentence: renaming the constant while keeping the behaviour
       would pass a name-only check. */
    const create = codeOf(read('lib', 'app', 'create.ts'));
    expect(create).not.toContain('RECIPIENT_PLACEHOLDER');
    expect(create).not.toContain('paste the party you are asking to pay you');
  });

  it('the example fills the fields that teach a shape, and not the recipient', () => {
    const example =
      /const example = \{[\s\S]*?\n {2,4}\};/.exec(codeOf(read('lib', 'app', 'create.ts')))?.[0] ??
      '';
    expect(example, 'no example block found').not.toBe('');
    for (const k of ['amount', 'reference']) expect(example).toContain(`${k}:`);
    expect(example, 'the example still prefills a recipient').not.toMatch(/\brecipient:/);
  });
});

/*
 * The payload below carries a fixed expiry, so it is judged at a fixed moment:
 * the day this file was written (8075ccb, 2026-09-06). Judged against the wall
 * clock, it went invalid when that expiry passed on 2026-10-06, and these two
 * tests then failed for a reason that has nothing to do with what they check.
 */
const CLOCK = { now: new Date('2026-09-06T00:00:00Z') };

describe('a recipient no ledger can resolve is refused before a wallet sees it', () => {
  const payload = {
    type: 'transfer' as const,
    recipient: CORRUPTED,
    instrument: 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a/Amulet',
    amount: '25.0000000000',
    reference: 'INV-2026-0001',
    expiry: '2026-10-06T17:15:02Z',
  };

  it('validate calls it well formed and warns that it cannot settle', () => {
    const r = validate(payload, CLOCK) as {
      valid: boolean;
      warnings?: { code: string; message: string }[];
    };
    /* Both halves matter: `valid` is why Pay let it through, and the warning is
       what Pay now has to read. */
    expect(r.valid).toBe(true);
    expect(r.warnings?.map((w) => w.code)).toEqual(['RECIPIENT_NOT_A_PARTY_ID']);
    expect(r.warnings?.[0]?.message).toContain('is not a Canton party id, so no wallet can pay it');
    expect(r.warnings?.[0]?.message).toContain(CORRUPTED);
  });

  it('an instrument admin that fails the same rule warns too', () => {
    const r = validate(
      {
        ...payload,
        recipient: `alice::1220${'a'.repeat(64)}`,
        instrument: 'not-a-party/Amulet',
      },
      CLOCK,
    ) as { warnings?: { code: string }[] };
    expect(r.warnings?.map((w) => w.code)).toContain('INSTRUMENT_ADMIN_NOT_A_PARTY_ID');
  });

  it('diagnose carries the warnings instead of dropping them at the first valid', () => {
    const d = codeOf(read('lib', 'app', 'diagnose.ts'));
    expect(d).toContain('settleabilityWarnings');
    expect(d).toMatch(/warnings: settleabilityWarnings\(payvol\)/);
  });

  it("Pay refuses on a settleability warning, with the warning's own sentence", () => {
    /* Called, not scanned: the decision now lives in one pure function. */
    const v = validate(payload, CLOCK);
    const warnings = v.valid ? (v.warnings ?? []) : [];
    expect(warnings.length).toBeGreaterThan(0);
    const reason = payRefusal({ ...payload, version: '0.1' }, { tone: 'pass', warnings });
    /* The package wrote the rule, the example and the qualifier. A paraphrase of
       ours would say something slightly different from what was checked. */
    expect(reason).toBe(warnings[0]?.message);
    const pay = codeOf(read('lib', 'app', 'pay.ts'));
    expect(pay, 'Pay paraphrases the rule instead of quoting it').not.toMatch(
      /return\s*'[^']*not a Canton party id/,
    );
  });

  it('and the chip cannot say valid while the control refuses', () => {
    /* Both read the one decision. The chip used to count errors and warnings
       only, so it said "valid" over a control refusing an expiry-less request. */
    const pay = codeOf(read('lib', 'app', 'pay.ts'));
    expect(pay).toMatch(/const refusal = payRefusal\(payvol, verdict, scale\)/);
    expect(pay).toMatch(/refusal === null \? 'well formed' : 'not payable'/);
    expect(pay).toMatch(
      /if \(refusal !== null\) \{\s*publishRequest\(\{ kind: 'refused', reason: refusal \}\)/,
    );
  });
});

/*
 * THE CAPTURED EXAMPLE, which is where a corrupted value once came from.
 *
 * `exampleRequest` says it is built from the captured settlement "so Create
 * opens on a request that provably existed", and then truncated the receiver at
 * `::`. The gate added above made that visible: pressing "Use the 2026-08-01
 * example" and carrying the result to Pay produced "Cannot be paid".
 */
describe('the 2026-08-01 example is payable as it stands', () => {
  it('carries the settlement receiver whole, fingerprint included', async () => {
    const { exampleRequest, settlement } = await import('./fixtures');
    expect(exampleRequest.recipient).toBe(settlement.receiver);
    expect(exampleRequest.recipient, 'the fingerprint was dropped again').toContain('::');
  });

  it('and the fingerprint is the 68 the rule asks for', async () => {
    const { exampleRequest } = await import('./fixtures');
    const fingerprint = exampleRequest.recipient.split('::')[1] ?? '';
    expect(fingerprint).toMatch(/^1220[0-9a-f]{64}$/);
    expect(fingerprint).toHaveLength(68);
  });

  it('so validate raises no settleability warning on it', async () => {
    const { exampleRequest } = await import('./fixtures');
    const result = validate(exampleRequest as never) as {
      valid: boolean;
      warnings?: { code: string }[];
    };
    expect(result.valid).toBe(true);
    expect((result.warnings ?? []).map((w) => w.code)).not.toContain('RECIPIENT_NOT_A_PARTY_ID');
  });
});
