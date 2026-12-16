# Payvol with cBTC

Build a cBTC payment request, read it back the way a payer's wallet would, and check both against
what cBTC's registry says cBTC is today.

**What this example does today.** It builds a request, verifies a request and refreshes the
registry metadata. All three run offline against a committed capture, or live against the public
registry.

**Paying and observing.** `pay`, `instructions`, `resolve`, `trust-from-updates` and `observe` use
your own participant's JSON Ledger API and the registry's public endpoints. Their offline tests run
on synthetic fixtures built only from the public Token Standard interfaces. A real cBTC run has been
made on DevNet with these scripts; its evidence is private (`docs/research/cbtc/FACTS.md` §7, §9).

## Before you start

- Node `>=20.19.0` and pnpm `9.15.9`, the versions the repository declares.
- Nothing else. There is no account, no key and no funds: these scripts read a public registry.

## Five minutes

From a clean clone, at the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter='!payvol-site' -r run build      # the packages, then this example
cd examples/cbtc
cp .env.example .env                            # NETWORK=testnet by default
```

Ask the registry what cBTC is on that network:

```sh
pnpm refresh-metadata
```

```json
{
  "network": "devnet",
  "registryUrl": "https://api.utilities.digitalasset-dev.com",
  "source": "registry",
  "instrument": { "admin": "cbtc-network::12202a83…03ff", "id": "CBTC", "symbol": "CBTC", "decimals": 10, "paused": false },
  "pinnedFrom": "docs/research/cbtc/fixtures/registry-2026-10-18/devnet-instruments.json"
}
```

This is abridged from a DevNet run on 2026-10-18: `fetchedAt` is left out and the admin is shortened.

Build a request. `--recipient` is the party being paid:

```sh
pnpm create-request --recipient '<payee party id>' --amount 0.0013567821 \
  --expiry 2027-01-01T00:00:00Z --reference INV-CBTC-0001 --qr
```

It prints three things:
- the `canton:` URI;
- the same bytes as a `web+canton:` link;
- the SHA-256 of the request's canonical JSON.

With `--qr` it also draws the QR in the terminal.

Read it back, as the payer's side would:

```sh
pnpm verify-request '<the canton: URI>'
```

It exits `0` when the request reads as cBTC on `NETWORK`, and `1` when it is refused.

## Where cBTC's identity comes from

Nothing in this example is typed by hand.
- **Pinned defaults.** These are read at run time from the registry's own responses, captured on
  2026-10-18 and committed byte for byte under `docs/research/cbtc/fixtures/registry-2026-10-18/`.
- **Every run.** `/registry/metadata/v1/info` and `/registry/metadata/v1/instruments` are read
  again for the cBTC registrar on `NETWORK`.
- **Refreshing.** A registry answer is reused for ten minutes from `out/` (gitignored), then read
  again.
- **When the registry says something different, you get a warning.** That is how a changed id,
  admin or decimals is noticed. BitSafe states these can change with upgrades, and that nothing
  announces it.
- **When the registry cannot be read,** the last answer it gave is used, and failing that the
  capture. Each says which on stderr.

`REGISTRY_URL` and `CBTC_ADMIN` in `.env` override the pinned registry and admin, for when either
has moved.

## What the checks mean

| You see | It means |
|---|---|
| `refused: AMOUNT_BEYOND_DECIMALS` from `create-request` | The amount has more fractional digits than the registry gives cBTC (10 on 2026-10-18). It is refused, not rounded, because a rounded amount is a different request. |
| `AMOUNT_BEYOND_DECIMALS` as a warning from `verify-request` | The same finding on a request someone else built. Reading it back warns rather than refuses. |
| `NOT_THIS_NETWORK` | The instrument is cBTC on another network. The three networks' identities are never mixed. |
| `ADMIN_NOT_CBTC_REGISTRAR` | Something calls itself `CBTC` under a party that is not cBTC's registrar on this network. |
| `INSTRUMENT_PAUSED` | The registry reports cBTC as paused. |
| `the registry could not be read …` | The run used the last known answer or the capture, and names which. BitSafe gives about 90 seconds for an unreachable registry to fail, and this example waits 95. |

## Troubleshooting

- **`NETWORK must be one of mainnet, testnet, devnet`.** Set `NETWORK` in `.env`, lowercase.
- **A long pause, then a fallback warning.** The registry did not answer within 95 seconds. The
  result is still usable, and it says which value it used.
- **`not a full party id`.** `CBTC_ADMIN` must be a whole party, `name::1220` plus 64 hex
  characters.

## Pay, accept, observe

Set `LEDGER_API_URL` and `PARTY_ID` in `.env`. `PARTY_KEY_FILE` is the path to an external party's
Ed25519 key, and is set only if the party is external. `LEDGER_TOKEN_FILE` is set only if your
participant needs a token.

```sh
pnpm pay '<the canton: URI>'          # as the payer
pnpm instructions                     # as the payee: the open offers you can see
pnpm resolve <instructionId> accept   # or reject; the payer can withdraw
pnpm trust-from-updates <offerUpdateId> <acceptUpdateId>   # once, as the payee
pnpm observe '<the canton: URI>' <offerUpdateId> <acceptUpdateId>
```

`pay` works in four steps:
1. It reads the request and refuses it if this network's cBTC cannot pay it.
2. It picks unlocked holdings and asks the registry for the transfer factory.
3. It **prints the transfer it is about to sign**: amount, registrar, both parties in full, the
   deadline and the metadata.
4. It signs only after you type `yes`. Without a terminal it refuses unless you pass `--yes`, which
   you should do only after reading that output.

The transfer carries `splice.lfdecentralizedtrust.org/reason` (the request's reference),
`payvol.xyz/request-digest` and `payvol.xyz/profile` (ADR-0124).

**This example ships no trust policy.** A `TransferTrustPolicy` names the registry's own templates
and package ids. Those differ per network, change with upgrades, and are yours to read, not ours
to guess. `trust-from-updates` derives one from an offer and its acceptance, read on your own
participant. It matches events only by the public interface names, and writes the policy to the
output directory. Read the policy before you rely on it.

`observe` runs `recordFromUpdate` and then `resolveOffer`. It then checks what settled against the
request:
- the digest;
- the receiver;
- the instrument;
- whether the credited amount covers the request.

A rejected or withdrawn offer reads as that, never as a payment.

**Not covered:** a payment that settles on submission, because the payee pre-approved the payer,
creates no offer. `observe` cannot record it yet; this is an open question.

## Sources

- cBTC registry captures and provenance: `docs/research/cbtc/FACTS.md`.
- BitSafe documentation: <https://docs.bitsafe.finance/>, in particular "Instrument ID
  Management" and "Transfer and receive CBTC".
- Test funds (DevNet and TestNet), by party id: <https://cbtc-faucet.bitsafe.finance/>. The receiver accepts the offer.
