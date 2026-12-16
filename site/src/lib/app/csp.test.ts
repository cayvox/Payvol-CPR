/**
 * THE APP'S `connect-src`, CHECKED WHERE IT ACTS: IN THE BUILT PAGES AND IN A BROWSER.
 *
 * The maintainer's decision on PR #216: the registry reader is admitted, and the browser
 * must be held to the registry URLs that were recorded. Three things pin that:
 *
 *  1. Every app page carries the policy, first in <head>, built from the same
 *     value as the URLs the reader fetches.
 *  2. The shipped bundle names no Utility Registry host and no other network's
 *     registrar, and every origin it does name is either admitted by the policy
 *     or listed below as not a connection, with the reason. A new SDK host
 *     fails here rather than being refused silently in a payer's browser.
 *  3. In Chrome, under the built page's own policy, the recorded URL is not
 *     refused, while another registrar on the same host, another network's
 *     registry and an arbitrary origin are.
 *
 * @vitest-environment node
 */
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { WebDriver } from 'selenium-webdriver';

import { CBTC } from './instruments';
import {
  REGISTRY_URLS,
  WALLET_CONNECT_SOURCES,
  WALLET_SOCKET_SOURCES,
  contentSecurityPolicy,
} from './registry-sources';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DIST = join(SITE, 'dist');
const REPO = join(SITE, '..');
const built = existsSync(join(DIST, 'app', 'pay', 'index.html'));

const APP_PAGES = [
  'app/index.html',
  'app/request/index.html',
  'app/pay/index.html',
  'app/verify/index.html',
  'app/match/index.html',
];

const PROVENANCE = JSON.parse(
  readFileSync(
    join(REPO, 'docs', 'research', 'cbtc', 'fixtures', 'registry-2026-10-18', 'provenance.json'),
    'utf8',
  ),
) as { captures: { file: string; url: string }[] };
const OTHER_NETWORK_URLS = PROVENANCE.captures
  .filter((c) => !c.file.startsWith('devnet-'))
  .map((c) => c.url);

/**
 * Origins the bundle names that are not connections, and why each is not.
 * Classified by reading the code around each one in `site/dist/_astro`.
 */
const NOT_A_CONNECTION: Readonly<Record<string, string>> = {
  'http://www.w3.org': 'XML and SVG namespace strings',
  'http://pay.example.com': 'an example in a library message',
  'https://pay.example.com': 'an example in a library message',
  'https://evil.example': 'an example in a library message',
  'https://evil.example.com': 'an example in a library message',
  'https://localforage.github.io': 'a documentation link in an error message',
  'https://mozilla.github.io': 'a documentation link in an error message',
  'https://reactjs.org': 'a documentation link in an error message',
  'https://swagger.io': 'an OpenAPI schema string',
  'https://raw.githubusercontent.com': 'a wallet icon URL, loaded as an image',
  'https://nightly.app': 'an install link, and a wallet website in a map',
  'https://partylayer.xyz': 'documentation links in error messages',
  'https://bron.dev': 'a wallet website in a map',
  'https://cantor8.io': 'a wallet website in a map',
  'https://loop.5n.app': 'a wallet website in a map',
  /* Loop's wallet since @fivenorth/loop-sdk 0.15.0. The SDK opens it with
     window.open (popup or tab) and shows it in its connect QR; it never fetches
     it, frames it or opens a socket to it (0.15.1 dist, read 2026-10-19). A
     window is a navigation, which connect-src does not govern. The test below
     holds that, so this entry cannot quietly become wrong. */
  'https://wallet.devnet.looptech.io': 'Loop wallet, opened as a window (window.open)',
  'https://wallet.testnet.looptech.io': 'Loop wallet, opened as a window (window.open)',
  'https://wallet.looptech.io': 'Loop wallet, opened as a window (window.open)',
  'https://scan.sv.dev.global.canton.network.digitalasset.com':
    'the CC capture’s provenance text, displayed and never fetched',
  /* Read 2026-12-16 in the bundle built on @partylayer/sdk 0.24.1 and
     @partylayer/react 3.6.1 (ADR-0129). */
  'https://wallet-ledger.invalid':
    'PartyLayer’s Walley profile: a base for `new URL(path, base)` that checks a ledger path is relative; `.invalid` never resolves (RFC 6761)',
  'https://json-schema.org': 'a `$schema` string in a JSON Schema generator',
  'http://json-schema.org': 'a `$schema` string in a JSON Schema generator',
  'https://daml.com': 'a JWT audience prefix in a schema description',
  'https://oxlib.sh': 'a documentation link in an error message',
  'https://t.me': 'a Telegram deep-link prefix WalletConnect compares against, a navigation',
  'https://canton.network': 'WalletConnect dApp metadata fallback when there is no window',
  'https://info.send.it': 'Send’s wallet icon, loaded as an image',
  'https://chromewebstore.google.com': 'an extension install link',
  'https://socket.io': 'a documentation link in a Socket.IO error message',
  'https://dashboard.reown.com': 'the WalletConnect setup link the kit shows in development builds',
};

/**
 * CONNECTIONS THE BUNDLE COULD MAKE AND THE POLICY DELIBERATELY REFUSES (ADR-0129).
 *
 * `@partylayer/sdk` 0.24 ships, as chunks loaded on demand, profiles for wallets
 * Payvol does not offer on DevNet. Their hosts are real connections, so they are
 * not "not a connection"; they are left out of `connect-src` on purpose. If the
 * registry ever lists one of these wallets, the browser refuses its traffic
 * until it is read, classified and admitted here, exactly as before this
 * upgrade, when the code was not in the bundle at all.
 *
 * Each entry says where the origin may appear. A test below fails if it shows
 * up anywhere else, so a host cannot move into code that does run.
 */
type Chunk = { name: string; code: string };
const REFUSED_BY_DESIGN: Readonly<
  Record<string, { only: (c: Chunk, all: readonly Chunk[]) => boolean; why: string }>
> = (() => {
  const supanova = {
    only: (c: Chunk) => c.name.startsWith('hosted-supanova.'),
    why: 'Supanova profile: not offered on DevNet',
  };
  const supanovaUtility = {
    only: supanova.only,
    why: 'Supanova profile: a per-network table of Utility API hosts, beside the DSO party ids. Never admitted: ADR-0127 holds the browser to the recorded registry URLs',
  };
  const walletConnect = {
    only: (c: Chunk) => /\bas WalletConnectAdapter\b/.test(c.code),
    why: 'WalletConnect adapter: loaded only by `WalletConnectAdapter.create`, and the kit offers WalletConnect only with a project id, which Payvol does not configure',
  };
  const consoleMobile = {
    only: (c: Chunk, all: readonly Chunk[]) => {
      const importers = all.filter((o) => o.code.includes(`"./${c.name}"`));
      return (
        importers.length > 0 && importers.every((o) => o.name.startsWith('hosted-console-mobile.'))
      );
    },
    why: '`@console-wallet/dapp-sdk` 3.0.0, imported only by the Console mobile profile, which no registry channel lists. Console is offered through `ConsoleAdapter` on 2.2.8, whose hosts are admitted',
  };
  return {
    'https://connect.supanova.app': supanova,
    'https://connect-devnet.supanova.app': supanova,
    'https://api.utilities.digitalasset.com': supanovaUtility,
    'https://api.utilities.digitalasset-staging.com': supanovaUtility,
    'https://api.utilities.digitalasset-dev.com': supanovaUtility,
    'https://rpc.walletconnect.org': walletConnect,
    'wss://relay.walletconnect.org': walletConnect,
    'https://verify.walletconnect.com': walletConnect,
    'https://verify.walletconnect.org': walletConnect,
    'https://echo.walletconnect.com': walletConnect,
    'https://pulse.walletconnect.org': walletConnect,
    'https://wallet-connect.consolewallet.io': consoleMobile,
  };
})();

/**
 * Admitted hosts the bundle no longer names, kept on purpose with the reason.
 * Removing an admitted host is the change that can break a wallet, so it waits
 * for a measurement rather than following a dependency bump.
 */
const ADMITTED_THOUGH_UNNAMED: Readonly<Record<string, string>> = {
  'https://wallet-backend.dev.digik.cantor8.tech':
    '`@cantor8/wallet-connect-sdk` 0.9.0 no longer names it (0.8.0 already did not, ADR-0128). Kept until a Cantor8 run under the policy shows it unused',
  'https://wallet-backend.main.cantor8.tech':
    '`@cantor8/wallet-connect-sdk` 0.9.0 no longer names it (0.8.0 already did not, ADR-0128). Kept until a Cantor8 run under the policy shows it unused',
};

/** Does a CSP host source admit this origin? Exact host, or `*.` for subdomains. */
function admits(source: string, origin: string): boolean {
  const s = new URL(source.replace('*.', 'wildcard.'));
  const o = new URL(origin);
  if (s.protocol !== o.protocol) return false;
  if (source.includes('://*.')) return o.host.endsWith(`.${s.host.slice('wildcard.'.length)}`);
  return s.host === o.host;
}

describe.skipIf(!built)('every app page carries the policy', () => {
  it.each(APP_PAGES)('%s has the connect-src, first in <head>', (page) => {
    const html = readFileSync(join(DIST, page), 'utf8');
    const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html);
    expect(meta?.[1]).toBe(contentSecurityPolicy());
    /* A meta policy governs only what follows it: nothing that can fetch comes first. */
    const head = html.slice(0, html.indexOf('http-equiv="Content-Security-Policy"'));
    expect(head).not.toMatch(/<script|<link[^>]+rel="(?:preload|modulepreload|stylesheet)"/);
  });

  it('admits the registry by exact URL only, never by host', () => {
    const policy = contentSecurityPolicy();
    expect(REGISTRY_URLS.length).toBeGreaterThan(0);
    for (const url of REGISTRY_URLS) expect(policy).toContain(` ${url}`);
    const host = new URL(REGISTRY_URLS[0] as string).origin;
    expect(policy.split(' ')).not.toContain(host);
    expect(policy.split(' ')).not.toContain(`${host}/`);
  });
});

describe.skipIf(!built)('the shipped bundle', () => {
  const chunks: Chunk[] = built
    ? readdirSync(join(DIST, '_astro'))
        .filter((f) => f.endsWith('.js'))
        .map((f) => ({ name: f, code: readFileSync(join(DIST, '_astro', f), 'utf8') }))
    : [];
  const bundles = chunks.map((c) => c.code);

  /*
   * THE UTILITY HOSTS, NARROWED RATHER THAN DROPPED (ADR-0129). Until
   * @partylayer/sdk 0.24 no Utility host was in the bundle at all. Now the
   * Supanova profile carries a table of them. They may sit there and nowhere
   * else, and the policy names the Utility host only inside the recorded
   * registry URLs, never as a bare host: the guarantee ADR-0127 gave, that the
   * browser reaches only those URLs, is the policy's, and it is unchanged.
   */
  const isSupanova = (c: Chunk): boolean => c.name.startsWith('hosted-supanova.');

  it('names no Utility Registry host outside the Supanova profile', () => {
    const utility = /api\.utilities\.digitalasset(?:-dev|-staging)?\.com/;
    const outside = chunks.filter((c) => utility.test(c.code) && !isSupanova(c));
    expect(outside.map((c) => c.name)).toEqual([]);
  });

  it('admits the Utility host only as the recorded registry URLs', () => {
    const utility = /api\.utilities\.digitalasset(?:-dev|-staging)?\.com/;
    const named = contentSecurityPolicy()
      .split(' ')
      .filter((t) => utility.test(t));
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((t) => !REGISTRY_URLS.includes(t))).toEqual([]);
  });

  /*
   * THE SAME NARROWING FOR ANOTHER NETWORK'S REGISTRAR (ADR-0129). The Supanova
   * profile also carries its own MainNet token list, in which cBTC's MainNet
   * admin appears. Payvol's code never reads that chunk's data, and the chunk
   * is loaded only for Supanova, which Payvol does not offer. Anywhere else,
   * the identity reaching the browser is the mixing ADR-0008 forbids.
   */
  it('names no other network’s registrar outside the Supanova profile', () => {
    const outside = chunks
      .filter((c) => !isSupanova(c))
      .map((c) => c.code)
      .join('\n');
    for (const url of OTHER_NETWORK_URLS) {
      const admin = /registrars\/([^/]+)\//.exec(url)?.[1] ?? '';
      expect(admin === '' || !outside.includes(admin), `${admin} reached the browser`).toBe(true);
    }
    const all = bundles.join('\n');
    /* Nor the policy's own list: it is server code. */
    expect(all).not.toContain('allowedApiOrigins against');
  });

  it('every origin it names is admitted or is classified as not a connection', () => {
    const origins = new Set<string>();
    for (const code of bundles) {
      for (const m of code.matchAll(/(?:https?|wss?):\/\/[a-zA-Z0-9.-]+\.[a-z]{2,}/g))
        origins.add(m[0]);
    }
    const sources = [...WALLET_CONNECT_SOURCES, ...WALLET_SOCKET_SOURCES].map((w) => w.source);
    const unclassified = [...origins].filter(
      (o) =>
        !(o in NOT_A_CONNECTION) && !(o in REFUSED_BY_DESIGN) && !sources.some((s) => admits(s, o)),
    );
    expect(origins.size, 'no origins found, so this asserts nothing').toBeGreaterThan(5);
    expect(
      unclassified,
      'An origin in the shipped JavaScript is neither admitted by connect-src nor classified as ' +
        'not a connection. Read the code around it, then add it to WALLET_CONNECT_SOURCES ' +
        '(registry-sources.ts) or NOT_A_CONNECTION (here), with the reason.',
    ).toEqual([]);
  });

  /*
   * A SOCKET'S ADDRESS IS ASSEMBLED, SO A SEARCH FOR `wss://` FINDS NOTHING.
   *
   * Loop builds `${'ws' or 'wss'}://${apiUrl without its scheme}/...`, so the
   * origin test above, which reads literals, passed while Loop's socket was
   * being refused on payvol.xyz (2026-10-19). This finds every place the
   * bundle opens a socket or an event stream, requires each to be one this
   * file knows how to read, and derives the hosts it reaches from the bundle
   * itself.
   */
  const KNOWN_SITES: readonly { kind: string; signature: RegExp; what: string }[] = [
    { kind: 'WebSocket', signature: /loop-connect/, what: 'Loop SDK pairing socket' },
    { kind: 'EventSource', signature: /\/api\/dapp\/events/, what: 'Cauri SDK event stream' },
    /* ADR-0129. Both are in chunks the page loads only for a wallet Payvol does
       not offer, and neither host is admitted: see REFUSED_BY_DESIGN. */
    {
      kind: 'EventSource',
      signature: /\[supanova\]/,
      what: 'Supanova profile event stream (not offered, not admitted)',
    },
    {
      kind: 'EventSource',
      signature: /openSSE\(/,
      what: '`@canton-network` remote RPC client event stream, in the WalletConnect chunk (not offered, not admitted)',
    },
  ];

  it('every socket and event stream the bundle opens is one this test can account for', () => {
    const unknown: string[] = [];
    let sites = 0;
    for (const code of bundles) {
      for (const m of code.matchAll(/new (WebSocket|EventSource)\(/g)) {
        sites += 1;
        const around = code.slice(Math.max(0, (m.index ?? 0) - 3000), (m.index ?? 0) + 200);
        const known = KNOWN_SITES.some((k) => k.kind === m[1] && k.signature.test(around));
        if (!known) unknown.push(`${m[1]} … ${around.slice(-260)}`);
      }
    }
    expect(sites, 'no socket found, so this asserts nothing').toBeGreaterThan(0);
    expect(
      unknown,
      'A socket or event stream ships that this test cannot account for. Read how it builds its ' +
        'address, add its hosts WITH THEIR SCHEME to registry-sources.ts, and add it to KNOWN_SITES.',
    ).toEqual([]);
  });

  it('every Loop network has its wss: entry, because https: does not cover a socket', () => {
    const all = bundles.join('\n');
    /* The template itself, so a change in how Loop builds the address fails here. */
    expect(all).toMatch(/\?"ws":"wss"\}:\/\/\$\{this\.apiUrl\.replace\("https:\/\/",""\)/);
    const hosts = [...new Set([...all.matchAll(/apiUrl="https:\/\/([^"/]+)"/g)].map((m) => m[1]))];
    expect(hosts.length, 'no Loop apiUrl found').toBeGreaterThanOrEqual(3);
    const sockets = WALLET_SOCKET_SOURCES.map((w) => w.source);
    expect(hosts.filter((h) => !sockets.includes(`wss://${h}`))).toEqual([]);
  });

  /*
   * LOOP'S WALLET MOVED DOMAIN, AND AN OLD SDK SENT SIGNING TO THE OLD ONE.
   *
   * loop-sdk 0.15.0 moved the wallet to `wallet.*.looptech.io` and kept
   * `*.cantonloop.com` as `secondaryWalletUrl`; it opens the signing window on
   * the domain the user connected through. PartyLayer's adapter-loop 0.5.0
   * asks for `^0.13.0`, which resolved to 0.13.4, and a CBTC transfer on
   * payvol.xyz failed in the wallet with "Prepared transaction not found"
   * (2026-10-19). The root `pnpm.overrides` forced 0.15.1 until
   * `@partylayer/adapter-loop` 0.5.1 shipped requiring it (PartyLayer#340); the
   * site now requires that adapter. These read what actually shipped.
   */
  it('ships a Loop SDK that knows the new wallet domain', () => {
    const all = bundles.join('\n');
    expect(all).toContain('walletUrl="https://wallet.devnet.looptech.io"');
    expect(all).toContain('secondaryWalletUrl="https://devnet.cantonloop.com"');
  });

  it('only opens Loop’s wallet hosts, and never connects to them', () => {
    const all = bundles.join('\n');
    const walletHosts = [
      ...new Set(
        [...all.matchAll(/(?:secondaryW|w)alletUrl="(https:\/\/[^"]+)"/g)].map(
          (m) => m[1] as string,
        ),
      ),
    ];
    expect(walletHosts.length).toBeGreaterThanOrEqual(6);
    /* No fetch, socket or event stream is handed a wallet URL. */
    expect(all).not.toMatch(/(?:fetch|WebSocket|EventSource)\([^)]{0,160}[wW]alletUrl/);
    /* The SDK's one use of it is opening a window. */
    expect(all).toMatch(/openWallet\(this\.resolveWalletUrl\(\)/);
    const sources = [...WALLET_CONNECT_SOURCES, ...WALLET_SOCKET_SOURCES].map((w) => w.source);
    for (const host of walletHosts.filter((h) => h.includes('looptech.io'))) {
      expect(NOT_A_CONNECTION[host], `${host} is not classified`).toMatch(/window\.open/);
      expect(sources).not.toContain(host);
    }
  });

  it('every Cauri event-stream host is admitted', () => {
    const all = bundles.join('\n');
    const hosts = [
      ...new Set([...all.matchAll(/"(https:\/\/api\.[a-z]+\.cauri\.cc)"/g)].map((m) => m[1])),
    ];
    expect(hosts.length).toBeGreaterThanOrEqual(2);
    const sources = WALLET_CONNECT_SOURCES.map((w) => w.source);
    expect(hosts.filter((h) => !sources.includes(h as string))).toEqual([]);
  });

  it('admits no wallet host the bundle does not name, except by a stated reason', () => {
    const all = bundles.join('\n');
    const stale = WALLET_CONNECT_SOURCES.filter(
      (w) =>
        !w.source.includes('*.') &&
        !all.includes(w.source) &&
        !(w.source in ADMITTED_THOUGH_UNNAMED),
    ).map((w) => w.source);
    expect(stale).toEqual([]);
  });

  it('keeps a stated reason only for hosts that really are no longer named', () => {
    const all = bundles.join('\n');
    const sources = WALLET_CONNECT_SOURCES.map((w) => w.source);
    for (const host of Object.keys(ADMITTED_THOUGH_UNNAMED)) {
      expect(sources, `${host} has a reason but is not admitted`).toContain(host);
      expect(all.includes(host), `${host} is named again: drop its reason`).toBe(false);
    }
  });

  it('refuses each connection it ships for a wallet Payvol does not offer, and only there', () => {
    const sources = [...WALLET_CONNECT_SOURCES, ...WALLET_SOCKET_SOURCES].map((w) => w.source);
    for (const [origin, { only }] of Object.entries(REFUSED_BY_DESIGN)) {
      const holders = chunks.filter((c) => c.code.includes(origin));
      expect(holders.length, `${origin} is no longer shipped: drop its entry`).toBeGreaterThan(0);
      const elsewhere = holders.filter((c) => !only(c, chunks)).map((c) => c.name);
      expect(elsewhere, `${origin} appears outside the chunk it is allowed in`).toEqual([]);
      expect(
        sources.some((s) => admits(s, origin)),
        `${origin} is admitted`,
      ).toBe(false);
    }
  });
});

/* ---------------------------------------------------------------- browser */

let server: Server | null = null;
let origin = '';
let driver: WebDriver | null = null;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

describe.skipIf(!built)('in Chrome, under the page’s own policy', () => {
  beforeAll(async () => {
    server = createServer((req, res) => {
      const url = (req.url ?? '/').split('?')[0] ?? '/';
      const file = extname(url) === '' ? join(DIST, url, 'index.html') : join(DIST, url);
      if (!existsSync(file)) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    origin =
      typeof address === 'object' && address !== null ? `http://127.0.0.1:${address.port}` : '';

    const { Builder } = await import('selenium-webdriver');
    const chrome = (await import('selenium-webdriver/chrome.js')).default;
    const chromedriver = (await import('chromedriver')).default;
    const options = new chrome.Options();
    options.addArguments('--headless=new', '--no-sandbox');
    const binary = process.env['PAYVOL_CHROME_BIN'];
    if (binary !== undefined && binary !== '') options.setChromeBinaryPath(binary);
    driver = await new Builder()
      .forBrowser('chrome')
      .setChromeOptions(options)
      .setChromeService(new chrome.ServiceBuilder(chromedriver.path))
      .build();
  }, 300_000);

  afterAll(async () => {
    if (driver !== null) await driver.quit();
    await new Promise<void>((resolve) =>
      server === null ? resolve() : server.close(() => resolve()),
    );
  });

  it('refuses everything but the recorded registry URLs, and does not refuse those', async () => {
    if (driver === null) throw new Error('no driver');
    await driver.get(`${origin}/app/pay/`);
    const allowed = REGISTRY_URLS[1] as string;
    const sameHostOtherRegistrar = allowed.replace(
      CBTC.source.admin,
      `other::1220${'0'.repeat(64)}`,
    );
    const otherNetwork = OTHER_NETWORK_URLS[0] as string;
    const arbitrary = 'https://example.com/anything';
    const blocked = await driver.executeAsyncScript<string[]>(
      `const done = arguments[arguments.length - 1];
         const urls = arguments[0];
         const seen = [];
         document.addEventListener('securitypolicyviolation', (e) => seen.push(e.blockedURI));
         Promise.all(urls.map((u) => fetch(u, { cache: 'no-store' }).catch(() => null)))
           .then(() => setTimeout(() => done(seen), 300));`,
      [allowed, sameHostOtherRegistrar, otherNetwork, arbitrary],
    );
    const refused = (url: string): boolean =>
      blocked.some((b) => url.startsWith(b) || b.startsWith(url));
    /* The proof that the listener works: three refusals, each named. */
    expect(
      refused(sameHostOtherRegistrar),
      'another registrar on the same host was reachable',
    ).toBe(true);
    expect(refused(otherNetwork), 'another network’s registry was reachable').toBe(true);
    expect(refused(arbitrary), 'an arbitrary origin was reachable').toBe(true);
    /* And the one URL the reader needs is not refused. */
    expect(blocked.filter((b) => allowed.startsWith(b) && b.includes('/registrars/'))).toEqual([]);
    expect(blocked.some((b) => b === allowed)).toBe(false);
  }, 60_000);

  /*
   * THE FAILURE ANIL HIT ON PAYVOL.XYZ, REPRODUCED. With only
   * `https://devnet.cantonloop.com` in the policy, Chrome refused
   * `wss://devnet.cantonloop.com/api/v1/.connect/pair/ws/...`. This opens that
   * socket, and one to each other admitted socket host, under the built page's
   * own policy, and requires that none is refused while an unlisted one is.
   */
  it('opens the wallet sockets, and refuses one that is not listed', async () => {
    if (driver === null) throw new Error('no driver');
    await driver.get(`${origin}/app/pay/`);
    const allowed = WALLET_SOCKET_SOURCES.map(
      (w) => `${w.source}/api/v1/.connect/pair/ws/csp-test`,
    );
    const unlisted = 'wss://example.com/socket';
    const blocked = await driver.executeAsyncScript<string[]>(
      `const done = arguments[arguments.length - 1];
         const seen = [];
         document.addEventListener('securitypolicyviolation', (e) => seen.push(e.blockedURI));
         for (const u of arguments[0]) { try { const ws = new WebSocket(u); ws.onerror = () => {}; setTimeout(() => ws.close(), 200); } catch (e) { seen.push('threw ' + u); } }
         setTimeout(() => done(seen), 500);`,
      [...allowed, unlisted],
    );
    expect(
      blocked.some((b) => unlisted.startsWith(b) || b.includes('example.com')),
      'the listener saw nothing',
    ).toBe(true);
    const refusedListed = blocked.filter((b) => b.includes('cantonloop.com'));
    expect(refusedListed, 'a listed wallet socket was refused').toEqual([]);
  }, 60_000);
});
