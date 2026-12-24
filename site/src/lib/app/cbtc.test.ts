/**
 * CBTC IN THE APP, ON DEVNET (ADR-0123).
 *
 * Four things are pinned here, each by what it would look like broken:
 *
 *  - IDENTITY. Admin, id, symbol and decimals equal the committed registry
 *    bodies, and no production source types the admin. The rule that cost
 *    four days for Canton Coin applies to every instrument after it.
 *  - DECIMALS. More fractional digits than the registry gives is refused by
 *    Pay and noted by Verify, and nothing rounds it.
 *  - THE REGISTRY READ. A live answer is used, a failed one never widens what
 *    is allowed, and a change from the capture is shown, not adopted silently.
 *  - THE MARK. BitSafe's file, byte for byte, in both places it lives.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { TransferPayvol } from '@payvol/core';

import { buildArtifact } from './artifact';
import {
  CANTON_COIN,
  CBTC,
  REGISTRY_SOURCE,
  fractionalDigits,
  instrumentString,
  knownInstrument,
  scaleProblem,
  shortParty,
} from './instruments';
import { askingLine, deadlineLine, payRefusal, reviewChecks } from './pay';
import {
  parseReading,
  pinnedReading,
  readRegistry,
  readingLine,
  useRegistrySources,
} from './registry';
import { CBTC_MARK_SHA256, CBTC_MARK_URL } from './cbtc-mark';
import { REGISTRY_SOURCES } from './registry-sources';
import { registryNote } from './verify';

/* What the app layout hands every page, here handed directly: tests have no page. */
useRegistrySources(REGISTRY_SOURCES);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..', '..');
const SITE_SRC = join(HERE, '..', '..');
const CAPTURES = join(REPO, 'docs', 'research', 'cbtc', 'fixtures', 'registry-2026-10-18');

const json = (file: string): unknown => JSON.parse(readFileSync(join(CAPTURES, file), 'utf8'));
const info = json('devnet-info.json') as { adminId: string };
const list = json('devnet-instruments.json') as {
  instruments: { id: string; symbol: string; decimals: number }[];
};

const REQUEST: TransferPayvol = {
  version: '0.1',
  type: 'transfer',
  recipient: `merchant::1220${'5e'.repeat(32)}`,
  instrument: instrumentString(CBTC.source),
  amount: '0.0150000000',
  reference: 'INV-2026-0042',
  expiry: '2027-01-01T00:00:00Z',
};
const CLEAN = { tone: 'pass' as const, warnings: [] };
const NOW = new Date('2026-10-19T06:00:00Z');

describe('the CBTC identity is the registry’s', () => {
  it('equals the DevNet registrar’s own answer', () => {
    expect(CBTC.source.admin).toBe(info.adminId);
    expect(CBTC.source.id).toBe(list.instruments[0]?.id);
    expect(CBTC.symbol).toBe(list.instruments[0]?.symbol);
    expect(CBTC.decimals).toBe(list.instruments[0]?.decimals);
    expect(CBTC.source.network).toBe('DevNet');
  });

  it('refreshes from the exact URLs the capture came from', () => {
    const provenance = json('provenance.json') as { captures: { file: string; url: string }[] };
    const url = (file: string): string | undefined =>
      provenance.captures.find((c) => c.file === file)?.url;
    const live = REGISTRY_SOURCES[CBTC.key]?.live;
    expect(live?.infoUrl).toBe(url('devnet-info.json'));
    expect(live?.instrumentsUrl).toBe(url('devnet-instruments.json'));
    /* DevNet's registrar, never another network's (ADR-0008). */
    expect(live?.instrumentsUrl).toContain(`/registrars/${info.adminId}/`);
    expect(REGISTRY_SOURCES[CANTON_COIN.key]?.live).toBeNull();
  });

  it('is displayed as ADR-0123 decided: CBTC, by BitSafe', () => {
    expect(CBTC.symbol).toBe('CBTC');
    expect(CBTC.subtitle).toBe('by BitSafe');
  });

  it('no production source types the CBTC admin', () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|astro)$/.test(entry) && !entry.includes('.test.')) {
          if (readFileSync(full, 'utf8').includes(CBTC.source.admin)) offenders.push(entry);
        }
      }
    };
    walk(SITE_SRC);
    expect(offenders).toEqual([]);
  });

  it('picking CBTC and pasting its full string encode the same bytes', async () => {
    const picked = await buildArtifact({ ...REQUEST, instrument: instrumentString(CBTC.source) });
    const pasted = await buildArtifact({ ...REQUEST, instrument: `${info.adminId}/CBTC` });
    expect(picked.canonical.length).toBeGreaterThan(20);
    expect(picked.canonical).toBe(pasted.canonical);
    expect(picked.canonical).not.toContain('BitSafe');
  });
});

describe('a request names a known instrument only exactly', () => {
  it('finds both known instruments by their full admin/id', () => {
    expect(knownInstrument(instrumentString(CBTC.source))?.key).toBe('cbtc');
    expect(knownInstrument(instrumentString(REGISTRY_SOURCE))?.key).toBe('cc');
  });

  it('CBTC under another admin is not CBTC', () => {
    expect(knownInstrument(`other::1220${'b'.repeat(64)}/CBTC`)).toBeNull();
  });

  it('the MainNet registrar is not the DevNet one', () => {
    const mainnet = json('mainnet-info.json') as { adminId: string };
    expect(mainnet.adminId).not.toBe(info.adminId);
    expect(knownInstrument(`${mainnet.adminId}/CBTC`)).toBeNull();
  });

  it('the right admin with another id is not CBTC either', () => {
    expect(knownInstrument(`${info.adminId}/Amulet`)).toBeNull();
    expect(knownInstrument('no-slash-at-all')).toBeNull();
  });
});

describe('decimal places come from the registry, and nothing rounds', () => {
  it('counts fractional digits on the string', () => {
    expect(fractionalDigits('1')).toBe(0);
    expect(fractionalDigits('0.0150000000')).toBe(10);
    expect(fractionalDigits('0.01500000001')).toBe(11);
  });

  it('accepts up to the registry’s decimals and refuses one more', () => {
    expect(scaleProblem('0.0150000000', 10, 'CBTC')).toBeNull();
    const problem = scaleProblem('0.01500000001', 10, 'CBTC');
    expect(problem).toContain('11 decimal places');
    expect(problem).toContain('gives CBTC 10');
    expect(problem).toContain('not rounded');
  });

  it('Pay refuses the amount, and the refusal names the reason', () => {
    const over = { ...REQUEST, amount: '0.01500000001' };
    const scale = scaleProblem(over.amount, CBTC.decimals, CBTC.symbol);
    expect(payRefusal(REQUEST, CLEAN, null)).toBeNull();
    expect(payRefusal(over, CLEAN, scale)).toMatch(
      /cannot be paid in this instrument: .*11 decimal/,
    );
  });

  it('a failing check outranks it, and it outranks the missing deadline', () => {
    const { expiry: _e, ...noExpiry } = { ...REQUEST, amount: '0.01500000001' };
    void _e;
    const scale = 'too many';
    expect(payRefusal(noExpiry, { tone: 'error', warnings: [] }, scale)).toMatch(
      /does not pass its checks/,
    );
    expect(payRefusal(noExpiry, CLEAN, scale)).toMatch(/too many/);
  });

  it('Verify notes it from the pinned capture and says whose check it is', () => {
    const note = registryNote({ ...REQUEST, amount: '0.01500000001' });
    expect(note).toContain('11 decimal places');
    expect(note).toContain(
      'committed registry capture of 2026-10-18; this screen reads nothing live',
    );
    expect(note).not.toContain('live read answers');
    expect(note).toContain('@payvol/core accepts it');
    expect(registryNote(REQUEST)).toBeNull();
    /* An instrument the app does not know gets no note: no check was made. */
    expect(
      registryNote({
        ...REQUEST,
        instrument: `x::1220${'c'.repeat(64)}/Y`,
        amount: '1.' + '1'.repeat(30),
      }),
    ).toBeNull();
  });
});

describe('the registry read', () => {
  const ok = (body: unknown): Response =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  const fetchWith =
    (infoBody: unknown, listBody: unknown, status = 200) =>
    (url: string): Promise<Response> =>
      Promise.resolve(
        status !== 200
          ? new Response('', { status })
          : ok(url.endsWith('/info') ? infoBody : listBody),
      );
  const at = (): Date => new Date('2026-10-19T06:42:00Z');

  it('uses a live answer, and says when it was read', async () => {
    const reading = await readRegistry(CBTC, fetchWith(info, list), at);
    expect(reading.from).toBe('live');
    expect(reading.decimals).toBe(10);
    expect(reading.changed).toEqual([]);
    expect(readingLine(CBTC, reading)).toBe(
      'read from the registry by your browser at 2026-10-19 06:42 UTC',
    );
  });

  it('shows a change in decimals or admin rather than adopting it silently', () => {
    const changed = parseReading(
      CBTC,
      { adminId: `cbtc-network::1220${'d'.repeat(64)}` },
      { instruments: [{ id: 'CBTC', decimals: 8 }] },
      '2026-10-19T06:42:00Z',
    );
    expect('decimals' in changed && changed.decimals).toBe(8);
    expect('changed' in changed && changed.changed.join(' | ')).toMatch(
      /different admin.*\| decimals changed from 10 to 8/,
    );
  });

  it('treats a malformed body as a failed read, not a default', () => {
    expect(parseReading(CBTC, {}, list, 'x')).toEqual({
      failure: 'the registry info carried no admin',
    });
    expect(parseReading(CBTC, info, {}, 'x')).toEqual({
      failure: 'the registry listed no instruments',
    });
    expect(
      parseReading(CBTC, info, { instruments: [{ id: 'OTHER', decimals: 2 }] }, 'x'),
    ).toMatchObject({
      failure: expect.stringContaining('no longer lists CBTC'),
    });
    expect(
      parseReading(CBTC, info, { instruments: [{ id: 'CBTC', decimals: 2.5 }] }, 'x'),
    ).toMatchObject({
      failure: expect.stringContaining('no whole number'),
    });
  });

  it('a failed read keeps the last good answer and says it failed', async () => {
    const live = await readRegistry(
      CBTC,
      fetchWith(info, { instruments: [{ id: 'CBTC', decimals: 9 }] }),
      at,
    );
    expect(live.decimals).toBe(9);
    const failed = await readRegistry(CBTC, fetchWith(info, list, 503), at);
    expect(failed.decimals).toBe(9);
    expect(failed.failure).toContain('HTTP 503');
    expect(readingLine(CBTC, failed)).toContain('the latest live read failed');
    /* Put the module's last good answer back to the capture's for the tests after. */
    await readRegistry(CBTC, fetchWith(info, list), at);
  });

  it('Canton Coin is pinned and never read live', async () => {
    let called = false;
    const reading = await readRegistry(CANTON_COIN, () => {
      called = true;
      return Promise.reject(new Error('should not fetch'));
    });
    expect(called).toBe(false);
    expect(reading).toEqual(pinnedReading(CANTON_COIN));
    expect(readingLine(CANTON_COIN, reading)).toBe(
      'from the committed registry capture of 2026-07-29',
    );
  });
});

describe('the review a payer reads before signing', () => {
  it('states the deadline as a UTC time first, then how far off it is', () => {
    expect(deadlineLine('2026-10-22T06:45:12Z', NOW)).toBe('22 October 2026, 06:45 UTC, in 3 days');
    expect(deadlineLine(undefined, NOW)).toBe('no deadline, so it cannot be paid');
  });

  it('lists every check for a payable CBTC request as passed', () => {
    const checks = reviewChecks(REQUEST, CLEAN, CBTC, pinnedReading(CBTC), NOW);
    expect(checks.map((c) => c.tone)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(checks[1]?.text).toBe('The registrar is the one the DevNet registry names for CBTC.');
    expect(checks[2]?.text).toBe('The amount uses 10 decimal places; CBTC takes up to 10.');
  });

  it('marks the decimals check failed for one place too many', () => {
    const checks = reviewChecks(
      { ...REQUEST, amount: '0.01500000001' },
      CLEAN,
      CBTC,
      pinnedReading(CBTC),
      NOW,
    );
    expect(checks.find((c) => c.tone === 'err')?.text).toContain('11 decimal places');
  });

  it('says it did not check an instrument it does not know, rather than passing it', () => {
    const unknown = { ...REQUEST, instrument: `x::1220${'c'.repeat(64)}/Y` };
    const checks = reviewChecks(unknown, CLEAN, null, null, NOW);
    expect(checks.map((c) => c.tone)).toEqual(['ok', 'none', 'ok']);
    expect(checks[1]?.text).toMatch(/not checked here/);
  });

  it('shortens a registrar for its row and keeps the multihash prefix out of the count', () => {
    expect(shortParty(CBTC.source.admin)).toBe(
      `${CBTC.source.admin.split('::')[0]}::${CBTC.source.admin.split('::')[1]?.slice(0, 12)}…${CBTC.source.admin.slice(-8)}`,
    );
    expect(shortParty('short::1220ab')).toBe('short::1220ab');
  });
});

describe('the requester’s name is shown as their claim, not as a fact', () => {
  it('is quoted, never stated', () => {
    expect(askingLine('Example Merchant')).toBe('“Example Merchant”');
    expect(askingLine('Example Merchant')).not.toMatch(/is asking to be paid/);
    expect(askingLine(undefined)).toBe('A requester who gave no name');
  });

  it('heads the checks with a warning that nothing verifies it', () => {
    const checks = reviewChecks(
      { ...REQUEST, label: 'Payvol Support' },
      CLEAN,
      CBTC,
      pinnedReading(CBTC),
      NOW,
    );
    expect(checks[0]).toEqual({
      tone: 'warn',
      text: '“Payvol Support” is a name the requester typed. Nobody has checked it. The party id under Paid to is who receives the money.',
    });
  });

  it('the Pay page marks it unverified beside it, and the chip says what it checked', () => {
    const page = readFileSync(join(SITE_SRC, 'pages', 'app', 'pay.astro'), 'utf8');
    expect(page).toMatch(/data-pay="who-tag"[\s\S]{0,400}name not verified/);
    const pay = readFileSync(join(HERE, 'pay.ts'), 'utf8');
    expect(pay).toContain("'well formed' : 'not payable'");
  });
});

describe.skipIf(!existsSync(join(REPO, 'site', 'dist', 'app', 'pay', 'index.html')))(
  'the network is written one way on every app screen',
  () => {
    it.each([
      'app/index.html',
      'app/request/index.html',
      'app/pay/index.html',
      'app/verify/index.html',
      'app/match/index.html',
    ])('%s shows DevNet, never devnet', (page) => {
      const html = readFileSync(join(REPO, 'site', 'dist', page), 'utf8');
      const visible = html
        .replace(/<script[\s\S]*?<\/script>/g, ' ')
        .replace(/<style[\s\S]*?<\/style>/g, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<[^>]+>/g, ' ');
      expect(visible).toContain('DevNet');
      expect(visible).not.toMatch(/(?<![./-])\bdevnet\b(?![.-])/);
    });
  },
);

describe('BitSafe’s mark is loaded from their brand kit, not shipped', () => {
  /* BitSafe's permission covers using the mark, not redistributing the file, so
     the repository holds no copy and the pages load it from the URL BitSafe's
     brand kit links to. What is held here is the record of which file that is. */
  const README = readFileSync(join(REPO, 'brand', 'assets', 'README.md'), 'utf8');
  const NOTICES = readFileSync(join(REPO, 'THIRD-PARTY-ASSETS.md'), 'utf8');

  it('the repository holds no copy of the file', () => {
    expect(existsSync(join(REPO, 'brand', 'assets', 'cbtc.svg'))).toBe(false);
    expect(existsSync(join(REPO, 'site', 'src', 'assets', 'cbtc.svg'))).toBe(false);
  });

  it('the URL is on HTTPS and the recorded hash is a SHA-256', () => {
    expect(new URL(CBTC_MARK_URL).protocol).toBe('https:');
    expect(CBTC_MARK_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('cbtc-mark.ts names that one origin and no other', () => {
    /* `fixture-mode.test.ts` admits this file by name from its no-origin rule,
       so this is what keeps the admission narrow. */
    const code = readFileSync(join(REPO, 'site', 'src', 'lib', 'app', 'cbtc-mark.ts'), 'utf8');
    const origins = new Set([...code.matchAll(/https?:\/\/[^/\s'"`)]+/g)].map((m) => m[0]));
    expect([...origins].sort()).toEqual([
      'https://bitsafe.finance',
      'https://framerusercontent.com',
    ]);
  });

  it.each([
    ['brand/assets/README.md', README],
    ['THIRD-PARTY-ASSETS.md', NOTICES],
  ])('%s records the same URL and hash the pages use', (_name, text) => {
    expect(text).toContain(CBTC_MARK_URL);
    expect(text).toContain(CBTC_MARK_SHA256);
  });

  it.each([['site/src/pages/app/pay.astro'], ['site/src/components/app/AssetPicker.astro']])(
    '%s takes the mark from cbtc-mark.ts and sends no referrer for it',
    (path) => {
      const page = readFileSync(join(REPO, path), 'utf8');
      expect(page).toContain("from '../../lib/app/cbtc-mark'");
      expect(page).not.toMatch(/assets\/cbtc\.svg/);
      expect(page).toContain('referrerpolicy="no-referrer"');
    },
  );
});
