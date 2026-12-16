/**
 * WHERE EACH KNOWN INSTRUMENT'S REGISTRY IS READ, AND THE ONE POLICY THAT HOLDS
 * THE BROWSER TO IT. SERVER ONLY.
 *
 * Imported by `AppBase.astro`'s frontmatter and by tests, never by a module
 * that reaches the browser. The reason is the file it reads:
 * `provenance.json` records the cBTC registrar on MainNet, TestNet AND DevNet.
 * Imported by browser code it shipped all three identities to every visitor of
 * a DevNet-only app, which is the mixing ADR-0008 forbids. Here only the DevNet
 * entries are picked out, and the page receives those as data, the same way
 * Request receives its example seed.
 *
 * The same entries make the page's `connect-src`, so the URLs the reader can
 * fetch and the URLs the policy admits cannot drift apart: they are one value.
 */
import captures from '../../../../docs/research/cbtc/fixtures/registry-2026-10-18/provenance.json';
import scan from '../../../../packages/payvol-conformance/fixtures/registry-devnet-scan-cc.json';
import { CANTON_COIN, CBTC } from './instruments';
import type { RegistrySource } from './registry';

type Capture = { file: string; url: string; capturedUtc: string };

const capture = (file: string): Capture => {
  const found = (captures.captures as Capture[]).find((c) => c.file === file);
  if (found === undefined) throw new Error(`registry-sources: no capture record for ${file}.`);
  return found;
};

const CBTC_INFO = capture('devnet-info.json');
const CBTC_LIST = capture('devnet-instruments.json');

/* The URLs must be this registrar's, whatever else the file records. */
for (const c of [CBTC_INFO, CBTC_LIST]) {
  if (!c.url.includes(`/registrars/${CBTC.source.admin}/`)) {
    throw new Error(`registry-sources: ${c.file} was not fetched from the DevNet cBTC registrar.`);
  }
}

/** Per known instrument: when its pinned answer was captured, and where a live one is read. */
export const REGISTRY_SOURCES: Readonly<Record<string, RegistrySource>> = {
  [CANTON_COIN.key]: { capturedUtc: String(scan.provenance.capturedUtc), live: null },
  [CBTC.key]: {
    capturedUtc: CBTC_LIST.capturedUtc,
    live: { infoUrl: CBTC_INFO.url, instrumentsUrl: CBTC_LIST.url },
  },
};

/** Every URL the registry reader may fetch: exact URLs, never a host. */
export const REGISTRY_URLS: readonly string[] = Object.values(REGISTRY_SOURCES).flatMap((s) =>
  s.live === null ? [] : [s.live.infoUrl, s.live.instrumentsUrl],
);

/**
 * THE HOSTS THE WALLET SDKS CONNECT TO, EACH WITH WHERE IT WAS FOUND.
 *
 * A policy that admitted only the registry would also refuse the wallets: the
 * picker fetches PartyLayer's registry and several SDKs call their own backends
 * from this page. These are the hosts the shipped bundle names for that, read
 * off `site/dist/_astro/*.js` on 2026-10-19 and attributed to the package that
 * carries them. `csp.test.ts` re-reads the built bundle on every run, and an
 * origin that is neither here nor in its list of non-connections fails the
 * build, so a new SDK host cannot arrive unclassified.
 *
 * What a static read cannot see is a host an SDK computes at run time. The
 * first wallet run under this policy is the measurement; a `Refused to connect`
 * in the console then is a finding, not a fix to make by widening blindly.
 */
export const WALLET_CONNECT_SOURCES: readonly { source: string; from: string }[] = [
  {
    source: 'https://registry.partylayer.xyz',
    from: '@partylayer/sdk: the wallet registry the picker fetches',
  },
  { source: 'https://cantonloop.com', from: 'Loop SDK: walletUrl and apiUrl, MainNet' },
  { source: 'https://devnet.cantonloop.com', from: 'Loop SDK: walletUrl and apiUrl, DevNet' },
  { source: 'https://testnet.cantonloop.com', from: 'Loop SDK: walletUrl and apiUrl, TestNet' },
  { source: 'https://walley.cc', from: 'Walley provider: its default host' },
  {
    source: 'https://*.walley.cc',
    from: 'Walley provider: the API host is computed at run time against allowedApiOrigins (PartyLayer’s registry names dev.walley.cc and staging.walley.cc)',
  },
  { source: 'https://api.devnet.cauri.cc', from: 'Cauri SDK: API host for devnet.cauri.cc' },
  { source: 'https://api.mainnet.cauri.cc', from: 'Cauri SDK: API host for cauri.cc' },
  { source: 'https://wallet-backend.dev.digik.cantor8.tech', from: 'Cantor8 SDK: backend, DevNet' },
  { source: 'https://wallet-backend.main.cantor8.tech', from: 'Cantor8 SDK: backend, MainNet' },
  { source: 'https://wallet.dev.digik.cantor8.tech', from: 'Cantor8 SDK: wallet, DevNet' },
  { source: 'https://wallet.main.digik.cantor8.tech', from: 'Cantor8 SDK: wallet, MainNet' },
  { source: 'https://wallet.cantor8.tech', from: 'Cantor8 SDK: wallet' },
  {
    source: 'https://consolewallet.io',
    from: 'Console dApp SDK: HTTP client baseURL (wallet-connect QR API)',
  },
  { source: 'https://devnet.ccview.io', from: 'Console dApp SDK: indexer HTTP client baseURL' },
  {
    source: 'https://cantonwallet.com',
    from: 'PartyLayer, Send wallet: returned as an origin by connection code, not only listed as a website',
  },
];

/**
 * THE SOCKETS THE WALLET SDKS OPEN, LISTED BY SCHEME, BECAUSE `https:` DOES NOT COVER THEM.
 *
 * The first version of this file said a CSP `https:` host source also admits
 * `wss:` to the same host. It was written as fact and never checked in a
 * browser, and it is false where it matters: on 2026-10-19 Loop could not
 * connect on payvol.xyz, and Chrome's console said
 * `Connecting to 'wss://devnet.cantonloop.com/api/v1/.connect/pair/ws/...'
 * violates the following Content Security Policy directive: "connect-src ..."`
 * with `https://devnet.cantonloop.com` in the policy. So every socket host is
 * named with its own scheme here.
 *
 * WHERE THEY COME FROM. A socket URL is usually assembled, not written, so a
 * search for `wss://` in the bundle finds nothing. Loop's is
 * `${network === 'local' ? 'ws' : 'wss'}://${apiUrl without its scheme}/api/v1/.connect/pair/ws/...`
 * (`@fivenorth/loop-sdk` 0.13.4 and 0.15.1, `dist/connection.js`), and its `apiUrl` is one
 * of three hosts, by network. `csp.test.ts` derives those hosts from the
 * bundle and fails if any lacks its `wss:` entry here, and fails on any other
 * `new WebSocket(` it cannot account for.
 *
 * Read on 2026-10-19 across the installed wallet SDKs: four construct a socket
 * or an event stream. Two ship in the bundle: Loop's WebSocket (here) and
 * Cauri's EventSource, which is `https:` to `api.*.cauri.cc` and already
 * admitted above. `@canton-network/core-provider-dapp`'s EventSource and
 * `@canton-network/core-asyncapi-client`'s WebSocket are not in the bundle.
 * Loop's `ws://localhost:8080` is its local mode and is not admitted.
 *
 * Loop's WALLET moved to `wallet.*.looptech.io` in loop-sdk 0.15.0; its API and
 * this socket did not. The wallet is opened as a window, which `connect-src`
 * does not govern, so it is not admitted here (`csp.test.ts`, NOT_A_CONNECTION).
 */
export const WALLET_SOCKET_SOURCES: readonly { source: string; from: string }[] = [
  { source: 'wss://cantonloop.com', from: 'Loop SDK: pairing socket on its apiUrl, MainNet' },
  { source: 'wss://devnet.cantonloop.com', from: 'Loop SDK: pairing socket on its apiUrl, DevNet' },
  {
    source: 'wss://testnet.cantonloop.com',
    from: 'Loop SDK: pairing socket on its apiUrl, TestNet',
  },
];

/**
 * The page's `connect-src`.
 *
 * `'self'` for the site's own files. The registry by exact URL: a source
 * expression with a path matches that path only, so another registrar, or
 * another network's, on the same host is refused. The wallet hosts by origin,
 * because their paths are the SDKs' business, and their sockets by origin with
 * their own scheme (above).
 */
export function connectSrc(): string {
  return [
    "'self'",
    ...REGISTRY_URLS,
    ...WALLET_CONNECT_SOURCES.map((w) => w.source),
    ...WALLET_SOCKET_SOURCES.map((w) => w.source),
  ].join(' ');
}

/** The whole policy. One directive: the user asked for `connect-src`, and nothing else is changed. */
export function contentSecurityPolicy(): string {
  return `connect-src ${connectSrc()}`;
}

/** The data the page hands to `registry.ts`, safe to inline in a script element. */
export function registrySourcesJson(): string {
  return JSON.stringify(REGISTRY_SOURCES).replace(/</g, '\\u003c');
}
