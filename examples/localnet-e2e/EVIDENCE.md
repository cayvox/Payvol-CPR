# A01 live verification — LocalNet, 12 September 2026

> **Superseded in part, 12 September, later the same day.** The follow-up review
> of the 0.4.0 candidate found that a contract id in `receiverHoldingCids` is not
> evidence about the holding it names (R02), and the run below was captured with
> a `WildcardFilter`, so its `CreatedEvent`s carry `interfaceViews: []`. A second
> run was made with the Ledger API asked for the token standard's `Holding`
> interface; its raw updates, run summary and hash manifest are committed under
> [`packages/payvol-conformance/fixtures/localnet-2026-09-12/`](../../packages/payvol-conformance/fixtures/localnet-2026-09-12/),
> and that is the run the tests use. The update ids below remain accurate for
> what they were: the first run, which proved the lifecycle and refused the
> conversions.

The three transfer outcomes, run against a real ledger with **this** code. This
is A01's acceptance criterion from the third review: *pending → accept, pending → reject,
pending → withdraw*, with no pending, rejected or withdrawn offer producing
closure eligibility.

**Environment.** Canton/Splice `0.6.11`, the cn-quickstart configuration pinned
at `5c89291` that the review used, in Docker project
`payvol-a01-fresh-20260912` with **new volumes**, two **new** Ed25519 keys and
two **new** external parties. Everything bound to `127.0.0.1`. Test CC, not
DevNet and not MainNet. Run on the maintainer's macOS arm64
machine — a different checkout on the same computer as the review, which is not
a second-machine verification and is not claimed as one.

| | |
|---|---|
| payer | `payvol-e2e-payer::1220857cadac1823b601ccf2706bffc984ae4ec928d72194e422e8e6952ec98f95ac` |
| payee | `payvol-e2e-payee::122062bf4206893b29118c8389d64dd17ac893f7806dcabdeeafe4b0dfeed306391d` |

## pending → accept · `localnet-e2e.mjs`

| | |
|---|---|
| offer update | `122081585b315dece95b122adcf495e02d74fb33ec80caed28a3084c16f9f00e8af7` |
| accept update | `12208b825dc7a6da80741234de96e4ff4c44b3105f0484708b69d042b3c5cadac223` |
| `lifecycle` after the offer | **`offered`**, `offeredAt` `2026-09-12T17:10:38.866246Z` |
| `toSettlementObservation` on it | refused |
| `lifecycle` after `resolveOffer` | **`settled`**, `effectiveAt` `2026-09-12T17:10:40.952009Z` |
| choice / result tag | `TransferInstruction_Accept` / `TransferInstructionResult_Completed` |
| credited holding | `0004f7fa289b327d3a1e5f23cfca28cf3add…`, created in that update |
| payee holding afterwards | `1.5000000000` CC |
| `reconcile` | `eligible-for-closure`, `flags: []` |

The settlement time is the **acceptance's**, two seconds after the offer's. That
difference is the finding: before this change the record carried the offer's
time under the name "effective settlement time".

## pending → reject · `negative-paths.mjs`

| | |
|---|---|
| offer update | `1220149ecc30a32b2663c7e618686257ba133bc97e863e4d03df13840b5a7cf3d46a` |
| reject update | `12208c4b5a7d7d03025c9b6a68c23adab6deb983f7c372cd7357df99bd670f8cf35b` |
| choice | `TransferInstruction_Reject` |
| `lifecycle` after `resolveOffer` | **`rejected`** |
| `toSettlementObservation` | refused |
| payee holdings | **unchanged**, contract for contract |
| pending list | the offer is gone |

## pending → withdraw · `negative-paths.mjs`

| | |
|---|---|
| offer update | `122085d41a1ff511fdda975e1a8447bc555cb3dc9abc3a30d9a0dc2cbe58dbd74dd5` |
| withdraw update | `122058ace59e34a4bc61b9aed6398457ff10c467b53ccbfc8dcc6335d189d143e839` |
| choice, **read from the update** | `TransferInstruction_Withdraw` |
| `lifecycle` after `resolveOffer` | **`withdrawn`** |
| `toSettlementObservation` | refused |
| payee holdings | **unchanged** |
| pending list | the offer is gone |

The withdraw choice name had never been observed on any network we had run, so
`trust.mjs` listed none and a withdrawal read as `unknown` — which cannot close
anything either. This run read the name out of the ledger's own update, and
`trust.mjs` now carries it with that update id beside it. The first pass of this
script ran with the name absent and confirmed the `unknown` reading; the second
ran with it present and confirmed `withdrawn`. Both refuse conversion to a
settlement observation, which is the property that matters.

## The second run, with the credited holding's own view

After R02, the same three flows were run again with the Ledger API asked for the
token standard's `Holding` interface, so a credited holding states its own owner,
instrument and amount instead of only appearing as a contract id. Those raw
updates, the run summary and a SHA-256 manifest are committed under
[`packages/payvol-conformance/fixtures/localnet-2026-09-12/`](../../packages/payvol-conformance/fixtures/localnet-2026-09-12/)
and are what `localnet-evidence.test.ts` runs against.

| | update | what the view said |
|---|---|---|
| accept | `1220c27ce5bfa3b6ba3e81f7079557713153b278f96a500496b27862cabe2383cac9` | owner = the payee, `1.5000000000` Amulet |
| reject | `1220c06e7de607c0a23bf0dc1ad27bc350673913f563c30d672bbabdd79b08ea40b2` | no holding credited |
| withdraw | `1220af5c679589b7b43b92dbdef4c03834896266d2c6c2ebc8aacb04a6d45b54f0f9` | no holding credited |

Two things had to be measured to get that view at all. The Ledger API returns it
**only when the query asks for the interface** — a wildcard filter alone comes
back with `interfaceViews: []`, which is why the first run above could not be
used for it. And the interface filter wants a package **name** with a leading
`#`: given a package id it answers
`INVALID_FIELD … Received an identifier with package ID …, but expected a package name`.

The interface id in the view, `718a0f77…`, is also **not** the one the wallet SDK
carries as a constant for the same interface (`b4189e44…`). It was read from the
ledger, which is the only reason it is in `trust.mjs`.

## What this does not show

- **One machine.** A different checkout on the maintainer's computer is not an
  independent second machine, and nothing here is claimed as one.
- **LocalNet, not DevNet or MainNet.** The package ids in `trust.mjs` are this
  network's; another network runs others.
- **No adversarial case.** These are the three ordinary outcomes. A malicious
  registry, a competing template, and a pruned history are not exercised here.
- **The withdraw name is one network's.** It is now measured rather than
  guessed, which is a different claim from it being universal.

## Reproducing

```sh
docker compose -p payvol-live -f localnet-compose.json up -d
# Wait for a mining round whose opensAt has passed; the SDK reports
# "OpenMiningRound active at current moment not found" until then, and that is
# readiness, not a fault:
curl -s -XPOST localhost:5012/api/scan/v0/open-and-issuing-mining-rounds \
  -H 'content-type: application/json' \
  -d '{"cached_open_mining_round_contract_ids":[],"cached_issuing_round_contract_ids":[]}'

node setup-wallets.mjs && node localnet-e2e.mjs && node verify-accept.mjs
node negative-paths.mjs
```

**`localnet-compose.json` pins explicit volume names.** Changing only the Docker
project name reuses the same volumes, so the ledger is not fresh — change the
`volumes[*].name` entries too. That cost one run here before it was noticed.
