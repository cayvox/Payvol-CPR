# LocalNet end-to-end: a real payment, accepted and independently verified

One command is meant to run a full merchant-path payment against a private
Canton LocalNet that it starts and stops itself:

```sh
pnpm install          # once, from the repository root
cd examples/localnet-e2e
git clone https://github.com/digital-asset/cn-quickstart.git localnet-source
git -C localnet-source checkout 5c89291
node run.mjs
```

`localnet-compose.json` mounts the LocalNet configuration from `localnet-source/`,
a checkout of cn-quickstart at `5c89291`, the revision the evidence below was
recorded against. The directory is gitignored.

> **Status: the flow runs, on one machine, and that is one machine.**
>
> All three outcomes — accept, reject and withdraw — ran here on **2026-09-12**
> against a fresh LocalNet with new volumes, new keys and new parties. Update
> ids and what each step proved: [EVIDENCE.md](EVIDENCE.md).
>
> An earlier cold-start failure did not recur: the pinned compose came up healthy first try, all three
> services. Two things had to be right that were not obvious, and both are
> written down in EVIDENCE.md — the compose **pins explicit volume names**, so
> renaming only the Docker project reuses the old ledger; and the SDK reports
> `OpenMiningRound active at current moment not found` until a round's
> `opensAt` has passed, which is readiness rather than a fault.
>
> This is still a **different checkout on the same computer** as the review, not
> an independent second machine, and it is not claimed as one.

## Credit

The payment flow is the September 2026 second review's, adopted from its
harness with only import paths and artifact locations changed. The compose file
keeps the reviewer's `restart: no` on every service: an `on-failure` variant was
tried while chasing the cold start and made no difference, so the copy here
stays faithful to what they ran. The reviewer ran the flow on a fresh
cn-quickstart LocalNet (Canton/Splice 0.6.11). This example exists so that run
is repeatable from a clean clone rather than being a one-time result.

## What it proves

1. Two fresh Ed25519 keys, two new external parties, private keys only on disk
   under `secrets/` (gitignored).
2. 1000 test CC tapped to the payer.
3. A `0.2-draft` Payvol request for 1.5 CC, validated, QR-encoded, re-read from
   pixels by an independent decoder, digest re-derived and matched. The same
   request as v0.1 through the CLI and NDEF, round-tripped.
4. The transfer submitted with `payvol.xyz/request-digest` and `payvol.xyz/profile` metadata
   (ADR-0124). The committed 2026-09-12 run predates that decision and carries
   `payvol.digest` and `payvol.profile`; a capture keeps the keys it recorded.
5. The transfer update read back **independently by id**, the observation
   extracted by `recordFromUpdate` against the trust policy in `trust.mjs`,
   source-hashed and persisted. It is an **offer**: the script asserts
   `lifecycle === 'offered'` and that `toSettlementObservation` refuses it.
6. The recipient accepts with their own key; their holding appears; the offer
   leaves the pending list.
7. The acceptance update read back independently, and proven to consume the
   offer contract and create the recipient's exact holding contract.
8. `resolveOffer()` over the offer record and that acceptance update:
   `lifecycle=settled`, the choice named, the credited holding matching the one
   the recipient now holds, and a settlement time that is the acceptance's and
   not the offer's.
9. `reconcile()` over **that** observation: `amount=exact`, `timing=on-time`,
   `instrument=match`, `receiver=match`,
   `closureReadiness=eligible-for-closure`.

Step 8 is new since the September 12 review. Before it, step 5's record went
straight into step 9, so an offer nobody had accepted reconciled as a payment —
the review demonstrated the consequence by having the recipient **reject** a
second transfer and getting `eligible-for-closure` anyway (A01, ADR-0113).

`trust.mjs` carries the package ids, choice names and result tag this LocalNet
uses, each read from a real update rather than from documentation. A LocalNet
started from a different Splice image deploys different package ids and the
script will refuse every update; that refusal is the policy working, and the
fix is to add the ids from `artifacts/localnet-transfer-update.json` rather than
to loosen the check.

This is the validator transport `docs/WALLET-INDEPENDENCE.md` had carried as
untested since August: exercised on LocalNet, 2026-09-08.

## The two outcomes that are not a payment

`negative-paths.mjs` runs the other half: an offer the recipient **rejects** and
one the sender **withdraws**. For each it checks that the recipient gained
nothing, that the offer left the pending list, and that this library refuses to
turn the offer observation into a payment. Update ids and what each step proved
are in [EVIDENCE.md](EVIDENCE.md).

## The cold start, and what has already been refuted

`run.mjs` brings the stack up and retries the payment while Canton boots. On the
machine that adopted this example, `splice` exits with code 1 after roughly four
minutes and never becomes healthy, so the flow never starts. Measured, so the
next attempt does not repeat it:

| Hypothesis | Verdict |
|---|---|
| Memory pressure (7 GB of limits in a 7.65 GiB VM) | **Refuted.** splice used 337 MiB of its 3 GiB, `OOMKilled: false`, no heap errors in its log |
| `restart: no` was the problem; the reviewer restarted by hand | **Refuted.** With `restart: no`, and with a manual `start splice` once Canton was healthy, splice exited the same way |

What is known rather than guessed: splice is doing real work before it exits
(DSO and SV onboarding tasks complete in its log), and its health check fails as
`Connecting to localhost:2903` timing out after 40s, because the validator API
is not up. The unexplored direction is what the full cn-quickstart compose
starts that `prepare-localnet.py` filters out — it keeps only `postgres`,
`canton` and `splice`.

## What CI would need, and why this is not wired in yet

- Docker with the compose plugin, and the `ghcr.io/digital-asset/decentralized-canton-sync`
  Canton and Splice images at `0.6.11` (several GB on first pull).
- Roughly 4 GB of memory for the three services (limits are set in the compose
  file) and minutes of boot time before the first successful step.
- The runner never touches the network beyond `127.0.0.1` once images are
  pulled, so a self-hosted runner with a warm image cache is the plausible
  shape. A GitHub-hosted runner pays the multi-GB pull every run.

Until that exists, this stays a locally runnable example; the vectors and the
synthetic fixtures in the conformance suite remain the CI-side evidence.
