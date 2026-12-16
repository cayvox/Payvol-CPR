# One experiment: what does a wallet do with a memo?

## The question

Payvol puts its reference in the transfer's metadata map, under
`splice.lfdecentralizedtrust.org/reason`, and reads it back from there to reconcile. Every wallet
that implements `requestTransfer` carries instead a **single unkeyed string** called `memo`, and
each refuses a map with any other key rather than dropping it silently, which is what their
contract requires.

Reading the published packages cannot settle where that string lands. Console, Nightly and Loop all
forward it to a backend or an extension, and **none of the three client SDKs contains `metadata`,
`reason` or `splice.lfdecentralizedtrust` at all**. It is not knowable from source. It is knowable
from one transfer.

**And this is the first evidence of its kind here.** Every metadata capture in
`packages/payvol-conformance/fixtures/` was produced by our own script building the command through
the Ledger API directly. No wallet has ever written that key in front of us.

## Two things this experiment does not do

1. **It did not change what Payvol sends in order to make a run pass.** This is a separate example
   with its own client, and the Pay flow was left alone for as long as the question was open — it
   sent `meta: { reference }`, which every wallet correctly refused, because their contract is to
   reject a map they cannot carry rather than drop keys silently.

   **That has since changed, and it changed because the experiment answered.** A live devnet
   transfer showed the wallets' single `memo` string landing on
   `splice.lfdecentralizedtrust.org/reason`, the key Payvol already reads, so Pay now sends
   `meta: { memo: reference }` (ADR-0076, `SPEC.md` §8.1a). The order matters: the evidence came
   first and the code followed, rather than the code being bent until a run went green.
2. **It does not drop the reference to get a green run.** A refusal is a result, and gets reported
   verbatim rather than adjusted around.

## What the operator does

```bash
pnpm install
pnpm --filter @payvol/example-wallet-memo click     # opens http://localhost:4500
```

Then, in the page: **press the one button.**

The memo, the recipient, the amount and the instrument are all prefilled and shown before you press
anything, and the wallet is detected rather than chosen, so connecting and sending are one action.

**What is still yours:** approving the transfer inside the wallet. That is the wallet's whole
purpose and is deliberately not automated, because driving it would defeat the experiment. And if
more than one wallet is installed, the page uses the first and offers the others as a small
`use <wallet> instead` button; with only one, there is nothing to choose.

### What he should see

The memo appears at the top of the page before anything happens, in the form
`PAYVOL-TEST-<YYYYMMDDHHMM>`. After approval the panel prints:

```json
{ "SENT": true, "memoAsked": "PAYVOL-TEST-...", "updateId": "1220...", "commandId": "...",
  "payerParty": "...", "recipient": "payvol-demo-recipient::1220..." }
```

**If it refuses instead**, the panel prints the wallet's own message unedited under `SENT: false`.
That is a finding, not a failure of the run: report it as it stands.

## It pays whatever party id you paste

The recipient is **typed, and has no default**. The field stays incomplete and the button stays
disabled until the fingerprint is a full 68 hex characters — the same rule
`packages/payvol-conformance/src/party-ids.test.ts` enforces on the repository, applied before
sending rather than after failing.

**Paying your own party is one option, not the design.** The early runs did it, because a round trip
to yourself needs no second party to exist anywhere and it isolated the question of where a memo
lands. It proves the mechanism and **not the payment**: nothing about value reaching a counterparty,
and nothing about the reference being readable on the receiving side. That is why the recipient is
now pasted (ADR-0077).

**What happens after signing is the recipient's property, not ours.** If they hold a
`TransferPreapproval` the transfer settles immediately. If they do not, it lands as a
`TransferInstruction` they must accept, and nothing moves until they do — measured in our own spike,
not inferred (`docs/spike/00-ENVIRONMENT.md`). The page states both before the press and reports
which happened after, read from the result rather than predicted.

## The last run survives a reload

The capture is the deliverable, so it is kept in this browser's `localStorage` and restored on
refresh — panel, `copy fixture JSON`, and both read-back buttons, exactly as they were. A restored
run is labelled as one, with its memo and timestamp, so it can never be mistaken for a fresh result
(ADR-0078).

## How the metadata gets read back, and the honest answer about it

**The validator path is closed.** `readback` and `probe` still work for anyone holding an
`examples/static-devnet/.env`, and that file exists on neither of our machines, so neither can ask
our participant anything.

**So the page asks the wallet instead**, automatically, right after a successful transfer, through
`client.ledgerApi` on `POST /v2/updates/update-by-id`. Whether that works is **not knowable from the
packages** and is itself part of what the run finds out:

| wallet | can it return the update? |
| --- | --- |
| **Console**, **Nightly** | their adapters forward **any** resource, but only if the extension exposes `ledgerApi` or `request`. Whether a given build does is empirical. |
| **Loop** | **no.** Its `ledgerApi` carries a fixed route list of `/v2/state/acs`, `/v2/state/active-contracts` and `/v2/commands/submit*`, with no updates endpoint at all. It will refuse and say so. |

**If the read-back refuses, that is a worse answer than a refused transfer, not a smaller one.** It
means we can watch a transfer succeed and still not see where the memo landed. The panel prints
`READ_BACK: false` with the wallet's own words and the full raw error, and that gets reported as it
stands.

If it works, the panel prints `metadataFound` — every metadata key and value in the update, by path,
uninterpreted — alongside the whole `update` as evidence for it.

## What each outcome would mean

| the update's metadata contains | what it settles |
| --- | --- |
| `splice.lfdecentralizedtrust.org/reason` = the memo | the value reaches the slot Payvol reads. The **key** still does not survive, so the spec must say how a single string carries a reference, but correlation through a wallet is possible. |
| some other key = the memo | refusing is right and the slot differs. The spec must name the key a conforming wallet writes, and today no wallet writes ours. |
| no metadata at all | the memo never reaches the ledger. It is a wallet display field, and **no wallet can carry Payvol correlation today**, which is a fact the spec has to state rather than a defect to fix. |

Whichever it is, the answer is written down as a fixture rather than as a recollection, and the
spec gets written against it.
