# The Payvol M0 demo: what it proves and how to reproduce it

Payvol: an open payment request standard for the Canton Network. This page indexes the M0
demo evidence (ADR-0012).

## What happened

On 2026-08-01 a static Payvol request was built, shared, decoded, and **settled on Canton
devnet**, then reconciled by the payee, end to end:

1. **Built**: recipient, devnet Canton Coin instrument (read at runtime from the Q4 registry
   capture, never hand-typed), amount 1.5 CC, reference `PAYVOL-DEMO-2026-08-01`, reason
   carrying the reference, expiry.
2. **Shared**: encoded to a `canton:` URI, rendered as a QR, decoded back, validated; the
   round trip is byte-stable (the artifact layer's core guarantee).
3. **Settled**: the live registry's transfer factory selected the `offer` route (recorded from
   the live response, not assumed); the transfer was prepared via the Ledger API interactive
   submission service, signed locally by the payer's own external ed25519 key (clear
   two-step prepare/sign/execute; the participant never held the key), and executed.
   Ledger update id: `122097838979b331f7dd0ec33c940fe0c61dcde275b76e26b1ad6b3d36ff06a0162d`.
4. **Reconciled**: the payee located the incoming transfer by matching the reference inside
   the `splice.lfdecentralizedtrust.org/reason` metadata value against its OWN ledger view
   (private reconciliation; no public index), then accepted, and now holds the Amulet.

## Why there is no public explorer link

Checked live on 2026-08-01 (ADR-0012's acceptance criterion says verify, not assume): the
devnet Scan explorer answers HTTP 403 to the public internet for its UI and update endpoints;
only the token-standard registry metadata endpoints are public. Independent of that gating,
Canton's sub-transaction privacy narrows who reads the transfer. Measured on devnet on 2026-08-27
for the direct transfer-instruction path, the reader set is the payer, the payee and the
instrument's registry admin, which is a signatory; a party that took no part gets
`UPDATE_NOT_FOUND` (`docs/spike/04-VISIBILITY.md`).
What IS publicly verifiable about the demo instrument: the devnet CC registry metadata
(`packages/payvol-conformance/fixtures/registry-devnet-scan-cc.json`, re-fetchable by anyone).

## Evidence

| Artifact | Where |
|---|---|
| Reproducible script + runbook | `examples/static-devnet/` (`RUNBOOK.md`) |
| Real prepared-submission response (Q3 live evidence) | `packages/payvol-conformance/fixtures/interactive-submission-prepare-devnet.json` |
| Execute result (update id) | `.../interactive-submission-execute-devnet.json` |
| Payee reconciliation matches | `.../reconciliation-devnet.json` |
| Recipient accept | `.../transfer-accept-devnet.json` |
| Try-it-yourself playground | `examples/playground/` (live settlement proof section) |
| Recording of the run | RESERVED: the maintainer's screen capture lands here |

## Reproduce it

See `examples/static-devnet/RUNBOOK.md`: any validator operator with a funded demo party can
run `--dry-run` first and `--live` after explicit approval. One transfer per approved run.
