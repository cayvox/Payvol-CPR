/**
 * WHERE THE INSTRUMENT ADMIN COMES FROM, AND WHY IT IS NEVER TYPED.
 *
 * A truncated admin cost this project four days in one week: the value looked
 * plausible, the server answered "insufficient balance" on a party holding 30
 * CC, and the search went to balances and networks while the defect sat unread
 * in the request body (ADR-0071). The lesson was not "be careful". It was that a
 * live network value has no business being a literal anywhere.
 *
 * TWO SOURCES, IN ORDER, AND BOTH ARE READ RATHER THAN WRITTEN:
 *
 *   WALLET   every Amulet contract carries `dso`, the admin party. When a
 *            wallet is connected its own holdings are the freshest possible
 *            answer, and one that cannot drift from the network it is on.
 *   REGISTRY the committed scan of the network's own registry, which records
 *            `info.adminId` together with the host it was fetched from, the
 *            date, and a cross-check against a second independent operator.
 *
 * The registry value is read THROUGH its provenance, so a capture that stops
 * carrying the field fails the build rather than rendering a blank. And the
 * network it belongs to travels with it, because an admin without its network
 * is the same class of value as an amount without its currency.
 */
import scan from '../../../../packages/payvol-conformance/fixtures/registry-devnet-scan-cc.json';
import cbtcInfo from '../../../../docs/research/cbtc/fixtures/registry-2026-10-18/devnet-info.json';
import cbtcList from '../../../../docs/research/cbtc/fixtures/registry-2026-10-18/devnet-instruments.json';
import { splitInstrument } from '@payvol/core';

/** Fail loudly at build time rather than ship a blank identifier. */
function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null || value === '') {
    throw new Error(`instruments: the registry scan carries no ${what}.`);
  }
  return value;
}

export interface InstrumentSource {
  admin: string;
  id: string;
  /** Shown to the reader: an admin without its network is half a fact. */
  network: string;
  /** `wallet` or `registry`, so the screen can say where it got this. */
  from: 'wallet' | 'registry';
  /** Human sentence naming the source precisely, for the expanded view. */
  provenance: string;
}

const info = scan.responses.info as { adminId?: string };
const first = (scan.responses.instruments as { instruments?: { id?: string; name?: string }[] })
  .instruments?.[0];

/** The network this capture belongs to, trimmed to its first clause. */
const NETWORK =
  String(need(scan.provenance?.network, 'network')).split('(')[0]?.trim() ?? 'unknown';

/**
 * The registry's own answer, with the host and date it came from.
 *
 * Deliberately NOT exported as a bare string. Everything that uses it also
 * shows where it came from, which is the whole difference between this and the
 * constant it replaces.
 */
export const REGISTRY_SOURCE: InstrumentSource = {
  admin: need(info.adminId, 'info.adminId'),
  id: need(first?.id, 'the first instrument id'),
  network: NETWORK,
  from: 'registry',
  provenance:
    `the committed registry scan of ${NETWORK}, fetched ${String(
      need(scan.provenance?.capturedUtc, 'capturedUtc'),
    ).slice(0, 10)} from ${String(need(scan.provenance?.baseUrl, 'baseUrl'))}` +
    ` and cross-checked against a second operator`,
};

/** The instrument's display name, from the registry rather than typed. */
export const CANTON_COIN_NAME = String(first?.name ?? 'Canton Coin');

/**
 * CBTC ON DEVNET, READ FROM THE UTILITY REGISTRY'S OWN ANSWER (ADR-0123).
 *
 * The same rule as Canton Coin, from a different registry. The admin is the
 * `adminId` the cBTC registrar's `/registry/metadata/v1/info` returned, and the
 * id and decimals are the one instrument its `/instruments` listed. The URLs
 * those bodies came from are NOT imported here: `provenance.json` also records
 * the other two networks, and anything this module imports reaches the
 * browser. `registry-sources.ts` reads them on the server instead.
 *
 * DEVNET ONLY, AND THAT IS THE IMPORT, NOT A STRING. ADR-0123 puts the app on
 * DevNet; TestNet and MainNet wait for ADR-0126. ADR-0008 forbids mixing the
 * three identities, so this module imports the DevNet files and no others.
 */
const CBTC_NETWORK = 'DevNet';

const CBTC_ADMIN = need((cbtcInfo as { adminId?: string }).adminId, 'cBTC info.adminId');

const cbtcListed = (
  cbtcList as { instruments?: { id?: string; symbol?: string; decimals?: number }[] }
).instruments;
/* One instrument is what the registrar listed. If it ever lists more, which
   one the app offers is a decision for a person, not for `[0]`. */
if (cbtcListed?.length !== 1) {
  throw new Error('instruments: the cBTC registrar capture does not list exactly one instrument.');
}
const cbtcEntry = cbtcListed[0];

/** The cBTC registrar's answer on DevNet, with where and when it was read. */
export const CBTC_SOURCE: InstrumentSource = {
  admin: CBTC_ADMIN,
  id: need(cbtcEntry?.id, 'cBTC instrument id'),
  network: CBTC_NETWORK,
  from: 'registry',
  provenance: `the Digital Asset Utility Registry's answer for the cBTC registrar on ${CBTC_NETWORK}, as committed in this repository`,
};

/**
 * An instrument this app can name, with what its registry says about it.
 *
 * `decimals` is the PINNED answer, from the committed capture. What the screens
 * enforce is the current answer, which `registry.ts` refreshes when the page
 * names a live source for it and falls back to this value when it does not.
 */
export interface KnownInstrument {
  readonly key: 'cc' | 'cbtc';
  /** The registry's `symbol`. */
  readonly symbol: string;
  /** The second line in the picker: the registry's name, or who issues it. */
  readonly subtitle: string;
  readonly source: InstrumentSource;
  /** The registry's `decimals`, as captured. */
  readonly decimals: number;
}

const wholeDecimals = (value: unknown, what: string): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`instruments: ${what} decimals are not a non-negative integer.`);
  }
  return value;
};

/**
 * Canton Coin, pinned only.
 *
 * Its registry is a scan host, and whether a browser may read it across
 * origins has not been measured, so the app does not try. The capture's own
 * decimals are what it enforces.
 */
export const CANTON_COIN: KnownInstrument = {
  key: 'cc',
  symbol: String(need((first as { symbol?: string } | undefined)?.symbol, 'the CC symbol')),
  subtitle: CANTON_COIN_NAME,
  source: REGISTRY_SOURCE,
  decimals: wholeDecimals((first as { decimals?: unknown } | undefined)?.decimals, 'CC'),
};

/**
 * CBTC, refreshed live.
 *
 * "by BitSafe" is ADR-0123's display decision, not a registry field: the
 * registry's `name` and `symbol` are both "CBTC", and BitSafe's brand kit says
 * to name the asset CBTC and the company BitSafe. The registry host answers
 * cross-origin reads (`access-control-allow-origin: *`, measured 2026-10-19
 * from both payvol.xyz and localhost origins), so a browser can refresh it.
 */
export const CBTC: KnownInstrument = {
  key: 'cbtc',
  symbol: need(cbtcEntry?.symbol, 'cBTC symbol'),
  subtitle: 'by BitSafe',
  source: CBTC_SOURCE,
  decimals: wholeDecimals(cbtcEntry?.decimals, 'cBTC'),
};

/** Every instrument the app names, in the order the picker lists them. */
export const KNOWN_INSTRUMENTS: readonly KnownInstrument[] = [CANTON_COIN, CBTC];

/**
 * Which known instrument a request's `admin/id` string names, if any.
 *
 * Exact on both halves, split by core's `splitInstrument`, the function
 * `validate()` uses. `CBTC` under some other admin is not CBTC, and the cBTC
 * admin from another network is not this network's (ADR-0008), so neither
 * matches and the screens say they do not know the instrument.
 */
export function knownInstrument(instrument: string): KnownInstrument | null {
  const parts = splitInstrument(instrument);
  if (parts === undefined) return null;
  return (
    KNOWN_INSTRUMENTS.find((k) => k.source.admin === parts.admin && k.source.id === parts.id) ??
    null
  );
}

/**
 * A party id short enough to sit in a row, never shown without the full one.
 *
 * Twelve characters of the fingerprint, not eight: the first four are the
 * `1220` multihash prefix every party shares, so eight would leave four that
 * tell two parties apart.
 */
export function shortParty(party: string): string {
  const [name, fingerprint] = party.split('::');
  if (fingerprint === undefined || fingerprint.length <= 22) return party;
  return `${name}::${fingerprint.slice(0, 12)}…${fingerprint.slice(-8)}`;
}

/** How many fractional digits a decimal string carries. Strings only, never a float. */
export function fractionalDigits(amount: string): number {
  const dot = amount.indexOf('.');
  return dot === -1 ? 0 : amount.length - dot - 1;
}

/**
 * Why this amount cannot be expressed in this instrument, or `null`.
 *
 * Core accepts any number of fractional digits and stays instrument-agnostic
 * (ADR-0123). The registry says how many this instrument has, so an amount
 * with more is refused by Request and Pay and flagged by Verify. Nobody rounds
 * it: a rounded amount is a different request from the one the payee made.
 */
export function scaleProblem(amount: string, decimals: number, symbol: string): string | null {
  const digits = fractionalDigits(amount);
  if (digits <= decimals) return null;
  return (
    `${amount} has ${digits} decimal places, and the registry gives ${symbol} ${decimals}. ` +
    `It is not rounded, because a rounded amount is a different request.`
  );
}

/**
 * The admin a connected wallet's own holdings report, if any do.
 *
 * Every Amulet carries `dso`. Walking for it rather than reading a fixed path
 * because the contract's depth differs between the flat and tree views, and a
 * path that works on one silently returns nothing on the other.
 */
export function adminFromHoldings(holdings: unknown): string | null {
  let found: string | null = null;
  const walk = (n: unknown): void => {
    if (found !== null || n === null || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    for (const [key, value] of Object.entries(n as Record<string, unknown>)) {
      if (found !== null) return;
      if (key === 'dso' && typeof value === 'string' && value.includes('::')) {
        found = value;
        return;
      }
      walk(value);
    }
  };
  walk(holdings);
  return found;
}

/**
 * Which source to use, preferring what the wallet itself reports.
 *
 * A wallet's own holdings cannot be stale relative to the network it is
 * connected to; a committed capture can. So the wallet wins when it answers,
 * and the screen says which one it used either way.
 */
export function instrumentSource(holdings: unknown): InstrumentSource {
  const fromWallet = adminFromHoldings(holdings);
  if (fromWallet === null) return REGISTRY_SOURCE;
  return {
    admin: fromWallet,
    id: REGISTRY_SOURCE.id,
    network: REGISTRY_SOURCE.network,
    from: 'wallet',
    provenance: "your connected wallet's own Amulet holdings, which carry the admin party on each",
  };
}

/** The canonical `admin/id` string the artifact encodes. Display never diverges from this. */
export function instrumentString(source: { admin: string; id: string }): string {
  return `${source.admin}/${source.id}`;
}

/**
 * The 68-hex rule, applied to a custom admin before it can be shared.
 *
 * Same rule `party-ids.test.ts` enforces on the repository and the recipient
 * field enforces on a payee: a fingerprint beginning `1220` is a sha2-256
 * multihash and has 64 digits to follow. Anything between 11 and 67 is the band
 * a truncation hides in.
 */
export function customAdminProblem(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return 'nothing entered yet';
  const parts = trimmed.split('::');
  if (parts.length !== 2) return 'an admin is a name, then "::", then a fingerprint';
  const [name, fingerprint] = parts as [string, string];
  if (name.length === 0) return 'the part before "::" is empty';
  if (!/^[0-9a-f]+$/.test(fingerprint)) return 'the fingerprint must be lower-case hex';
  if (fingerprint.length !== 68) {
    return `the fingerprint is ${fingerprint.length} hex characters; a complete one is 68`;
  }
  return null;
}

/** An instrument id is a plain label, but an empty one cannot be shared. */
export function customIdProblem(value: string): string | null {
  return value.trim().length === 0 ? 'nothing entered yet' : null;
}
