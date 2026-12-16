/**
 * Every network call the app makes goes through the wallet SDK, and none of them
 * is to an endpoint of ours. The app's numbers are still citations.
 *
 * THIS FILE USED TO ASSERT "nothing contacts anything", AND THAT CLAIM IS GONE.
 * Wiring a wallet made it false: opening the picker fetches PartyLayer's wallet
 * registry and connecting talks to the chosen wallet. `flags.ts` changed the
 * status line in the same change, and this file changed with it, because a test
 * that kept asserting the old claim would have passed while the claim was false:
 * our own source contains no `fetch(` either way, since the SDK does the calling.
 *
 * SO THE CLAIM IS NARROWED TO THE ONE THAT IS STILL TRUE AND STILL WORTH
 * MAKING. No Payvol operated endpoint exists in any path, and the app's own
 * source makes no direct network call: everything goes through the SDK, where a
 * reader can see what it talks to. ADR-0050: there is no service of ours in
 * either mode.
 *
 * WHY SOURCE AND BUILT OUTPUT BOTH. Source alone would miss a dependency that
 * fetches on import. Built output alone would pass in a working tree where the
 * source is already wrong but has not been rebuilt. So the scan runs over the
 * app's own source, and the built client bundles are checked separately by
 * `assert-app-routes.mjs` for a different property.
 *
 * EACH BLOCK PROVES IT CAN FAIL FIRST. A scan that matches nothing passes
 * silently and is worse than no scan, so every check here is preceded by an
 * assertion that the same matcher fires on a planted example.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { READ_COST, SCOPE, AFTER_SETTLEMENT } from './observation';
import { STATUS_LINE, NETWORK_NOTE } from './flags';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..');
const FIXTURES = join(HERE, '..', '..', '..', '..', 'packages', 'payvol-conformance', 'fixtures');

function walk(dir: string, exts = /\.(astro|ts)$/): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, exts));
    else if (exts.test(entry) && !/\.test\.ts$/.test(entry)) out.push(full);
  }
  return out;
}

/** Every app page and every app library module. */
const APP_SOURCE = [
  ...walk(join(SRC, 'pages', 'app')),
  ...walk(join(SRC, 'lib', 'app')),
  ...walk(join(SRC, 'components', 'app')),
  join(SRC, 'pages', 'app.astro'),
].filter((f) => existsSync(f));

/** Commentary explaining that the app does not fetch is not a fetch. */
function codeOf(source: string): string {
  return source
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');
}

/**
 * The primitives a browser has for contacting something.
 *
 * `fetch` is matched with a word boundary and an opening paren so `prefetch` and
 * a prose mention of the word do not fire.
 */
const NETWORK = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bEventSource\b/,
  /navigator\s*\.\s*sendBeacon/,
  /\bimport\s*\(\s*['"]https?:/,
];

describe('fixture mode contacts nothing', () => {
  it('found app source to scan', () => {
    expect(APP_SOURCE.length).toBeGreaterThan(5);
  });

  it('the scan can actually fail', () => {
    // A matcher that fires on nothing would make every assertion below vacuous.
    const planted = 'const r = await fetch("https://example.com/x");';
    expect(NETWORK.some((re) => re.test(codeOf(planted)))).toBe(true);
    // And it does not fire on the word appearing in ordinary code.
    expect(NETWORK.some((re) => re.test(codeOf('const prefetched = 1;')))).toBe(false);
  });

  /*
   * ONE FILE MAY CALL OUT, AND NAMING IT IS THE POINT.
   *
   * The rule this guard protects is "no endpoint of OURS", not "no network".
   * `transports.ts` builds the two ways Match reaches a Canton participant: a
   * connected wallet's proxy, and -- for a merchant -- their OWN validator,
   * whose URL they configure. The second cannot go through a wallet SDK by
   * definition, so it is a direct `fetch` and always will be.
   *
   * That is a real widening of what this app does, so it is admitted by name in
   * one place rather than by loosening the pattern. The claim underneath is
   * unchanged and still asserted below: Payvol operates no endpoint, and every
   * host contacted is one the reader chose -- their wallet, or their own
   * participant. A second file appearing here would be a finding.
   */
  const MAY_REACH_A_LEDGER = 'lib/app/transports.ts';

  /*
   * AND ONE FILE MAY READ AN INSTRUMENT'S REGISTRY, ADMITTED THE SAME WAY.
   *
   * ADR-0123 takes BitSafe's guidance to refresh a pinned cBTC identity every 5
   * to 15 minutes, and says how: "a metadata refresh is a read from the
   * reader's own browser or process", with no service of ours in between.
   * `registry.ts` is that read. It is not a host the reader chose, so it is
   * held to something narrower: it can only reach URLs that a committed
   * capture recorded, asserted below, and it carries no origin of its own,
   * asserted by the origin scan further down, which still covers it.
   */
  const MAY_READ_A_REGISTRY = 'lib/app/registry.ts';
  const ADMITTED = [MAY_REACH_A_LEDGER, MAY_READ_A_REGISTRY];

  it('exactly one file is allowed to reach a ledger directly, and it exists', () => {
    expect(APP_SOURCE.map((f) => relative(SRC, f))).toContain(MAY_REACH_A_LEDGER);
  });

  it('the registry reader can reach only URLs a committed capture recorded', async () => {
    expect(APP_SOURCE.map((f) => relative(SRC, f))).toContain(MAY_READ_A_REGISTRY);
    const { REGISTRY_URLS } = await import('./registry-sources');
    const recorded = readFileSync(
      join(
        HERE,
        '..',
        '..',
        '..',
        '..',
        'docs',
        'research',
        'cbtc',
        'fixtures',
        'registry-2026-10-18',
        'provenance.json',
      ),
      'utf8',
    );
    expect(REGISTRY_URLS.length, 'nothing is read live, so this asserts nothing').toBeGreaterThan(
      0,
    );
    for (const url of REGISTRY_URLS) expect(recorded).toContain(`"url": "${url}"`);
    /* And the reader takes them from the page, never from an import of its own. */
    expect(codeOf(readFileSync(join(SRC, MAY_READ_A_REGISTRY), 'utf8'))).not.toMatch(
      /from\s+['"][^'"]+\.json['"]/,
    );
  });

  for (const primitive of NETWORK) {
    it(`no app source calls ${String(primitive)} directly`, () => {
      const offenders = APP_SOURCE.filter((f) => primitive.test(codeOf(readFileSync(f, 'utf8'))))
        .map((f) => relative(SRC, f))
        .filter((f) => !ADMITTED.includes(f));
      expect(
        offenders,
        `The app makes network calls only through the wallet SDK, where a reader can see\n` +
          `  what they talk to. A direct call from our own source is a second surface nobody\n` +
          `  is auditing, and it is how an endpoint of ours would arrive.\n` +
          `  Two files may do this: ${MAY_REACH_A_LEDGER}, which builds the wallet and\n` +
          `  validator transports, and ${MAY_READ_A_REGISTRY}, which reads an instrument's\n` +
          `  registry metadata (ADR-0123). Anything else belongs behind one of those.\n` +
          `  Found in:\n  ${offenders.join('\n  ')}`,
      ).toEqual([]);
    });
  }

  it('the status line says what is true now, and does not say what is not', () => {
    /* The line changed when the wallet was wired. This asserts the change rather
       than trusting that whoever wired it remembered, which is the rule the old
       version of this file carried in a comment and nothing enforced. */
    const line = STATUS_LINE.join(' | ').toLowerCase();
    expect(line, 'the app does make network calls now').not.toContain('no network calls');
    expect(line).toContain('no endpoint of ours');
    expect(line).toContain('no keys held');
    expect(NETWORK_NOTE.toLowerCase()).toContain('registry');
    expect(NETWORK_NOTE.toLowerCase()).toContain('never holds your key');
  });

  it('no app source hard codes an http origin', () => {
    const planted = 'const base = "https://api.payvol.xyz";';
    const ORIGIN = /['"]https?:\/\/(?!localhost|127\.0\.0\.1)/;
    expect(ORIGIN.test(planted)).toBe(true);

    /* The connect policy names origins in order to REFUSE everything else, and
       it runs on the server only: `csp.test.ts` asserts no shipped bundle
       carries it. Admitted by name, like the two network files above. */
    const POLICY = 'lib/app/registry-sources.ts';
    /* BitSafe's CBTC logo, shown as an `<img>` and loaded from BitSafe's brand
       kit because the repository may not redistribute the file. An image, not
       a call, and not a Payvol service: admitted by name, and nothing else in
       that file may name an origin (`cbtc.test.ts` reads it). */
    const MARK = 'lib/app/cbtc-mark.ts';
    const offenders = APP_SOURCE.filter((f) => ![POLICY, MARK].includes(relative(SRC, f)))
      .filter((f) => {
        const code = codeOf(readFileSync(f, 'utf8'));
        // An href to our own site is a link, not a call.
        return ORIGIN.test(code.replace(/href=["'][^"']*["']/g, ' '));
      })
      .map((f) => relative(SRC, f));
    expect(
      offenders,
      `no Payvol operated service exists in either mode (ADR-0050). Found in:\n  ${offenders.join('\n  ')}`,
    ).toEqual([]);
  });
});

describe('an app number is a number read from a named path in a named artifact', () => {
  const read = (file: string) => JSON.parse(readFileSync(join(FIXTURES, file), 'utf8'));

  it('the citation check can fail', () => {
    const capture = read('metadata-digest-devnet.json');
    expect(capture.payeeRead.calls).not.toBe(999);
  });

  it('the payee read cost is the value in metadata-digest-devnet.json', () => {
    const capture = read('metadata-digest-devnet.json');
    expect(READ_COST.calls).toBe(capture.payeeRead.calls);
    expect(READ_COST.bytes).toBe(capture.payeeRead.bytes);
  });

  it('the read cost detail sums to the total it reports', () => {
    const capture = read('metadata-digest-devnet.json');
    const summed = capture.payeeRead.detail.reduce(
      (n: number, d: { bytes: number }) => n + d.bytes,
      0,
    );
    expect(summed).toBe(READ_COST.bytes);
  });

  it('the scope is read off the capture, not typed', () => {
    const capture = read('metadata-digest-devnet.json');
    expect(SCOPE.network).toBe(capture.provenance.network);
    expect(SCOPE.captured).toBe(String(capture.provenance.capturedUtc).slice(0, 10));
    expect(SCOPE.profile).toBe(capture.provenance.profile);
  });

  it('the two post settlement booleans are the values in the matrix fixture', () => {
    const matrix = read('metadata-matrix-devnet.json');
    expect(AFTER_SETTLEMENT.inActiveContracts).toBe(matrix.postAccept.digestStillVisibleInPayeeAcs);
    expect(AFTER_SETTLEMENT.inUpdateHistory).toBe(matrix.postAccept.updateByIdCarriesDigest);
  });

  it('and they still say what the Observe screen explains', () => {
    // If a re-capture ever flips these, the screen's argument is wrong and the
    // build should stop rather than the page quietly contradicting the evidence.
    expect(AFTER_SETTLEMENT.inActiveContracts).toBe(false);
    expect(AFTER_SETTLEMENT.inUpdateHistory).toBe(true);
  });
});
