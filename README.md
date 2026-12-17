# Payvol

> **Payvol: open payment intent infrastructure for the Canton Network.** Create a payment once,
> let any wallet pay it, and reconcile the outcome privately.

Website and browser app: **[payvol.xyz](https://payvol.xyz)** ·
[payvol.xyz/app](https://payvol.xyz/app) · Canton Development Fund proposal:
[canton-foundation/canton-dev-fund#859](https://github.com/canton-foundation/canton-dev-fund/pull/859)

Payvol expresses what a payee wants paid as a **payment intent** that any wallet can act on. In
the current release, that intent is a portable, session-less **payment request**: a `canton:` URI
plus a canonical JSON object that encodes a request to perform a Canton transaction, primarily a
[Canton Token Standard (CIP-0056)](./SPEC.md#8-token-standard-mapping-cip-0056) transfer. Any
conforming wallet can parse it, present it for review, build the transaction, sign it and submit
it, **without a live application session**. It travels in QR codes, NFC tags, deep links, e-mail,
chat and "pay" buttons, and the payee matches the settled transfer to the request from its own
ledger.

It is the Canton counterpart of **BIP-21 / EIP-681 / SEP-7 / Solana Pay**, and the on-chain
analogue of the **ISO 20022 Request-to-Pay** messages (`pain.013` / `pain.014`).

## How it works

1. A **payee** creates a Payvol request carrying the recipient, amount, instrument and a
   `reference`.
2. It is shared as a **QR code, link or NFC tag**.
3. **Any conforming wallet** opens it; the payer reviews it and **signs**.
4. It settles on **Canton** as a Token Standard transfer.
5. The payee **reconciles privately**, matching the `reference` against its own ledger rather than
   a public index.

Diagrams: [`docs/grant/figures/`](./docs/grant/figures/).

## Roadmap / Development Fund proposal

The packages below are `0.4.0` pre-releases: the sealed `0.1` request format, a `0.2` draft data
model, and draft observation and reconciliation of a single payment. The rest of the payment
intent lifecycle is proposed in the
[Canton Development Fund proposal](https://github.com/canton-foundation/canton-dev-fund/pull/859)
and is **not in the current release**:

- **Clear-signing guard:** a fail-closed check that every critical field of the prepared
  transaction matches the request before the payer signs.
- **Payment lifecycle:** a response state machine with the same states in every wallet, and
  reconciliation that classifies each outcome (exact, partial, overpaid, duplicate, late, expired
  and others).
- **Core Protocol v1:** frozen objects, signed reusable offers, payee-binding verification, and
  replay and idempotency rules.
- **Canton execution profiles:** direct transfer and allocation on the Token Standard V2
  interfaces, and a wallet handoff interface with CIP-0103 guidance.
- **Operated components:** a self-hostable resolver, signed notifications, an ISO 20022
  Request-to-Pay converter prototype and an x402 representation mapping.

## Packages

| Package | Version | What it does |
|---|---|---|
| [`@payvol/core`](https://www.npmjs.com/package/@payvol/core) | `0.4.0` | `canton:` URI, canonical JSON (JCS), validation with named reason codes, observation and reconciliation |
| [`@payvol/qr`](https://www.npmjs.com/package/@payvol/qr) | `0.4.0` | A request as a QR code payload, a deep link or an NFC NDEF record |
| [`@payvol/conformance`](https://www.npmjs.com/package/@payvol/conformance) | `0.4.0` | The conformance vectors and the runner that executes them |
| [`@payvol/cli`](https://www.npmjs.com/package/@payvol/cli) | `0.4.0` | The `payvol` command: encode, decode, inspect, conformance |

## Install

```bash
npm i @payvol/core @payvol/qr
```

```js
import { encode, decode, validate } from '@payvol/core';
import { qrPayload } from '@payvol/qr';

const uri = encode({
  version: '0.1',
  type: 'transfer',
  recipient: 'payvol-demo-recipient::122013babe3c9a7ed315a3e8f8181bbcf85aaa0bfd0e3efbaf2e166f31ab80e4f9f5',
  instrument: 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a/Amulet',
  amount: '1.50',
  reference: 'INV-2026-0042',
});

validate(decode(uri)).valid; // true
qrPayload(uri); // the string to draw into a QR code
```

Run the conformance vectors against the published implementation:

```bash
npx @payvol/cli conformance
```

## Build and test from source

Requirements: Node.js `>=20.19` and pnpm `9.15.9` (pinned in `package.json`; `corepack enable`
selects it).

```bash
pnpm install --frozen-lockfile
pnpm build:dev      # the packages, the examples and the site
pnpm test           # the full test suite (Vitest)
pnpm conformance    # the conformance vectors, through the CLI
```

`pnpm typecheck`, `pnpm lint` and `pnpm format` run the remaining CI checks; the full list, in CI
order, is in [`CONTRIBUTING.md`](./CONTRIBUTING.md#setup-and-checks).

Build before testing: some tests read the built site in `site/dist` and are skipped without it.
Two browser tests drive Chrome through the `chromedriver` version pinned in `site/package.json`;
if your Chrome is a different major version, point `PAYVOL_CHROME_BIN` at a matching Chrome.

The conformance suite has two profiles: the sealed `0.1` profile and the `0.2-draft` profile. Its
vectors are plain JSON in
[`packages/payvol-conformance/vectors/`](./packages/payvol-conformance/vectors/), documented in
[`docs/TEST-VECTORS.md`](./docs/TEST-VECTORS.md), so another implementation can run them without
this code.

## Repository layout

```
SPEC.md            the Payvol specification
/packages          @payvol/core, @payvol/qr, @payvol/conformance, @payvol/cli
/examples          static-devnet, localnet-e2e, cbtc, wallet-memo, playground
/site              payvol.xyz: the website, its documentation and the browser app
/tools             vector generators and repository checks
/docs              test vectors, Canton research, wallet and settlement notes
/brand             the Payvol brand kit
```

## Documentation

| Document | What |
|---|---|
| [`SPEC.md`](./SPEC.md) | The specification: URI, canonical JSON, fields, request types, security, ISO 20022 mapping |
| [`docs/TEST-VECTORS.md`](./docs/TEST-VECTORS.md) | The conformance vectors |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | How the reference implementation is structured |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | How to contribute, and the engineering rules |
| [`SECURITY.md`](./SECURITY.md) | How to report a vulnerability |
| [payvol.xyz/docs](https://payvol.xyz/docs) | Guides and API documentation |

## License

- **Code:** [Apache-2.0](./LICENSE). See also [`NOTICE`](./NOTICE).
- **Specification and conformance vectors:** [CC0-1.0](https://creativecommons.org/publicdomain/zero/1.0/)
  (`SPEC.md`, `packages/payvol-conformance/vectors/`, `docs/TEST-VECTORS.md`).

Logos, photography, fonts and flags that are not ours keep their owners' terms and are not
covered by either licence. [`THIRD-PARTY-ASSETS.md`](./THIRD-PARTY-ASSETS.md) lists each file
and its source.

## About

Built by [Cayvox Labs](https://cayvox.com) as open-source infrastructure for the Canton ecosystem.

Payvol and the Payvol logo are trademarks of Cayvox Labs. The Apache-2.0 license covers the code, not the name or logo.
