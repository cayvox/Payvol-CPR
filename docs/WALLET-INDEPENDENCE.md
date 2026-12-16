# What Payvol depends on, and what merely carries it

A correction worth stating precisely, because the evidence gathered in the first week of September
2026 came almost entirely through wallets and it would be easy to read the standard as depending on
them.

**It does not. Every key and every route Payvol relies on is Canton's or CIP-0056's.**

## The claim

| what Payvol needs | whose it is |
|---|---|
| `splice.lfdecentralizedtrust.org/reason` | **CIP-0056's** — the standard's own metadata key, "used to communicate a human-readable reason for calling a choice" |
| `EventLog_HoldingsChange`, and the reference on its transfer leg | **the Token Standard's** own event |
| `POST /v2/updates/update-by-id` with `TRANSACTION_SHAPE_LEDGER_EFFECTS` | **Canton's** JSON Ledger API |
| `Transfer.meta.values` as the attachment point | **CIP-0056's** `TransferFactory_Transfer` |

None of those is a wallet's. A wallet is a way of **reaching** them.

**The proof is already in the fixtures, and it predates every wallet run.** The 2026-08-01 capture
(`packages/payvol-conformance/fixtures/reconciliation-devnet.json`) records its own method:

> via SSH tunnel to the validator JSON Ledger API (Host `json-ledger-api.localhost`)

No wallet was involved. The reference was written to `…/reason` and matched on the payee side by
reading the validator directly. Everything the September runs added was evidence that a **wallet**
can also reach it — not evidence that a wallet is required.

### Two wallets have now reached it, which is what the caveat asked for

**2026-09-06.** A Payvol request was issued on Request, paid from **5N Loop** through Pay to a
**Cauri** devnet party, and Cauri — connected on Match — showed it **matched with no update id
typed**. Update id
`12202ffc48077c4b94df5c7018f58cd75d1f9de1c0f1e2d26824772943fc3a4adbfa`.

The September evidence had run entirely through **Walley's** proxy, and it was recorded with the
caveat that it generalises only when a second deployment answers the same way. It has:

| | Walley, 2026-09-05 | Cauri, 2026-09-06 |
|---|---|---|
| vendor | K2F Labs | Cauri |
| transport | the wallet's own provider, not the kit's `ledgerApi` | the same shape |
| route | `update-by-id`, `LEDGER_EFFECTS` | discovery, then the same read |
| metadata key | `splice.lfdecentralizedtrust.org/reason` | the same |
| result | reference read back from the payee's own event log | matched, with no id supplied |

**Two vendors, two proxies, one route, one key, one result.** That is the claim above stopping being
a property of one deployment.

**AND IT IS WEAKER EVIDENCE THAN THE FIRST, WHICH MATTERS MORE THAN THE HEADLINE.** The Walley run
is committed as a fixture and can be replayed and diffed. This one is an update id and a screen: no
payload was captured, so nothing in it is reproducible by a reader. It is recorded as observed and
unfixtured because that is what it is. Unverified alongside it: whether the two proxies front
**distinct Canton participants**. Two vendors is two deployments for the purpose of wallet
independence; it is not two participant API versions, which is a separate open question.

**What is still untested is now a list rather than a category.** Not "any second deployment" —
**Console**, **Nightly**, and the **devnet** validator specifically: the validator transport itself
was exercised on LocalNet on 2026-09-08 (see below).

## What IS wallet-dependent today, and why neither is the standard's fault

**On the pay side: CIP-0103 has no intent verb.** There is no standard method for "here is a
transfer I want authorised". Each wallet exposes its own — `requestTransfer` in PartyLayer's
adapters, mapped onto Console's, Nightly's and Loop's separate SDK calls — and each carries a single
unkeyed `memo` string rather than a metadata map (`SPEC.md` §8.1a). So handing a request to a wallet
is per-wallet work. That is a gap in the *connection* standard, not in Payvol and not in CIP-0056.

**On the match side: individuals do not run validators.** A merchant reads their own participant,
which is the arrangement the Ledger API is designed for and the one the 2026-08-01 capture used. A
person paying from a browser has no participant of their own, so their only route to the same query
is their wallet's proxy. That is a deployment fact about who operates infrastructure, not a property
of the read.

## What follows for the code

**Match takes a read source, and the source is a transport.** The same query — `update-by-id` with
`LEDGER_EFFECTS`, filtered to the reader's party — runs against either:

- a **connected wallet's `ledgerApi`**, which is what a person paying from a browser has, or
- a **configured validator endpoint**, which is what a merchant has and what the first capture used.

**No wallet is named anywhere in Match.** Walley is one implementation of the wallet transport and
must be substitutable without Match changing. The screen says **which source is in use**, because
"read from your own validator" and "read through your wallet's proxy" are different trust statements
and a reader is entitled to know which one they are looking at.

**The discovery question applies to both.** Whether updates can be *listed* by party — as opposed to
fetched by a known id — is a separate capability, and each transport has to be asked separately: a
validator may permit a range query that a wallet proxy declines, and the answer decides whether
Match polls or reconciles what it is handed.

## The validator transport: exercised, on LocalNet, 2026-09-08

**This section said "untested since 2026-08-01" until the second independent review ran it**
in September 2026. On a fresh cn-quickstart LocalNet (Canton/Splice 0.6.11), with fresh
Ed25519 keys and new external parties, the full merchant path ran end to end: a 1.5 test CC
transfer carrying `payvol.digest`/`payvol.profile` metadata, the transfer update read back
**directly from the participant's JSON Ledger API by id** — no wallet proxy anywhere in the path —
the observation extracted by `recordFromUpdate`, recipient acceptance signed with the recipient's
own key, and the acceptance update independently proven to consume the offer and create the
recipient's `1.5000000000` CC holding. Reconciliation over the persisted observation:
`eligible-for-closure` with every axis matched.

| Ledger evidence (LocalNet ids) | |
|---|---|
| Transfer update | `1220a157517ffc8ed0d02baea8cfaef1d38ce7a17e5b1e37901fa9897b008ce269a7` |
| Accept update | `1220dca9433d631dbe0d67de51d4f8815aaee06e1c670003babcef3c0c9868280661` |
| Tap update | `12202de2a3e33511e53e40650d7080e01c85304f8f393669ae467bb87542c881619b` |

The flow is adopted as `examples/localnet-e2e/`, with the reviewer's scripts and their generated
compose file. **The payment is verified; the one-command cold start is not yet reproduced on a
second machine** — three attempts had `splice` exit before its health check, with two hypotheses
already refuted and recorded in that example's README. So this section rests on the reviewer's run
and its ledger evidence, not on a run of our own.

**What this does and does not close.** `update-by-id` with `LEDGER_EFFECTS` against a participant
we operate answers the same shape the wallet proxies answered, on LocalNet. It is not devnet: the
review's devnet attempt met HTTP 403 at the sequencer allow-list, so "the same against the public
devnet validator" remains open, along with live refunds, cancellations and cross-validator reads.
The untested list is now **Console, Nightly, and the devnet validator specifically** — LocalNet has
taken the category off the table.

Everything measured in September went through a wallet's proxy. That was the right thing to measure,
because it is the harder case and the one a person paying from a browser is stuck with. But a
merchant does not use a wallet proxy. They read their own participant, which is what the Ledger API
is designed for, and it is the arrangement the first capture used.

**What it needs, precisely:**

- **a validator with a party on it** — a participant we can reach, with a party that is a
  stakeholder in the payments being read, since Canton will correctly refuse a read for a party with
  no stake (`docs/WALLET-FINDINGS.md` §14)
- **a `.env` reaching it** — the credentials and host that `examples/static-devnet` consumes

**Our first capture had exactly that** and recorded it in its own provenance: *"via SSH tunnel to the
validator JSON Ledger API (Host `json-ledger-api.localhost`)"*. **Neither machine has it now.** The
tunnel is gone and the `.env` exists on no development machine, which is why every subsequent run
went through a wallet.

**What stays unknown until it comes back:**

- whether `update-by-id` with `LEDGER_EFFECTS` answers the same way against a participant we operate
  — very likely, since that is the API the route belongs to, but *likely* is not *measured*
- whether **discovery** works there. A validator may well permit `/v2/updates/flats` or `/trees`
  range queries that a wallet proxy declines, and if it does, **Match polls for a merchant and
  reconciles-what-it-is-handed for an individual** — two different screens from one abstraction.
  This is the single most valuable open measurement, because it decides Match's shape for the user
  the product is aimed at.
- whether a second participant's API version exposes `transaction-tree-by-id`, which 404s on the one
  we measured (§25)

**This is recorded as a gap, not a risk.** Nothing about the design depends on the answer — the read
source is a transport and the validator one is a drop-in by construction. What depends on it is
whether we can say the merchant path *works*, and today we can only say it *worked once, in August,
before the tooling changed*.
