# cBTC facts for Payvol

**Status:** registry identities CAPTURED (live) 2026-10-18 on MainNet, TestNet and DevNet. Ledger
behaviour (transfer instruction shape, signatories, accept/reject/withdraw, the one-step path) is
NOT captured: it needs a funded TestNet party, and none was used. Everything below says which of
the two it is.

Method: the brief that started this work (2026-10-18) was treated as a list of leads. Each lead
used here was re-read from the registry itself, from BitSafe's own documentation, or from the
DLC-link source at a pinned tag. Where a lead disagreed with the source, the source is recorded and
the disagreement is listed in §6.

## 1. Captures

Raw bodies are committed byte for byte in `fixtures/registry-2026-10-18/`. `provenance.json`
beside them carries, per file: URL, method, capture time (UTC), HTTP status, byte count and
SHA-256 of the body as received.

| File | What | HTTP | Captured (UTC) |
|---|---|---|---|
| `mainnet-info.json` | cBTC registrar `/registry/metadata/v1/info`, MainNet | 200 | 2026-10-18T11:09:25Z |
| `mainnet-instruments.json` | cBTC registrar `/registry/metadata/v1/instruments`, MainNet | 200 | 2026-10-18T11:09:25Z |
| `testnet-info.json` | same, TestNet | 200 | 2026-10-18T11:09:26Z |
| `testnet-instruments.json` | same, TestNet | 200 | 2026-10-18T11:09:26Z |
| `devnet-info.json` | same, DevNet | 200 | 2026-10-18T11:09:26Z |
| `devnet-instruments.json` | same, DevNet | 200 | 2026-10-18T11:09:27Z |
| `mainnet-usdcx-info.json` | USDCx registrar `/info`, MainNet, re-capture | 200 | 2026-10-18T11:14:24Z |
| `mainnet-usdcx-instruments.json` | USDCx registrar `/instruments`, MainNet, re-capture | 200 | 2026-10-18T11:14:25Z |
| `testnet-tf-v1.json` | cBTC TestNet `transfer-instruction/v1/transfer-factory`, unsigned probe | 400 | 2026-10-18T11:09:52Z |
| `testnet-tf-v2.json` | cBTC TestNet `transfer-instruction/v2/transfer-factory`, same body | 400 | 2026-10-18T11:09:53Z |
| `testnet-tf-request.json` | our probe input (not a capture; see below) | n/a | n/a |

Discovery source for the admin parties and registry URLs:
`https://docs.bitsafe.finance/developers/instrument-id-management.md`, fetched
2026-10-18T11:12:19Z, HTTP 200. Each `/info` response returns the same `adminId` as the URL path,
so the registry confirms the documented party rather than the other way round.

## 2. Instrument identity per network (CAPTURED)

Registry: Digital Asset Utility Registry. Every path is per registrar:
`{REGISTRY_URL}/api/token-standard/v0/registrars/{ADMIN}/registry/...`

| Network | Registry URL | Admin (`instrumentId.admin`) | `id` |
|---|---|---|---|
| MainNet | `https://api.utilities.digitalasset.com` | `cbtc-network::12205af3b949a04776fc48cdcc05a060f6bda2e470632935f375d1049a8546a3b262` | `CBTC` |
| TestNet | `https://api.utilities.digitalasset-staging.com` | `cbtc-network::12201b1741b63e2494e4214cf0bedc3d5a224da53b3bf4d76dba468f8e97eb15508f` | `CBTC` |
| DevNet | `https://api.utilities.digitalasset-dev.com` | `cbtc-network::12202a83c6f4082217c175e29bc53da5f2703ba2675778ab99217a5a881a949203ff` | `CBTC` |

All three admins are 68 hex characters after `::`.

From `/instruments`, identical on all three networks: `name` `"CBTC"`, `symbol` `"CBTC"`,
`decimals` `10`, `paused` `false`, `pauseInfo` `null`, `showAccountInputFields` `false`,
`accountInputFieldsToShow` `["accountId"]`, `nextPageToken` `null`, one instrument per registrar.
`totalSupply` differs per network and moves; it is not a fact to pin.

`supportedApis` (both `/info` and `/instruments`, all three networks): `splice-api-token-metadata-v1`,
`-holding-v1`, `-holding-v2`, `-transfer-instruction-v1`, `-transfer-instruction-v2`,
`-allocation-v1`, `-allocation-v2`, `-allocation-instruction-v1`, `-allocation-instruction-v2`,
`-allocation-request-v1`. Ten entries, each with value `1`.

**These identities can change.** BitSafe: "Instrument IDs can change due to network dynamics,
including DAR upgrades, network migrations, or infrastructure changes. **Never hardcode Instrument
IDs.** Fetch them dynamically from the metadata URL." and "There is currently **no push
notification** when Instrument IDs change." (instrument-id-management.md, fetched above). Its
best practices: refresh every 5 to 15 minutes, warn when the id changes, fetch fresh on startup,
keep the last known good value on failure.

## 3. Same registry as USDCx (CAPTURED)

USDCx MainNet is served by the same host and the same per-registrar path shape
(`registry-mainnet-utilities-usdcx.json`, 2026-07-29, and the re-capture above). Re-captured
2026-10-18: `decimals` still `10`, `paused` `false`. **`supportedApis` changed** between the two
captures: six v1 entries on 2026-07-29, the same ten v1+v2 entries as cBTC on 2026-10-18. Nothing
was told; the registry simply answers differently. This is the drift BitSafe's polling advice is
for.

## 4. What is already on file from DevNet (CAPTURED 2026-09-05, not by this work)

A wallet read-back captured on 2026-09-05, which was a fixture until 2026-10-18 and is now held privately, is a read of the Walley
party's active contracts. It shows that party holding a small cBTC balance and a transfer
preapproval for the cBTC DevNet registrar. That is, a wallet in use holds cBTC preapprovals. The
contract-level detail is deliberately not restated here (see §9).

## 5. Transfer factory probe (CAPTURED, negative)

Body: `testnet-tf-request.json`, the same v1 shape `docs/spike/probe/01-factory-shape.mjs:55-73`
sends, with a synthetic sender `payvol-probe::1220` + 64 zeros, `inputHoldingCids: []`, nothing
signed or submitted.

- v1 answered `400 {"error":"No holdings provided"}`: the route exists and validates, and it will
  not build a choice context without holdings. No `factoryId`, `transferKind` or disclosed
  contract was obtained.
- v2 answered `400 … Unknown field expectedAdmin (known fields are [transfer, actors, extraArgs])`:
  the V2 factory takes a different argument shape. Payvol's V1 shape is not accepted there.

## 6. Leads checked against the source

| Lead (brief, 2026-10-18) | Verdict | Source |
|---|---|---|
| Admin parties and registry URLs per network | CONFIRMED | §2 captures and BitSafe page |
| decimals 10, not paused, v1+v2 advertised (MainNet, TestNet) | CONFIRMED | §2 |
| DevNet "not live-checked" | Now CAPTURED, identical shape | `devnet-*.json` |
| Instrument named "cBTC" | **Differs:** the registry's `name` and `symbol` are both `CBTC` | `*-instruments.json` |
| Two outcomes: offer, or completed on submission for self-transfer and preapproved receiver | CONFIRMED as BitSafe's statement; not observed by us | transfer-and-receive-cbtc.md "How a transfer settles"; canton-lib v0.11.0 `crates/token/src/transfer.rs:560-580` |
| `canton-lib` "always sets" the reason key, empty by default | **PARTIAL:** it inserts `reason: ""` only when the caller passes no `meta`; caller-supplied meta is passed through untouched | canton-lib v0.11.0 `crates/token/src/utils.rs:301-314` |
| `canton-lib` uses `…/reference` and `…/tx-kind` (`merge-split` for self-transfer) | CONFIRMED | `utils.rs:277-279, 316-336` |
| `cbtc-lib` v0.9.0 targets Canton 3.6.1, which rejects top-level `filter`/`verbose` | CONFIRMED as BitSafe's statement | compatibility-and-release-notes.md lines 33, 74, 80-81, 200 |
| `wait_for_transaction_tree` removed | CONFIRMED (canton-lib v0.11.0 notes) | same page, line 202 |
| Registry calls can take about 90 s to fail | CONFIRMED as BitSafe's statement | same page, lines 118, 123 |
| Faucet `cbtc-faucet.bitsafe.finance` gives cBTC and CC | CONFIRMED as BitSafe's statement | developers/cbtc-testnet-guide.md lines 17-23 |
| Brand usage | Guidelines exist; "Use the files exactly as supplied … Not sure your use case is covered? Ask us first" | `https://bitsafe.finance/brand-kit`, fetched 2026-10-18T11:13:34Z, HTTP 200 |
| BitSafe's polling sample reads `response.instrument_id` | **Differs from the live shape**, which is `{"instruments":[…],"nextPageToken":…}` | instrument-id-management.md vs `*-instruments.json` |

Tags read: `DLC-link/canton-lib` `v0.11.0` (tag object `f76c692ff7fb32bddc640b41eb47c6a430b2f84d`),
`DLC-link/cbtc-lib` `v0.9.0` (tag object `d0f6381dfada67c9fd563031ab9fbfdf6f89275c`), via
`gh api repos/<repo>/git/ref/tags/<tag>` on 2026-10-18.

## 7. Ledger behaviour: captured privately (2026-10-18)

A real cBTC flow ran on our DevNet validator: a faucet offer accepted, then three transfers
(offer + accept, offer + reject, offer + withdraw), each read back as payer and as payee with
Holding interface views. The raw updates, the Utility package details and the test report are
**private evidence**, kept outside this repository under the DA Utility licence's confidentiality
terms (§9). The verdicts are public:

| Hypothesis | Verdict |
|---|---|
| H4: Payvol's metadata survives on the Utility Registry transfer instruction | **CONFIRMED** |
| H5: a cBTC `TransferTrustPolicy` is discoverable from ledger events | **CONFIRMED** |
| H6: SPEC's privacy wording holds for cBTC as written | **REFUTED** |
| H8: Token Standard V1 is enough today | **CONFIRMED** (DevNet) |
| H10: the reason key is set and accepted with Payvol's keys present | **CONFIRMED** |

Not run: a transfer that settles on submission (H3, Q15), skipped by decision.

## 8. The test faucet (CAPTURED 2026-10-18)

The page at `https://cbtc-faucet.bitsafe.finance/` configures two backends in its own code,
`devnet` → `https://cbtc-faucet.devnet.bitsafe.finance` and `testnet` →
`https://cbtc-faucet.testnet.bitsafe.finance`. It asks for a "Recipient party" in the form
`party-hint::namespace`, then posts `{recipient_party, amount}` to
`/api/networks/{network}/tokens/{token}/transfers`. The page notes that the recipient must
accept, and that the recipient node must have the DA Utility Registry installed.

`GET /api/networks`, the call the page makes on load, read-only:

| Backend | Captured (UTC) | HTTP | SHA-256 of body | cBTC admin | min | max |
|---|---|---|---|---|---|---|
| devnet | 2026-10-18T16:49:39Z | 200 | `80f39fe414b3bf6fe4107982991e1a685c677fc48b50dbd7d15a430c1f0841a1` | `cbtc-network::12202a83…03ff` (= §2 DevNet) | 0.01 | 1.0 |
| testnet | 2026-10-18T16:49:40Z | 200 | `d7ebb3ab98311ba7c669bd103ebb756f58bb167a0e85695b1032eebbca3d95c4` | `cbtc-network::12201b17…508f` (= §2 TestNet) | 0.001 | 0.001 |

Each backend lists `cbtc` and `beth`, and nothing else. BitSafe's testnet guide says the faucet
also sends CC for gas; the deployed API lists no CC. No transfer has been requested.

## 9. What this page does not contain, and why

On 2026-10-18 Cayvox accepted the licence that comes with the DA Utility Registry DARs, in order
to install them on its DevNet validator. Under that licence, what is
learned from the installed software stays confidential. This page therefore names only:
- public endpoints;
- public BitSafe documentation;
- the Token Standard interfaces (CIP-0056, `splice-api-token-*`);
- verdicts.

It names no Utility package id, template or contract shape. Private evidence exists, and is held
by Cayvox outside the repository.
