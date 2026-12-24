/**
 * CONCRETE TRANSPORTS. This is the only file that knows a wallet exists.
 *
 * `read-source.ts` states the query and knows nothing about who carries it;
 * `read-source.test.ts` asserts that, brand names in prose included. The
 * knowledge has to live somewhere, and it lives here, at the edge, so that
 * swapping one wallet for another or pointing at a validator touches one file
 * and no logic.
 *
 * The two that exist:
 *
 *   WALLET     a connected CIP-0103 wallet's `ledgerApi`, which proxies to a
 *              participant. What a person paying from a browser has.
 *   VALIDATOR  a participant's own JSON Ledger API. What a merchant has, and
 *              what the 2026-08-01 capture used. **Untested since** -- see
 *              `docs/WALLET-INDEPENDENCE.md`, which records exactly what it
 *              needs to be exercised again.
 */
import { parseLedgerApiResponse } from '@partylayer/sdk';

import type { LedgerTransport } from './read-source';

/** The shape any CIP-0103 provider exposes, named structurally rather than by wallet. */
export interface LedgerApiCapable {
  request(args: {
    method: 'ledgerApi';
    params: { requestMethod: string; resource: string; body?: string };
  }): Promise<unknown>;
}

/**
 * WHICH OBJECT ACTUALLY CARRIES `ledgerApi`, WHICH IS NOT ALWAYS THE CLIENT.
 *
 * Match's first live run failed with `Wallet "walley" does not support
 * capability "ledgerApi"`. The call went through the kit's `client.ledgerApi`,
 * which for a **discovery** wallet routes to `GenericDiscoveryAdapter` -- whose
 * `getCapabilities()` returns a hard-coded four that does not include it. The
 * method exists in the wallet's own SDK and the bridge does not carry it; that
 * is the upstream finding this repository already holds.
 *
 * The experiment page worked because it called the wallet's own provider
 * directly, and this does the same. Two paths, tried in order:
 *
 *   OWN PROVIDER   `client.getAdapter(walletId)` exposes the official provider
 *                  for a discovery-bridged wallet. It speaks CIP-0103
 *                  `request({ method: 'ledgerApi' })` and carries the method.
 *   CLIENT         adapters that implement `ledgerApi` themselves are reached
 *                  through the kit, as before.
 *
 * WHICH ONE WAS USED IS REPORTED, not inferred. A read that silently took a
 * different route than the reader believes is the kind of thing that costs a
 * day, and the label a screen shows is a claim about provenance.
 */
export interface TransportResolution {
  transport: LedgerTransport;
  /** `own-provider` or `client`, so the screen and the panel can both say. */
  via: 'own-provider' | 'client';
}

interface AdapterLike {
  provider?: unknown;
}

/** Anything exposing a CIP-0103 `request`, structurally rather than by name. */
function asCip0103(value: unknown): LedgerApiCapable | null {
  if (value === null || typeof value !== 'object') return null;
  const request = (value as { request?: unknown }).request;
  return typeof request === 'function' ? (value as LedgerApiCapable) : null;
}

/**
 * Resolve the object that can actually carry a ledger read for this wallet.
 *
 * `getAdapter` is called defensively: reaching a getter on an adapter that has
 * not resolved its host throws by design, and a throw here must degrade to the
 * client path rather than take the screen down.
 */
export function resolveWalletTransport(
  client: {
    getAdapter?: (walletId: string) => unknown;
    ledgerApi?: (params: {
      requestMethod: string;
      resource: string;
      body?: string;
    }) => Promise<{ response?: string }>;
  },
  walletId: string,
  label: string,
): TransportResolution | null {
  try {
    const adapter = client.getAdapter?.(walletId) as AdapterLike | undefined;
    const own = asCip0103(adapter?.provider);
    if (own !== null) {
      return {
        transport: walletTransport(own, `${label}, via its own provider`),
        via: 'own-provider',
      };
    }
  } catch {
    /* An adapter that throws when asked for its provider is one this path does
       not apply to. The client path below is the answer, not an error. */
  }

  if (typeof client.ledgerApi === 'function') {
    const ledgerApi = client.ledgerApi.bind(client);
    return {
      transport: walletTransport(
        {
          request: async (args) =>
            ledgerApi({
              requestMethod: args.params.requestMethod,
              resource: args.params.resource,
              ...(args.params.body === undefined ? {} : { body: args.params.body }),
            }),
        },
        label,
      ),
      via: 'client',
    };
  }
  return null;
}

/**
 * A transport over a connected wallet's ledger proxy.
 *
 * The label is the wallet's own name, supplied by the caller, because the screen
 * has to say which source is in use and "a wallet" is not an answer a person can
 * check.
 *
 * THE ANSWER IS UNWRAPPED BY PARTYLAYER, not here. A wallet's own provider may
 * return the parsed body, and the client returns it as text in `response`; reading
 * only the second made an unreadable answer look like an empty ledger, and "no
 * payment" is a claim. What cannot be read, or is missing, throws.
 */
export function walletTransport(provider: LedgerApiCapable, label: string): LedgerTransport {
  return {
    kind: 'wallet',
    label,
    async request(method, resource, body) {
      const answer = parseLedgerApiResponse(
        await provider.request({
          method: 'ledgerApi',
          params: {
            requestMethod: method,
            resource,
            ...(body ? { body: JSON.stringify(body) } : {}),
          },
        }),
      );
      if (answer === undefined || answer === null)
        throw new Error('The wallet answered with nothing, so nothing was read.');
      return answer;
    },
  };
}

/**
 * A transport straight to a participant's JSON Ledger API.
 *
 * NOT EXERCISED SINCE 2026-08-01. It is written because the abstraction is only
 * real if the second implementation exists, and because writing it names what a
 * validator deployment must supply. It is not claimed to work: no run has
 * touched it, and `docs/WALLET-INDEPENDENCE.md` records what it needs.
 */
export function validatorTransport(baseUrl: string, token?: string): LedgerTransport {
  const base = baseUrl.replace(/\/+$/, '');
  return {
    kind: 'validator',
    /* The host, not the URL: a label is for a person to recognise. */
    label: (() => {
      try {
        return new URL(base).host;
      } catch {
        return base;
      }
    })(),
    async request(method, resource, body) {
      const response = await fetch(`${base}${resource}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const text = await response.text();
      if (!response.ok) {
        /* The endpoint's own words, not a summary of them. */
        throw new Error(`ledger ${response.status} ${response.statusText} — ${text}`);
      }
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    },
  };
}
