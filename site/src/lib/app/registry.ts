/**
 * WHAT AN INSTRUMENT'S REGISTRY SAYS NOW, READ FROM THE READER'S OWN BROWSER.
 *
 * ADR-0123 takes BitSafe's guidance for a pinned identity: refresh it every 5 to
 * 15 minutes, warn when the admin, the id or the decimals change, and keep the
 * last known good answer when a read fails. This module is that, for the
 * instruments whose registry source has a `live` pair of URLs, and nothing
 * else: two unauthenticated GETs of public metadata, the same two URLs the
 * committed capture came from. Nothing about a request is sent, and there is no
 * Payvol service in between (ADR-0123, "No new service").
 *
 * WHERE THE URLS COME FROM. Not an import: the file that records them also
 * records the other two networks, and importing it shipped all three to the
 * browser. `registry-sources.ts` picks the DevNet entries on the server, the
 * layout writes them into the page as JSON, and this reads them from there.
 * The page's `connect-src` is built from the same value, so the browser can
 * fetch these exact URLs and no other path on the registry's host.
 *
 * IT NEVER WIDENS WHAT IS ALLOWED ON A FAILED READ. A failure returns the last
 * answer that parsed, which starts as the committed capture, and says so. A
 * screen shows that sentence beside the number it enforced.
 */
import type { KnownInstrument } from './instruments';

/** The registry's answer as a screen uses it. */
export interface RegistryReading {
  /** How many fractional digits the instrument takes. What the screens enforce. */
  readonly decimals: number;
  /** `live` when this page read it; `pinned` when it is the committed capture. */
  readonly from: 'live' | 'pinned';
  /** When it was read, or when the capture was taken. ISO 8601. */
  readonly at: string;
  /**
   * What differs from the committed capture, one sentence each. Empty when
   * nothing does. ADR-0123's warning: shown, never silently adopted.
   */
  readonly changed: readonly string[];
  /** Why the last attempt to read live did not count, when it did not. */
  readonly failure?: string;
}

/** When an instrument's pinned answer was captured, and where a live one can be read. */
export interface RegistrySource {
  readonly capturedUtc: string;
  readonly live: { readonly infoUrl: string; readonly instrumentsUrl: string } | null;
}

/** The id of the JSON element the app layout writes. */
export const SOURCES_ELEMENT_ID = 'payvol-registry-sources';

let sources: Readonly<Record<string, RegistrySource>> | null = null;

/**
 * Use these sources instead of the page's. For tests, which have no page; the
 * screens never call it.
 */
export function useRegistrySources(given: Readonly<Record<string, RegistrySource>>): void {
  sources = given;
}

/** The page's sources, read once. None at all when the page carries none. */
function sourceOf(known: KnownInstrument): RegistrySource | null {
  if (sources === null) {
    const element =
      typeof document === 'undefined' ? null : document.getElementById(SOURCES_ELEMENT_ID);
    try {
      sources = element === null ? {} : (JSON.parse(element.textContent ?? '{}') as typeof sources);
    } catch {
      sources = {};
    }
  }
  return sources?.[known.key] ?? null;
}

/** The host a live read goes to, for a screen that says it happened. */
export function registryHost(known: KnownInstrument): string | null {
  const live = sourceOf(known)?.live;
  return live == null ? null : new URL(live.instrumentsUrl).host;
}

/** The committed capture's answer, before or instead of a live one. */
export function pinnedReading(known: KnownInstrument): RegistryReading {
  return {
    decimals: known.decimals,
    from: 'pinned',
    at: sourceOf(known)?.capturedUtc ?? '',
    changed: [],
  };
}

/**
 * Turn the two response bodies into a reading, or the reason they do not make one.
 *
 * Every field is checked, because both bodies are untrusted input. A body
 * missing a field is a failed read, not a reading with a default in it.
 */
export function parseReading(
  known: KnownInstrument,
  info: unknown,
  list: unknown,
  at: string,
): RegistryReading | { failure: string } {
  const adminId = (info as { adminId?: unknown } | null)?.adminId;
  if (typeof adminId !== 'string' || adminId === '') {
    return { failure: 'the registry info carried no admin' };
  }
  const instruments = (list as { instruments?: unknown } | null)?.instruments;
  if (!Array.isArray(instruments)) {
    return { failure: 'the registry listed no instruments' };
  }
  const entry = (instruments as { id?: unknown; decimals?: unknown }[]).find(
    (i) => i !== null && typeof i === 'object' && i.id === known.source.id,
  );
  if (entry === undefined) {
    /* Not paged: the registrar listed one instrument when captured. If it
       stops being on the first page, that is a change a person should see. */
    return { failure: `the registry no longer lists ${known.source.id} on its first page` };
  }
  const decimals = entry.decimals;
  if (typeof decimals !== 'number' || !Number.isInteger(decimals) || decimals < 0) {
    return { failure: `the registry gave ${known.source.id} no whole number of decimals` };
  }
  const changed: string[] = [];
  if (adminId !== known.source.admin) {
    changed.push(`the registry now names a different admin: ${adminId}`);
  }
  if (decimals !== known.decimals) {
    changed.push(`decimals changed from ${known.decimals} to ${decimals}`);
  }
  return { decimals, from: 'live', at, changed };
}

/** Wait no longer than this for either body. A slow registry is a failed read. */
const TIMEOUT_MS = 8_000;

/** ADR-0123's window is 5 to 15 minutes. The middle of it. */
export const REFRESH_MS = 10 * 60_000;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

async function body(fetcher: Fetch, url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetcher(url, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<unknown>;
}

const lastGood = new Map<string, RegistryReading>();

/** The answer a screen should enforce right now, without waiting for the network. */
export function currentReading(known: KnownInstrument): RegistryReading {
  return lastGood.get(known.key) ?? pinnedReading(known);
}

/**
 * Read the registry once, and return what to enforce.
 *
 * On success that is the live answer. On any failure it is the last answer
 * that parsed, or the capture, with `failure` saying why the read did not count.
 */
export async function readRegistry(
  known: KnownInstrument,
  fetcher: Fetch = (url, init) => fetch(url, init),
  now: () => Date = () => new Date(),
): Promise<RegistryReading> {
  const live = sourceOf(known)?.live ?? null;
  if (live === null) return pinnedReading(known);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let outcome: RegistryReading | { failure: string };
  try {
    const [info, list] = await Promise.all([
      body(fetcher, live.infoUrl, controller.signal),
      body(fetcher, live.instrumentsUrl, controller.signal),
    ]);
    outcome = parseReading(known, info, list, now().toISOString());
  } catch (error) {
    outcome = {
      failure: controller.signal.aborted
        ? 'the registry did not answer in time'
        : `the registry could not be read (${error instanceof Error ? error.message : String(error)})`,
    };
  } finally {
    clearTimeout(timer);
  }
  if (!('decimals' in outcome)) {
    return { ...currentReading(known), failure: outcome.failure };
  }
  lastGood.set(known.key, outcome);
  return outcome;
}

const watchers = new Map<string, Set<(reading: RegistryReading) => void>>();
const timers = new Map<string, ReturnType<typeof setInterval>>();

/**
 * Read now and every `REFRESH_MS` while anything is listening.
 *
 * Shared per instrument, so a page with a picker and a form reads once rather
 * than once per listener. Returns the function that stops listening.
 */
export function watchRegistry(
  known: KnownInstrument,
  listener: (reading: RegistryReading) => void,
): () => void {
  if ((sourceOf(known)?.live ?? null) === null) {
    listener(pinnedReading(known));
    return () => undefined;
  }
  const set = watchers.get(known.key) ?? new Set();
  watchers.set(known.key, set);
  set.add(listener);
  const tick = (): void => {
    void readRegistry(known).then((reading) => {
      for (const fn of watchers.get(known.key) ?? []) fn(reading);
    });
  };
  if (!timers.has(known.key)) {
    tick();
    timers.set(known.key, setInterval(tick, REFRESH_MS));
  } else {
    listener(currentReading(known));
  }
  return () => {
    set.delete(listener);
    if (set.size === 0) {
      clearInterval(timers.get(known.key));
      timers.delete(known.key);
    }
  };
}

/**
 * One line saying where the enforced number came from, for the screen.
 *
 * The time is UTC and to the minute, because the reader is comparing it with
 * other things on the page that are UTC.
 */
export function readingLine(known: KnownInstrument, reading: RegistryReading): string {
  const when = `${reading.at.slice(0, 10)} ${reading.at.slice(11, 16)} UTC`;
  const capture =
    reading.at === ''
      ? 'from the committed registry capture'
      : `from the committed registry capture of ${reading.at.slice(0, 10)}`;
  const base =
    reading.from === 'live'
      ? `read from the registry by your browser at ${when}`
      : registryHost(known) === null || reading.failure !== undefined
        ? capture
        : `${capture}, until a live read answers`;
  return reading.failure === undefined
    ? base
    : `${base}; the latest live read failed: ${reading.failure}`;
}
