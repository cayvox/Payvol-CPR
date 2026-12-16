/**
 * Two things are asserted here, and the second one is the point.
 *
 * 1. `describeRequest` is a faithful ADAPTER, not a reimplementation. Every
 *    derived value it returns is compared against running `@payvol/core` and
 *    `@payvol/qr` directly. If someone ever hand-rolls a digest or a URI inside
 *    the module, this fails.
 *
 * 2. No product page and no product component imports the encoder. That is the
 *    rule that keeps this lane from colliding with the protocol lane, and a
 *    rule that is only written down is a rule that decays. This reads the
 *    imports of every file in the product layer and fails on any of them.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode, sha256, toCanonical, validate } from '@payvol/core';
import type { TransferPayvol } from '@payvol/core';
import { qrPayload } from '@payvol/qr';
import { SAMPLE_CLOCK, describeRequest, parseUri } from './request-shape';
import type { RequestInput } from './request-shape';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const SAMPLE: RequestInput = {
  payee: 'payvol-demo-recipient',
  instrumentAdmin: 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a',
  instrumentId: 'Amulet',
  amount: '1245.40',
  reference: 'INV-2026-0045',
};

describe('describeRequest adapts, and does not reimplement', () => {
  // The same object, built the way the encoder wants it, by hand. If the
  // adapter drifts from this the comparisons below stop meaning anything.
  const byHand: TransferPayvol = {
    version: '0.1',
    type: 'transfer',
    recipient: SAMPLE.payee,
    instrument: `${SAMPLE.instrumentAdmin}/${SAMPLE.instrumentId}`,
    amount: SAMPLE.amount,
    reference: SAMPLE.reference,
  };
  const checked = validate(byHand);
  if (!checked.valid) throw new Error(`the test sample does not validate: ${checked.code}`);

  const shape = describeRequest(SAMPLE);

  it('returns the URI the encoder produces', () => {
    expect(shape.uri).toBe(encode(checked.payvol));
  });

  it('returns the canonical bytes JCS produces', () => {
    expect(shape.canonical).toBe(toCanonical(checked.payvol));
  });

  it('returns the digest of those exact bytes', () => {
    expect(shape.digest).toBe(sha256(toCanonical(checked.payvol)));
    expect(shape.shortDigest).toBe(`${shape.digest.slice(0, 4)}…${shape.digest.slice(-4)}`);
  });

  it('returns the QR payload the qr package produces', () => {
    expect(shape.qr).toBe(qrPayload(checked.payvol));
  });

  it('groups the amount for display without changing the amount', () => {
    expect(shape.amount).toBe('1245.40');
    expect(shape.amountGrouped).toBe('1,245.40');
  });

  it('carries an absent amount as null rather than as an empty string', () => {
    const noAmount = describeRequest({ ...SAMPLE, amount: undefined });
    expect(noAmount.amount).toBeNull();
    expect(noAmount.amountGrouped).toBeNull();
  });

  it('splits the instrument into both parts and keeps the wire form', () => {
    expect(shape.instrument.admin).toBe(SAMPLE.instrumentAdmin);
    expect(shape.instrument.id).toBe('Amulet');
    expect(shape.instrument.wire).toBe(`${SAMPLE.instrumentAdmin}/Amulet`);
    expect(shape.instrument.shortAdmin).toBe('DSO::1220be58…471a');
  });

  it('refuses a request the reference implementation would reject', () => {
    // An amount that is not a clean decimal string is BAD_AMOUNT in the
    // package, so a page can never render it as a valid example.
    expect(() => describeRequest({ ...SAMPLE, amount: '1,245.40' })).toThrow(/BAD_AMOUNT/);
    expect(() => describeRequest({ ...SAMPLE, payee: '' })).toThrow(/MISSING_RECIPIENT/);
  });
});

describe('the product layer does not import the encoder', () => {
  /** Every file under a product directory, at any depth. */
  function walk(dir: string): string[] {
    if (!existsSync(dir)) return [];
    const out: string[] = [];
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) out.push(...walk(full));
      else if (/\.(astro|ts)$/.test(entry)) out.push(full);
    }
    return out;
  }

  /*
   * SCOPE, stated rather than assumed. The rule binds the product layer: the
   * pages under src/pages/products and the shared components under
   * src/components/product.
   *
   * src/lib/product is deliberately NOT in the list. That directory holds
   * request-shape.ts, which is the one file that is supposed to import the
   * encoder; scanning it would fail on the adapter for being an adapter.
   *
   * It does NOT bind the eight landing components (Hero, Rail, Scenarios,
   * HowItWorks, Surface, Institutions, Developers, Anywhere). Five of them
   * import the encoder today and were written before this rule existed. They
   * are ported onto `describeRequest` as each is folded into the template, and
   * this scope widens when the last one is. Widening it now would fail on work
   * that has not happened yet, which would mean deleting the test to make
   * progress, and a test that gets deleted protects nothing.
   */
  const files = [
    ...walk(join(SRC, 'pages', 'products')),
    ...walk(join(SRC, 'components', 'product')),
  ];

  // A verification that cannot fail is worse than none: it reports success.
  it('found product-layer files to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  /*
   * A CODE SAMPLE IS NOT AN IMPORT.
   *
   * The first version of this matched `from '@payvol/core'` anywhere in the
   * file and failed on `pages/products/verify.astro`, whose Get started section
   * shows a reader the line `import { validate } from '@payvol/core';` inside a
   * template literal. That is the page doing its job.
   *
   * So template literals are stripped first, and what remains must be a real
   * import STATEMENT: `import` at the start of a line, `from`, then the
   * specifier. A page cannot hide a real import in a backtick, because a
   * stripped template literal cannot execute either.
   */
  const isRealImport = (source: string): boolean =>
    /^[ \t]*import\b[^\n]*\bfrom\s+['"]@payvol\/(core|qr|conformance)['"]/m.test(
      source.replace(/`(?:\\.|[^`\\])*`/gs, '``'),
    );

  it('tells a code sample apart from an import', () => {
    expect(isRealImport("import { encode } from '@payvol/core';")).toBe(true);
    expect(isRealImport("const s = `import { encode } from '@payvol/core';`;")).toBe(false);
  });

  it('no product page or product component imports @payvol/core or @payvol/qr', () => {
    const offenders: string[] = [];
    for (const file of files) {
      if (isRealImport(readFileSync(file, 'utf8'))) {
        offenders.push(relative(SRC, file));
      }
    }
    expect(
      offenders,
      `these files import the encoder directly; put the read behind ` +
        `src/lib/product/request-shape.ts instead:\n  ${offenders.join('\n  ')}`,
    ).toEqual([]);
  });
});

/*
 * THE SAMPLES DO NOT EXPIRE WITH THE CALENDAR.
 *
 * The how-it-works sample carries `expiry: 2026-09-20T00:00:00Z`, and while it
 * was judged against the build's own clock, `main` stopped building on that day
 * with no change to any file. The clock is moved here, not the dates: the same
 * input has to describe the same request in any year, and a request that was
 * already expired when the samples were written still has to fail.
 */
describe('a product sample is judged at SAMPLE_CLOCK, not at the build', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const dated: RequestInput = { ...SAMPLE, expiry: '2026-09-20T00:00:00Z' };

  it('describes the same request decades after its expiry', () => {
    const then = describeRequest(dated);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2099-01-01T00:00:00Z'));
    const later = describeRequest(dated);
    expect(later.uri).toBe(then.uri);
    expect(later.digest).toBe(then.digest);
  });

  it('still refuses a sample that had already expired at SAMPLE_CLOCK', () => {
    const before = new Date(SAMPLE_CLOCK.getTime() - 1000).toISOString().replace('.000Z', 'Z');
    expect(() => describeRequest({ ...SAMPLE, expiry: before })).toThrow(/EXPIRED/);
  });
});

/* parseUri read the admin up to the LAST `/`; validate() reads it up to the
   FIRST. Both now use core's splitInstrument. */
describe('parseUri reads the admin the way validate() does', () => {
  it('keeps a later separator in the id', () => {
    const uri = encode({ ...byHandOf(SAMPLE), instrument: `${SAMPLE.instrumentAdmin}/Amulet/x` });
    expect(parseUri(uri)).toMatchObject({
      instrumentAdmin: SAMPLE.instrumentAdmin,
      instrumentId: 'Amulet/x',
    });
  });
});

function byHandOf(input: RequestInput): TransferPayvol {
  return {
    version: '0.1',
    type: 'transfer',
    recipient: input.payee,
    instrument: `${input.instrumentAdmin}/${input.instrumentId}`,
  };
}
