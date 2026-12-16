# Static-devnet demo runbook

Reproducible steps for any validator operator to run the Payvol M0 settlement demo. Executed
successfully on 2026-08-01 (updateId `122097838979b331f7dd0ec33c940fe0c61dcde275b76e26b1ad6b3d36ff06a0162d`);
captures in `packages/payvol-conformance/fixtures/*-devnet.json`.

## Prerequisites

1. A devnet validator (this run: splice compose 0.6.9, auth disabled, Ledger API 3.5.5).
2. A one-time operator setup: a dedicated externally signed
   demo payer party (key in a local file, never in the repo), a recipient party, minimal CC
   funding, `.env` filled per `.env.example`.
3. Network path to the participant JSON Ledger API. This run used an SSH port forward to the
   validator's loopback nginx and a Host header (see `.env.example`); a directly reachable JSON
   API base URL works the same.

## Run

```bash
pnpm install && pnpm build
cd examples/static-devnet
node dist/demo.js --dry-run   # everything through prepare; no ledger effect beyond reads
node dist/demo.js --live      # one transfer; requires explicit operator approval
```

## What the script does, step by step

1. Reads `.env`; reads the instrument identity AT RUNTIME from the Q4 capture fixture
   (`registry-devnet-scan-cc.json`); nothing hand-typed.
2. Builds the static Payvol request (amount 1.5 CC, reference `PAYVOL-DEMO-<date>`, reason
   carrying the reference, expiry), encodes the `canton:` URI, renders the QR
   (`out/payvol-demo-qr.png`), decodes back, validates: the artifact round trip.
3. Asks the live registry for the transfer factory
   (`POST <scan>/registry/transfer-instruction/v1/transfer-factory`). The registry SELECTS the
   route; this run returned `transferKind=offer` because the recipient holds no
   TransferPreapproval (the payer's preapproval from funding does not apply to receiving).
   The script records whatever the live system returns.
4. Prepares via `POST /v2/interactive-submission/prepare` (Q3 shapes) with the factory's
   disclosed contracts. Version note for Ledger API 3.5.5 with auth disabled: `userId`,
   `packageIdSelectionPreference`, and (on execute) `deduplicationPeriod` must be sent
   explicitly even though the proto marks them optional.
5. DRY RUN STOPS HERE, printing the prepared transaction and hash.
6. Live: signs `preparedTransactionHash` with the demo payer's local ed25519 key
   (`SIGNATURE_FORMAT_RAW`, `signedBy` = the party's namespace fingerprint,
   `SIGNING_ALGORITHM_SPEC_ED25519`), executes via
   `POST /v2/interactive-submission/executeAndWaitForTransaction`.
7. Reconciles AS THE PAYEE: reads the recipient's own active contracts and matches the incoming
   `TransferInstruction` by the reference inside the
   `splice.lfdecentralizedtrust.org/reason` metadata value (private reconciliation; no public
   index involved).
8. Recipient accepts (`TransferInstruction_Accept` with the registry's accept choice context)
   via a standard local-party submission, then the script verifies the recipient holds Amulet.

## Safety

Rules of `SECURITY.md` apply: dedicated demo parties only, key material stays in local files,
no operator credentials, one transfer per approved run, and a submission whose outcome is
unknown is never retried before a read-only state check.

## Notes for other operators

- If your participant runs with auth enabled, supply a token for a user with readAs (prepare)
  and actAs/executeAs (execute) on the demo party, and drop the explicit `userId` field.
- The recipient-accept step needs a user with actAs on the recipient; grant it via user
  management if missing (the script attempts this automatically on PERMISSION_DENIED).
- The reference-in-reason packing is a demo simplification; the artifact carries `reference`
  separately, and a production wallet may map it differently (SPEC section 9).
