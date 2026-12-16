/**
 * KEEP WHAT THE WALLET ACTUALLY SAID.
 *
 * Both wallets refused before any approval screen and both messages were
 * useless: Console gave "Unknown error in requestTransfer", which is its
 * adapter's own fallback rather than the wallet's words, and Loop gave "Failed
 * to prepare transfer", which is its API's summary with the reason discarded.
 * Something was said in both cases and we threw it away.
 *
 * This is the same fault the error mapper had earlier this week, one layer
 * down: a layer that replaces a specific message with a general one destroys
 * the only evidence there was. So nothing here interprets. Two recorders and a
 * serialiser, all of which keep what they are given.
 *
 * FOUR LAYERS SAID NOTHING USEFUL, AND THE LAST ONE WAS THE WORST.
 *
 * Counting them in the order the evidence was lost:
 *
 *   1. The adapter's fallback, "Unknown error in requestTransfer" -- a general
 *      string standing in for a specific one.
 *   2. Our own catch, which serialised through `JSON.stringify`, hit axios's
 *      circular `response.config.response`, threw, and returned the text
 *      "[object Object]" for the server's entire objection.
 *   3. The error mapper, which replaced an adapter's own words with ours.
 *   4. The server itself: **"insufficient balance", on a party holding 30 CC.**
 *
 * The fourth is not ours and we cannot fix it, but it belongs beside the other
 * three because it is the same shape and the most dangerous instance of it. The
 * first three say nothing, and a reader distrusts them quickly. The fourth
 * names a plausible cause -- it had searched for holdings of an instrument that
 * does not exist, found none, and reported zero as a balance problem -- and a
 * plausible cause is believed. Three runs went looking at balances and networks
 * because of it, while the actual defect, an admin party truncated to its first
 * 18 characters, sat unread in the request body the whole time.
 *
 * **A message that names a plausible cause is harder to distrust than one that
 * names none.** That is the reason this file records the request body next to
 * the response body: when the server's account of itself is wrong, what we sent
 * is the only thing left that is true.
 */

/** One captured exchange with a wallet's own transport. */
export interface Wire {
  at: number;
  kind: 'fetch' | 'xhr' | 'postMessage';
  category: 'ours' | 'wallet' | 'other';
  detail: Record<string, unknown>;
}

export const wire: Wire[] = [];

/**
 * WHAT COUNTS AS THE RUN, AND WHAT IS SOMEBODY ELSE'S EXTENSION.
 *
 * The first version filed EVERY postMessage as `wallet`, on the reasoning that
 * a postMessage is how an extension talks. That is not a channel test, it is a
 * transport test, and it was wrong: Rabby and OKX both inject into every page
 * and both send messages carrying a `target` field, so a run with Loop -- which
 * speaks HTTP and no postMessage at all -- reported 75 `wallet` entries and
 * buried the three HTTP calls that mattered underneath them.
 *
 * So a message is filed as `wallet` only if its own channel NAMES the connected
 * wallet, or names the protocol the connect kit speaks. That is a positive
 * match rather than a list of extensions to exclude, because the next unrelated
 * extension is one we have not heard of.
 */
const WALLET_HOSTS = /(loop|5north|fivenorth|console|nightly|cauri|walley|oneswap)/i;

/** The protocol the kit itself speaks, whichever wallet is on the other end. */
const OUR_PROTOCOL = /(partylayer|cip-?0103|splice|canton)/i;

/** The wallet this run connected to, set by the page once it knows. */
let runWallet: string | null = null;

/** Told, not guessed: the page knows which wallet it picked and says so. */
export function setRunWallet(walletId: string): void {
  runWallet = walletId.toLowerCase();
}

function categorise(url: string): Wire['category'] {
  try {
    const u = new URL(url, window.location.href);
    if (u.origin === window.location.origin) return 'ours';
    if (WALLET_HOSTS.test(u.hostname)) return 'wallet';
    return 'other';
  } catch {
    return 'other';
  }
}

/**
 * The fields a browser-extension message uses to name its own channel.
 *
 * Read as a group and matched as one string, because there is no agreed key:
 * Console uses `type`, Rabby uses `target`, and others use `channel` or
 * `source`. Only strings are taken, so a nested payload cannot make a message
 * look like ours.
 */
const CHANNEL_KEYS = ['target', 'type', 'source', 'channel', 'name', 'method', 'event'];

function channelOf(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const o = data as Record<string, unknown>;
  return CHANNEL_KEYS.map((k) => (typeof o[k] === 'string' ? (o[k] as string) : ''))
    .filter(Boolean)
    .join(' ');
}

/** `wallet` only when the channel names the connected wallet or our own protocol. */
function categoriseMessage(data: unknown): Wire['category'] {
  const channel = channelOf(data);
  if (!channel) return 'other';
  if (runWallet && channel.toLowerCase().includes(runWallet)) return 'wallet';
  if (WALLET_HOSTS.test(channel) || OUR_PROTOCOL.test(channel)) return 'wallet';
  return 'other';
}

const note = (
  kind: Wire['kind'],
  category: Wire['category'],
  detail: Record<string, unknown>,
): void => {
  wire.push({ at: Date.now(), kind, category, detail });
};

/**
 * THE COUNTS AND THE PRINTED LISTS ARE COMPUTED FROM THE SAME PREDICATES.
 *
 * The first version reported `${category}/${kind}` buckets and left the reader
 * to add up which of them were HTTP. They printed five entries under counts
 * that summed to four, because `ours/fetch` was a key nobody thought to
 * include, and a header that disagrees with the list under it is worse than no
 * header: it makes the list look wrong.
 *
 * So `http` is literally `httpWire().length` and `messagesShown` is literally
 * `messageWire().length`. The two cannot drift, because there is only one
 * definition of each and both the count and the array call it.
 */
export function wireSummary(): Record<string, number | Record<string, number>> {
  const byBucket: Record<string, number> = {};
  for (const w of wire) {
    const key = `${w.category}/${w.kind}`;
    byBucket[key] = (byBucket[key] ?? 0) + 1;
  }
  const shownMessages = messageWire();
  const walletMessages = wire.filter(
    (w) => w.kind === 'postMessage' && w.category !== 'other',
  ).length;
  return {
    /* Printed in full below, so this is the length of that array. */
    http: httpWire().length,
    /* Everything anyone posted, then the part that was the connected wallet's,
       then the part actually printed. Three numbers because a gap between any
       two of them is a different fact. */
    messagesSeen: wire.filter((w) => w.kind === 'postMessage').length,
    messagesFromWallet: walletMessages,
    messagesShown: shownMessages.length,
    total: wire.length,
    byBucket,
  };
}

/**
 * EVERY HTTP CALL, AND THEY GO FIRST.
 *
 * A run captures three or four of these and dozens of messages. Printing them
 * in one array put Loop's POST carrying the 422 underneath 75 lines of another
 * extension's polling, which is the same failure as losing it. HTTP is returned
 * unfiltered and separately: there are few enough that a wrong hostname guess
 * costs a line, where dropping the one that mattered costs the run.
 */
export function httpWire(): Wire[] {
  return wire.filter((w) => w.kind !== 'postMessage');
}

/** The messages that named the connected wallet or our protocol, newest last. */
export function messageWire(limit = 20): Wire[] {
  const mine = wire.filter((w) => w.kind === 'postMessage' && w.category !== 'other');
  return mine.slice(-limit);
}

/** Kept for the panel's older field; HTTP first, then the wallet's own messages. */
export function relevantWire(): Wire[] {
  return [...httpWire(), ...messageWire()];
}

/**
 * RECORD XMLHttpRequest TOO, WHICH IS WHERE THE 422 WAS.
 *
 * `recordFetch` captured no HTTP at all for either wallet, and the reason is in
 * the message they gave: "Request failed with status code 422" is axios's own
 * wording, and axios in a browser uses XMLHttpRequest, not fetch. Watching only
 * fetch watched the wrong door.
 */
export function recordXhr(): void {
  const OpenOriginal = XMLHttpRequest.prototype.open;
  const SendOriginal = XMLHttpRequest.prototype.send;
  type Tagged = XMLHttpRequest & { __url?: string; __method?: string };

  XMLHttpRequest.prototype.open = function open(
    this: Tagged,
    method: string,
    url: string | URL,
    ...rest: unknown[]
  ) {
    this.__method = method;
    this.__url = typeof url === 'string' ? url : url.href;
    return (OpenOriginal as unknown as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;

  XMLHttpRequest.prototype.send = function send(this: Tagged, body?: unknown) {
    const url = this.__url ?? '<unknown>';
    let requestBody: unknown = body ?? null;
    if (typeof body === 'string') {
      try {
        requestBody = JSON.parse(body);
      } catch {
        requestBody = body;
      }
    }
    this.addEventListener('loadend', () => {
      let responseBody: unknown = null;
      try {
        responseBody = this.responseText;
        try {
          responseBody = JSON.parse(responseBody as string);
        } catch {
          /* not JSON: the text is the evidence */
        }
      } catch {
        responseBody = '<response unreadable>';
      }
      note('xhr', categorise(url), {
        url,
        method: this.__method ?? '<unknown>',
        status: this.status,
        statusText: this.statusText,
        requestBody,
        responseBody,
      });
    });
    return (SendOriginal as unknown as (...a: unknown[]) => void).call(this, body);
  } as typeof XMLHttpRequest.prototype.send;
}

/**
 * Record every HTTP call and its RESPONSE BODY.
 *
 * Loop prepares a transfer by POSTing to its own API. When that fails, the
 * reason is in the body and the SDK's thrown message does not carry it, so the
 * body is read from a clone: reading the original would consume the stream the
 * SDK is about to read itself.
 */
export function recordFetch(): void {
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let requestBody: unknown;
    try {
      requestBody = typeof init?.body === 'string' ? JSON.parse(init.body) : (init?.body ?? null);
    } catch {
      requestBody = String(init?.body ?? '');
    }
    try {
      const response = await original(input as RequestInfo, init);
      let body: unknown = null;
      try {
        body = await response.clone().text();
        try {
          body = JSON.parse(body as string);
        } catch {
          /* not JSON: the text is the evidence */
        }
      } catch {
        body = '<body unreadable>';
      }
      note('fetch', categorise(url), {
        url,
        method: init?.method ?? 'GET',
        status: response.status,
        statusText: response.statusText,
        requestBody,
        responseBody: body,
      });
      return response;
    } catch (error) {
      note('fetch', categorise(url), {
        url,
        method: init?.method ?? 'GET',
        networkError: describe(error),
        requestBody,
      });
      throw error;
    }
  };
}

/** Record the postMessage protocol Console's extension speaks. */
export function recordPostMessage(): void {
  const original = window.postMessage.bind(window);
  window.postMessage = function patched(message: unknown, ...rest: unknown[]): void {
    try {
      const body = JSON.parse(JSON.stringify(message)) as unknown;
      note('postMessage', categoriseMessage(body), { direction: 'sent', message: body });
    } catch {
      note('postMessage', 'other', { direction: 'sent', message: String(message) });
    }
    (original as (m: unknown, ...r: unknown[]) => void)(message, ...rest);
  } as typeof window.postMessage;

  window.addEventListener(
    'message',
    (event) => {
      try {
        const data = JSON.parse(JSON.stringify(event.data)) as Record<string, unknown>;
        /* Everything is kept, but only the connected wallet's channel is filed
           as `wallet`; the counts are what tell us whether we watched the right
           door, and a silent drop would hide that. */
        note('postMessage', categoriseMessage(data), { direction: 'received', message: data });
      } catch {
        /* unserialisable messages are not ours */
      }
    },
    true,
  );
}

/**
 * Everything an error carries, including the parts a `message` throws away.
 *
 * Own enumerable properties matter here: PartyLayer errors carry `walletId`,
 * `phase`, `code` and a `details` object, and wallet SDKs often hang a response
 * on the error rather than in the message. The cause chain is followed because
 * the useful sentence is usually the innermost one.
 */
export function describe(error: unknown, depth = 0): Record<string, unknown> | string {
  if (depth > 6) return '<too deep>';
  if (error === null || error === undefined) return String(error);
  if (typeof error !== 'object') return `${typeof error}: ${String(error)}`;

  const e = error as Record<string, unknown> & { message?: unknown; stack?: unknown };
  const out: Record<string, unknown> = {};
  out['constructor'] = (error as object).constructor?.name ?? '<none>';
  if (typeof e['message'] === 'string') out['message'] = e['message'];
  if (typeof e['stack'] === 'string') out['stack'] = (e['stack'] as string).split('\n').slice(0, 4);

  /* Own props first, then anything non-enumerable the class defined. */
  for (const key of Object.getOwnPropertyNames(error)) {
    if (key === 'stack' || key === 'message') continue;
    const value = (e as Record<string, unknown>)[key];
    if (typeof value === 'function') continue;
    if (value && typeof value === 'object') {
      out[key] = key === 'cause' ? describe(value, depth + 1) : safe(value);
    } else {
      out[key] = value;
    }
  }
  if ('cause' in e && e['cause'] !== undefined && out['cause'] === undefined) {
    out['cause'] = describe(e['cause'], depth + 1);
  }
  return out;
}

/**
 * WHY THE 422 BODY WAS LOST EVEN THOUGH IT WAS IN MEMORY.
 *
 * axios hangs the whole response on the error, and that object is CIRCULAR:
 * `response.request` points back at the XHR, whose `config` points back at the
 * response. The first version of this used `JSON.parse(JSON.stringify(value))`,
 * which throws on a cycle, and the catch returned `String(value)` — so the
 * server's own explanation became the text "[object Object]".
 *
 * A seen-set keeps the cycle from throwing and keeps everything else, so
 * `response.data`, which is where a 422 says what it objected to, survives.
 */
function safe(value: unknown, depth = 0): unknown {
  const seen = new WeakSet<object>();
  const walk = (v: unknown, d: number): unknown => {
    if (d > 8) return '<deep>';
    if (v === null || typeof v !== 'object') return typeof v === 'function' ? '<fn>' : v;
    if (seen.has(v as object)) return '<circular>';
    seen.add(v as object);
    if (Array.isArray(v)) return v.slice(0, 50).map((x) => walk(x, d + 1));
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>)) {
      out[k] = walk((v as Record<string, unknown>)[k], d + 1);
    }
    return out;
  };
  return walk(value, depth);
}

/**
 * The parts of an axios-shaped error that actually carry the server's answer.
 *
 * Pulled out by name as well as by the generic walk, because a 422 body is the
 * whole point and burying it eight levels into a serialised object is only
 * marginally better than losing it.
 */
export function serverAnswer(error: unknown): Record<string, unknown> | null {
  let node: unknown = error;
  for (let i = 0; i < 8 && node && typeof node === 'object'; i += 1) {
    const e = node as Record<string, unknown>;
    const response = e['response'] as Record<string, unknown> | undefined;
    if (response && typeof response === 'object') {
      return {
        status: response['status'],
        statusText: response['statusText'],
        url: (e['config'] as Record<string, unknown> | undefined)?.['url'] ?? null,
        requestBody: (e['config'] as Record<string, unknown> | undefined)?.['data'] ?? null,
        responseBody: safe(response['data']),
      };
    }
    node = e['cause'];
  }
  return null;
}
