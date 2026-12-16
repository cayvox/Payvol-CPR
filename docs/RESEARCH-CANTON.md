# Payvol: Canton Research Log

> **Formerly CPR (Canton Payment Request), renamed Payvol on 2026-07-29, see ADR-0013.** Dated
> entries below keep the name that was current when they were written; "CPR" in an entry dated
> before the rename refers to what is now Payvol.
>
> Living record of how the Canton-side OPEN questions (`ROADMAP.md §6`, `SPEC.md §13`) are
> resolved. **0 varsayım:** every external claim cites a **primary source** (`repo@commit:path`
> or an official doc URL), and every claim about the **live system** is backed by a **captured
> real artifact** (network + date + provenance). Anything lacking both is **OPEN** or **BLOCKED**,
> never filled from memory.
>
> Status legend: `OPEN` · `VERIFIED <date>` (source-verified) · `BLOCKED: <what's missing>`.
> A source-verified interface whose *live* counterpart isn't yet captured is marked
> **VERIFIED (source) / live-confirmation PENDING**.

---

## Q2 — Token Standard (CIP-0056): transfer/allocation interface + `reason` metadata key

**Status:** VERIFIED (source) 2026-06-19 · live registry confirmation PENDING (devnet capture).

### Primary sources
- **CIP-0056 "Canton Network Token Standard"** (Status: Final, approved 2025-03-31; License CC0-1.0) —
  `canton-foundation/cips@d67aa3e:cip-0056/cip-0056.md`
  (https://github.com/canton-foundation/cips/blob/d67aa3e5434d20e450013e841b6ce2d7c1430838/cip-0056/cip-0056.md).
  (The `splice` README links the same registry as `global-synchronizer-foundation/cips`; treated as
  the same CIP registry — the commit above is the copy actually read.)
- **Token-standard Daml interfaces**, all at `hyperledger-labs/splice@fcdadce` (commit
  `fcdadce8d8e26d25a60b0e35544aca0f2a060ec5`), which CIP-0056 §Implementation names as the
  implementation home (`token-standard/` directory):
  - `token-standard/splice-api-token-transfer-instruction-v1/daml/Splice/Api/Token/TransferInstructionV1.daml`
  - `token-standard/splice-api-token-allocation-instruction-v1/daml/Splice/Api/Token/AllocationInstructionV1.daml`
  - `token-standard/splice-api-token-allocation-v1/daml/Splice/Api/Token/AllocationV1.daml`
  - `token-standard/splice-api-token-holding-v1/daml/Splice/Api/Token/HoldingV1.daml`
  - `token-standard/splice-api-token-metadata-v1/daml/Splice/Api/Token/MetadataV1.daml`

### Verified finding
1. **`reason` metadata key — confirmed exactly as `SPEC.md §8` recorded it.** CIP-0056 defines the
   namespace `splice.lfdecentralizedtrust.org/` and the optional key
   **`splice.lfdecentralizedtrust.org/reason`** — "used to communicate a human-readable reason for
   calling a choice. Registries, apps, and wallets should use this …" (cip-0056.md §"Metadata",
   lines ~339–348). The SPEC's "to confirm" qualifier can be dropped.
2. **Transfer entry point.** `interface TransferFactory` exposes
   `nonconsuming choice TransferFactory_Transfer : TransferInstructionResult` with fields
   `expectedAdmin : Party`, `transfer : Transfer`, `extraArgs : ExtraArgs`, controlled by
   `transfer.sender` (TransferInstructionV1.daml lines ~175–199). The resulting
   `TransferInstruction` carries Accept/Reject/Withdraw/Update choices.
3. **`Transfer` record** (TransferInstructionV1.daml lines ~13–43):
   `sender : Party`, `receiver : Party`, `amount : Decimal`, `instrumentId : InstrumentId`,
   `requestedAt : Time`, `executeBefore : Time`, `inputHoldingCids : [ContractId Holding]`,
   `meta : Metadata`.
4. **Allocation (DvP) entry point.** `interface AllocationFactory` exposes
   `nonconsuming choice AllocationFactory_Allocate : AllocationInstructionResult`
   (AllocationInstructionV1.daml line ~97); settlement is modelled by `interface Allocation`
   (AllocationV1.daml), with `SettlementInfo` carrying `executor`, `settlementRef`, `requestedAt`,
   `allocateBefore`/`settleBefore`, and `meta`.
5. **`InstrumentId` is structured, not a single opaque string** (HoldingV1.daml lines ~12–16):
   ```daml
   data InstrumentId = InstrumentId with
       admin : Party   -- the registry/issuer admin party
       id : Text       -- the instrument id string
   ```
   → A CPR `instrument` must carry **both** the registry `admin` party and the `id`. This drives a
   spec change (below) and an M1 code follow-up. See **ADR-0011**.
6. **`Metadata`** is `data Metadata = Metadata with values : TextMap Text` (MetadataV1.daml line ~63).
   The `reason` is one entry in `meta.values`.

### Live evidence
- **CAPTURED 2026-07-29 (folds back from Q4).** A real registry confirms the source-verified
  interface: devnet Canton Coin's `/registry/metadata/v1/info` + `/instruments`
  (`scan.sv.dev.global.canton.network.digitalasset.com`, HTTP 200, unauthenticated) report
  `admin` = `DSO::1220be58...471a`, `id` = `Amulet`, and `supportedApis` naming the
  `splice-api-token-*` interfaces, including `transfer-instruction-v1` (the verified entry point)
  and the v2 variants (CIP-0112). MainNet captures (USDCx, a test registrar) agree on the shape.
  Fixtures in `packages/payvol-conformance/fixtures/`; details in the Q4 entry. The earlier
  VPN-only note was wrong for these endpoints: they answered publicly.

### Resolution
- `SPEC.md`: §2 (Instrument/Terminology), §6 (`instrument` field), §8 (Token Standard mapping) updated
  with the verified entry points + the `reason` key (qualifier dropped) + the `InstrumentId` shape.
- `ROADMAP.md`: **ADR-0004** moved from "exact interface to confirm" → confirmed entry points;
  **ADR-0011** added (instrument identity is structured `{admin, id}`; CPR representation + the
  `cpr-core` type change are an **M1 mapping follow-up**); §6 Q2 → VERIFIED (source) / live PENDING.

---

## Q3, Ledger API prepared transaction (interactive submission, `JsPrepareSubmission*`)

**Status:** VERIFIED (source) 2026-07-29 · **live evidence CAPTURED 2026-08-01** (devnet demo run).

### Live evidence (captured 2026-08-01, devnet demo)

The verified shapes were exercised end to end against the live devnet participant (Ledger API
3.5.5, JSON API through the validator's nginx): a real `JsPrepareSubmissionResponse`
(`preparedTransaction` + `preparedTransactionHash` + `hashingSchemeVersion`) is captured in
`packages/payvol-conformance/fixtures/interactive-submission-prepare-devnet.json`, and the
externally signed `executeAndWaitForTransaction` result (updateId
`122097838979b331f7dd0ec33c940fe0c61dcde275b76e26b1ad6b3d36ff06a0162d`) in
`interactive-submission-execute-devnet.json`. Signature accepted exactly as source-verified:
raw ed25519 over the base64-decoded hash, `SIGNATURE_FORMAT_RAW`,
`SIGNING_ALGORITHM_SPEC_ED25519`, `signedBy` = the external party's namespace fingerprint.
Version quirks recorded (3.5.5, auth disabled): `userId`, `packageIdSelectionPreference`, and
`deduplicationPeriod` (execute) are required by the JSON layer even where the proto says
optional. The registry's factory endpoint selected `transferKind=offer` for an
un-preapproved recipient; the accept leg and payee-side reconciliation by the reason-metadata
reference are captured in `transfer-accept-devnet.json` and `reconciliation-devnet.json`.

### Primary sources

All at `digital-asset/canton@f38708c` (commit `f38708ca65f04c2a6c58443e1b74a64b97aec8d8`, dated 2026-06-18):

- **gRPC proto:** `community/ledger-api-proto/src/main/protobuf/com/daml/ledger/api/v2/interactive/interactive_submission_service.proto`
- **Signature shapes:** `community/ledger-api-proto/src/main/protobuf/com/daml/ledger/api/v2/crypto.proto`
- **JSON Ledger API wrapper:** `community/ledger/ledger-json-api/src/main/scala/com/digitalasset/canton/http/json/v2/JsInteractiveSubmissionService.scala`
- **JSON API OpenAPI definition:** `community/ledger/ledger-json-api/src/test/resources/json-api-docs/openapi.yaml` (title "JSON Ledger API HTTP endpoints", version 3.6.0-SNAPSHOT)
- **ByteString JSON encoding:** `community/ledger/ledger-json-api/src/main/scala/com/digitalasset/canton/http/json/v2/JsSchema.scala` lines ~405-419

### Verified findings

1. **The service.** `com.daml.ledger.api.v2.interactive.InteractiveSubmissionService` provides the
   two-step externally signed flow: "1. prepare transaction from commands, 2. submit the prepared
   transaction. This gives callers the ability to sign the daml transaction with their own signing
   keys" (proto lines ~23-41). RPCs: `PrepareSubmission`, `ExecuteSubmission` (async),
   `ExecuteSubmissionAndWait`, `ExecuteSubmissionAndWaitForTransaction`. Prepare requires only
   `readAs` scope for the submitting party; Execute requires `actAs`/`executeAs` plus "a signature
   of the transaction from the submitting external party".
2. **`PrepareSubmissionRequest`** (proto lines ~118-234). Fields: `user_id` (optional with user
   token), `command_id` (required), `commands` (required non-empty; "Only single command
   transaction are currently supported"), `min_ledger_time`, `max_record_time` (optional
   time-to-live bound of the prepared tx), `act_as` (required non-empty; read authorization is
   sufficient because the RPC "merely prepares a transaction and does not execute it"), `read_as`,
   `disclosed_contracts`, `synchronizer_id` (optional, chosen by the node if unset),
   `package_id_selection_preference`, `verbose_hashing`, `prefetch_contract_keys`,
   `estimate_traffic_cost`, `hashing_scheme_version` (defaults to `HASHING_SCHEME_VERSION_V2`),
   `taps_max_passes`.
3. **`PrepareSubmissionResponse`** (proto lines ~246-275):
   - `prepared_transaction : PreparedTransaction` (required). The proto is explicit: "Clients MUST
     display the content of the transaction to the user for them to validate before signing the
     hash if the preparing participant is not trusted." This is the primary-source anchor for CPR's
     clear-signing MUST (SPEC §10).
   - `prepared_transaction_hash : bytes` (required non-empty). "This is what needs to be signed by
     the party to authorize the transaction. Only provided for convenience, clients MUST recompute
     the hash from the raw transaction if the preparing participant is not trusted."
   - `hashing_scheme_version` (required; enum: `HASHING_SCHEME_VERSION_V2 = 2`,
     `HASHING_SCHEME_VERSION_V3 = 3`; value 1 is reserved and unsupported).
   - `hashing_details` (optional, debug only), `cost_estimation` (optional).
4. **Signing flow for external parties.** The payer signs `prepared_transaction_hash`; signatures
   travel in `ExecuteSubmissionRequest.party_signatures : PartySignatures`, which is
   `repeated SinglePartySignatures { party : string, signatures : repeated Signature }`
   ("currently, only single party submissions are supported", proto lines ~277-311). A `Signature`
   (crypto.proto lines ~73-88) is `{ format : SignatureFormat, signature : bytes, signed_by :
   string (key fingerprint), signing_algorithm_spec : SigningAlgorithmSpec }`; algorithms include
   `SIGNING_ALGORITHM_SPEC_ED25519`, `..._EC_DSA_SHA_256`, `..._EC_DSA_SHA_384`; formats include
   `SIGNATURE_FORMAT_DER` (ECDSA) and `SIGNATURE_FORMAT_CONCAT` per RFC 8032 for Ed25519.
5. **`ExecuteSubmissionRequest`** (proto lines ~297-351): `prepared_transaction`,
   `party_signatures`, `deduplication_period` (oneof `deduplication_duration` |
   `deduplication_offset`), `submission_id` (required, typically a random UUID per retry),
   `user_id`, `hashing_scheme_version` (required), `min_ledger_time`.
   `ExecuteSubmissionResponse` is empty; completion arrives via the completion stream. The
   `AndWait` variants return `update_id` + `completion_offset`, or the full `Transaction`.
6. **`PreparedTransaction` internals** (proto lines ~519-666): `transaction : DamlTransaction`
   (versioned nodes, roots, node seeds) + `metadata : Metadata` (`submitter_info`,
   `synchronizer_id`, `mediator_group`, `transaction_uuid`, `preparation_time`,
   `input_contracts`, optional `min/max_ledger_effective_time`, `max_record_time`). The proto
   splits metadata into a signed part and an unsigned part.
7. **Timing window.** If the transaction depends on time it "**must** be signed and submitted
   within a time window around the ledger time assigned to the transaction during the prepare
   method", usually around 1 minute; if it does not depend on time, the window is bound by the
   preparation time with a configurable, much larger skew "in the order of hours" (proto,
   `MinLedgerTime`, lines ~497-517). This bounds how long a payer can hold a prepared dynamic CPR
   before signing.
8. **JSON Ledger API endpoints** (openapi.yaml lines ~2177-2311; JsInteractiveSubmissionService.scala):
   `POST /v2/interactive-submission/prepare`, `POST /v2/interactive-submission/execute`, plus
   `executeAndWait`, `executeAndWaitForTransaction`, and `GET .../preferred-package-version`,
   `POST .../preferred-packages`.
9. **`JsPrepareSubmissionRequest`** (JSON, camelCase; OpenAPI marks `commandId`, `commands`,
   `actAs` as required; the Scala case class defaults the rest): `userId`, `commandId`,
   `commands`, `minLedgerTime`, `actAs`, `readAs`, `disclosedContracts`, `synchronizerId`,
   `packageIdSelectionPreference`, `verboseHashing`, `prefetchContractKeys`, `maxRecordTime`,
   `estimateTrafficCost`, `tapsMaxPasses`, `hashingSchemeVersion` (string enum, default
   `HASHING_SCHEME_VERSION_V2`).
10. **`JsPrepareSubmissionResponse`** (JSON; required: `preparedTransaction`,
    `preparedTransactionHash`, `hashingSchemeVersion`): `preparedTransaction` and
    `preparedTransactionHash` are the serialized proto bytes and the hash, both encoded as
    **Base64 strings** (JsSchema.scala `encodeByteString`/`decodeByteString`, lines ~405-419);
    `hashingSchemeVersion` is a string enum; `hashingDetails` and `costEstimation` optional.
    `JsExecuteSubmissionRequest` requires `preparedTransaction`, `partySignatures`,
    `submissionId`, `hashingSchemeVersion`.
11. **Naming.** The JSON API case classes are `JsPrepareSubmissionRequest` /
    `JsPrepareSubmissionResponse` / `JsExecuteSubmissionRequest`. Earlier repo docs said
    "`JsPrepareSubmission`"; the precise names above supersede that shorthand.

### Live evidence

- **PENDING (devnet).** A captured real `/v2/interactive-submission/prepare` response (network,
  date, provenance) is produced in the devnet demo task and will be recorded here and as an L3
  conformance fixture when it exists.

### Resolution

- `SPEC.md`: §2 (Prepared transaction), §7.2 (dynamic flow), §8 (prepared-tx bullet), §13 (Q3 row)
  updated with the verified shapes; the `GET <url>` display-response schema stays OPEN (it is a CPR
  protocol design choice, not a Canton fact).
- `ROADMAP.md`: §6 Q3 row updated to VERIFIED (source) / live capture PENDING; §7 progress entry
  added (2026-07-29).

---

## Q1, `canton:` scheme: collision check + native vs `web+canton:`

**Status:** Research VERIFIED (source) 2026-07-29. The remaining part of Q1 is not a research
question but a community decision (native `canton:` vs `web+canton:` registration), flagged for
cip-discuss. ADR-0002 stays PROPOSED until that review.

### Primary sources

- **WHATWG HTML Standard**, "Custom scheme handlers: the `registerProtocolHandler()` method"
  (section id `custom-handlers`), at `whatwg/html@b9110b8:source` (commit
  `b9110b8dfcc441f89848e6e8860b21988e21d58e`, dated 2026-06-17), lines ~130415-130625.
- **IANA Uniform Resource Identifier (URI) Schemes registry**, retrieved 2026-07-29 as
  `https://www.iana.org/assignments/uri-schemes/uri-schemes-1.csv` (430 data rows at retrieval).
- **CIP registry** at `canton-foundation/cips@63761df` (commit
  `63761df732afa139d2977ca1f4908eef19e58d41`, dated 2026-07-07), full-text sweep.

### Verified findings

1. **Browser handler registration requires `web+canton`.** The WHATWG "normalize protocol handler
   parameters" algorithm throws a `SecurityError` DOMException "if *scheme* is neither a
   safelisted scheme nor a string starting with `web+` followed by one or more ASCII lower
   alphas". `canton` is **not** in the safelisted-schemes list (which is: bitcoin, ftp, ftps, geo,
   im, irc, ircs, magnet, mailto, matrix, mms, news, nntp, openpgp4fpr, sftp, sip, sms, smsto,
   ssh, tel, urn, webcal, wtai, xmpp). Therefore a web wallet calling
   `navigator.registerProtocolHandler()` can only register **`web+canton`**, never bare `canton`.
   The safelist note says the list can be changed via feedback to WHATWG; `bitcoin` is the
   precedent for a payment scheme having been safelisted.
2. **Scope of that constraint.** The WHATWG rule governs browser protocol-handler registration
   only. It does not say anything about OS-level or native-app deep-link handling of a bare
   `canton:` URI; no claim is made here about specific OS behaviour (unverified, and not needed
   for the spec's current wording).
3. **No IANA collision.** The IANA URI Schemes registry (retrieved 2026-07-29) contains **no
   `canton` entry** in any status (Permanent, Provisional, or Historical). For comparison,
   `bitcoin` is registered as Provisional. Registering `canton:` as Provisional with IANA is an
   available path (RFC 7595 process); whether to do so is part of the community decision below.
4. **No prior art in the CIP registry.** At `canton-foundation/cips@63761df` a full-text sweep of
   all merged CIPs for `uri scheme`, `deep link`, `deeplink`, and `qr code` returns nothing, and
   no CIP defines any payment or request URI scheme. The string `.canton` appears in *naming*
   proposals only (the `.canton` name extension in open PRs #209 and #171): those are
   human-readable party-name systems, not URI schemes, and do not collide with a `canton:` scheme.
   (Those PRs are assessed under Q9, ROADMAP §6.)

### What remains a community decision (not further researchable)

- **Native `canton:` vs `web+canton:` as the canonical printed form.** The engineering facts are
  now pinned: browsers can only register `web+canton`; IANA is uncontested; the CIP registry is
  uncontested. Whether the ecosystem standardizes on bare `canton:` (with `web+canton:` as the
  browser-registration alias, as SPEC §4 and ADR-0010 currently do) or on `web+canton:` everywhere
  is a CIP-review / cip-discuss question. To raise in the cip-discuss introduction post (M0 task).
- ADR-0002 (`canton:` scheme) stays **PROPOSED** accordingly.

### Resolution

- `SPEC.md` §4 updated with the verified browser-registration constraint and its source; §13 Q1
  row updated.
- `ROADMAP.md`: §6 Q1 row updated; §7 progress entry (2026-07-29).

---

## Q4, Real instrument identities on devnet/mainnet

**Status:** VERIFIED (live) 2026-07-29 for devnet Canton Coin and two MainNet registrars, captured
over the public internet with unauthenticated read-only GETs. The earlier VPN-only assumption was
wrong for the token-standard registry metadata endpoints: they are public on the hosts below. Two
residuals stay open (end of this entry). Fixtures with full provenance live in
`packages/payvol-conformance/fixtures/`.

### Captured identities (each is a live `InstrumentId { admin, id }`)

1. **Devnet Canton Coin.** Host `scan.sv.dev.global.canton.network.digitalasset.com` (from the
   official devnet versions page, `docs.dev.global.canton.network.sync.global/versions`, captured
   2026-07-29, HTTP 200; fixture `devnet-scan-hosts.json` lists all 14 published SV Scan base
   URLs). `/registry/metadata/v1/info` + `/instruments`, both HTTP 200, 2026-07-29T13:36:15Z:
   - `admin` = `DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a`
   - `id` = `Amulet` (name "Canton Coin", symbol "CC", decimals 10)
   - `supportedApis` include BOTH v1 and v2 token-standard entry points
     (`splice-api-token-transfer-instruction-v1` and `-v2`, holdings, allocations). This is live
     confirmation of the CIP-0112 (Token Standard V2) watch item from the Q9 landscape: devnet CC
     already serves v2 alongside v1, so the Q2-verified v1 mapping remains usable.
   - Fixture: `registry-devnet-scan-cc.json`.
2. **MainNet Utilities test registrar** (re-captured from the relayed 2026-07-29 report, exactly
   as relayed): admin `auth0_007c6643538f2eadd3e573dd05b9::12205bcc...c78e`, instruments
   `TestToken` and `TestTokenExt`, each listing the six `splice-api-token-*` v1 APIs; `/info`
   returns the same `adminId` as the URL path. HTTP 200, 2026-07-29T13:30:36Z. Fixture:
   `registry-mainnet-utilities-testtokens.json`.
3. **MainNet USDCx.** Admin party quoted in the official off-ledger-api docs page and then
   captured live: admin
   `decentralized-usdc-interchain-rep::12208115f1e168dd7e792320be9c4ca720c751a02a3053c7606e1c1cd3dad9bf60ef`,
   `id` = `USDCx` (decimals 10, six v1 APIs). HTTP 200, 2026-07-29T13:33:53Z. Fixture:
   `registry-mainnet-utilities-usdcx.json`. This upgrades USDCx from a landscape report to a
   captured registry identity.

### Network attribution (resolved, not guessed)

The relayed report's ambiguity is settled by the official base-URL table on
`docs.digitalasset.com/registry/apis/token-standard/off-ledger-api` (captured 2026-07-29):
MainNet = `api.utilities.digitalasset.com`, TestNet = `api.utilities.digitalasset-staging.com`,
DevNet = `api.utilities.digitalasset-dev.com`. The captured Utilities registrars therefore sit on
**MainNet** (the TestToken content is simply a test instrument on MainNet).

### Residuals (open, tracked here)

- **DSO cross-check.** `/api/scan/v0/dso-party-id` returns 403 publicly on every host tried
  (2026-07-29T13:35:49Z: GSF sv-1, DA sv, DA sv-2), so the `DSO::1220be58...` admin is
  cross-checked only against a second host of the same operator (DA sv-2 returns the identical
  `adminId`). An independent-operator confirmation (other operators' Scan hosts are 403 publicly)
  or the dso-party-id endpoint over the validator VPN would close this.
- **cBTC: registry identity CAPTURED 2026-10-18; ledger behaviour still open.** The admin
  parties are published by the issuer (`docs.bitsafe.finance/developers/instrument-id-management`,
  fetched 2026-10-18T11:12:19Z, HTTP 200), and each was then read live from the Digital Asset
  Utility Registry, where `/info` returns the same `adminId` as the URL path. All six responses
  were HTTP 200 between 2026-10-18T11:09:25Z and 11:09:27Z:
  - MainNet `cbtc-network::12205af3b949a04776fc48cdcc05a060f6bda2e470632935f375d1049a8546a3b262`
  - TestNet `cbtc-network::12201b1741b63e2494e4214cf0bedc3d5a224da53b3bf4d76dba468f8e97eb15508f`
  - DevNet `cbtc-network::12202a83c6f4082217c175e29bc53da5f2703ba2675778ab99217a5a881a949203ff`

  On all three, `id` = `CBTC` (name and symbol `CBTC`), decimals 10, not paused, and ten v1+v2
  APIs. Fixtures, byte for byte with SHA-256 per file, are in
  `docs/research/cbtc/fixtures/registry-2026-10-18/`; details in `docs/research/cbtc/FACTS.md`.
  The earlier "REPORTED (BitGo)" line is superseded.

  **Ledger behaviour captured privately, 2026-10-18, on our DevNet validator** (FACTS §7). Offer,
  accept, reject and withdraw were exercised, with Payvol's metadata. Public verdicts: H4, H5, H8
  and H10 confirmed; H6 (SPEC's privacy wording as written) refuted. The evidence is held outside
  this repository under the DA Utility licence (ROADMAP Q18, FACTS §9). Still open: settlement on
  submission for a preapproved receiver (Q15), and TestNet.
- **USDCx drift, 2026-10-18.** The MainNet re-capture (same fixture directory) still reads
  decimals 10, but `supportedApis` grew from six v1 entries (2026-07-29) to ten v1+v2 entries.
  The committed 2026-07-29 fixture is correct for its date and is not edited.

### Resolution

- ADR-0008 addendum in `ROADMAP.md` §5: verified identities recorded, scoped per network.
- Q2 live evidence folds back (see the Q2 entry): a real registry now confirms `admin` + APIs.
- ROADMAP §6 Q4 row updated; §7 progress entry (2026-07-29).

---

## Landscape and Q9: is the CPR lane unoccupied?

**Status:** VERIFIED (source) 2026-07-29 for the CIP registry and its open PRs; one external item
stays REPORTED-UNVERIFIED. Method: a summary handed to this session (2026-07-29) was treated as
hypotheses only; every claim below was re-verified directly against a clone of
`canton-foundation/cips` at commit `63761df732afa139d2977ca1f4908eef19e58d41` (repo HEAD,
2026-07-07) and the GitHub PR list for that repo retrieved 2026-07-29. Nothing from the summary
was carried over without independent confirmation.

### H1. No merged CIP or open PR defines a Canton-native payment request standard

**VERIFIED (at `cips@63761df`, PR list of 2026-07-29).** Full-text sweep of all merged CIPs for
`payment request`, `request-to-pay`, `request to pay`, `payment URI`, `payment link`, `pay
button`, `invoice`: the only hits are incidental (CIP-0055, Bitwave SV onboarding, "process and
reconcile invoices"; CIP-0086, ERC-20 middleware SOW, "monthly invoices"). A sweep for
`uri scheme`, `deep link`, `deeplink`, `qr code` returns nothing. Of the 22 open PRs, none defines
a payment request standard; the nearest neighbours are PR #202 (payer-side mandates, H6) and
PR #171 (party name resolution, H7). The CPR lane is unoccupied at the inspected commit.

### H2. CIP-0107 and the 24h submission delay

**VERIFIED, with a corrected characterization.** CIP-0107, "24h Submission Delay for End-User CC
Transactions" (Status: Final, Approved 2026-03-10; `cips@63761df:cip-0107/cip-0107.md`). The
hypothesis said it "introduces a 24h submission delay"; the CIP actually **supports** (allows) a
24 hour window between preparing and executing an externally signed transaction, replacing the
roughly 10 minute window implied by `OpenMiningRound` with a new `ExternalPartyConfigState`
contract (`externalPartyConfigStateTickDuration`, default 24h). Its Motivation section: signing
between prepare and execute "often requires explicit human approval sometimes even from multiple
people. Doing that within a 10 minute window can be quite disruptive." As a CPR motivation
argument: the network is explicitly engineering for humans reviewing and signing prepared
transactions over long windows, which is exactly the payer-side flow a request-to-pay artifact
feeds. It also deprecates the non-token-standard `TransferCommand` template and its validator
`prepare-send`/`submit-send` endpoints, pushing flows toward the token standard CPR maps to.

### H3. CIP-0119 and free preapproval base duration

**VERIFIED, with a precision fix.** CIP-0119, "Free Canton Coin Transfer-Preapproval Base
Duration" (Status: Approved, Approved 2026-06-15; `cips@63761df:cip-0119/cip-0119.md`). It
introduces a `transferPreapprovalBaseDuration` configuration parameter in `AmuletConfig`
**defaulting to 90 days** (not a hard "up to 90 days"): creating or renewing a preapproval with
expiry within the base duration costs only traffic fees. Adjacent to CPR: preapprovals are
payer-side transfer acceptance, complementary to payee-side requests.

### H4. CIP-0112 is Token Standard V2

**VERIFIED.** CIP-0112, "Canton Network Token Standard V2 - Improvements for Privacy, Performance
and Traditional Accounting" (Status: Approved, Approved 2026-06-12;
`cips@63761df:cip-0112/cip-0112.md`). A "backwards compatible evolution of CIP-0056". Direct
relevance: CPR's Token Standard mapping (SPEC §8, Q2) targets CIP-0056 interfaces; when the V2
Daml packages land, the Q2 mapping must be rechecked against them. Noted as an M1 watch item.

### H5. CIP-0103 is session-based dApp connectivity, complementary to CPR

**VERIFIED.** CIP-0103, "dApp Standard" (Status: Active, Approved 2026-01-29;
`cips@63761df:cip-0103/cip-0103.md`). A vendor-neutral dApp API between dApps and wallets with
`connect`/`disconnect` and an explicit user session ("Closes the session between the client and
the provider"; "If the user client does not have an active session with the server, the user
login flow MUST be executed"). This is the live-connection layer that CPR's session-less artifact
deliberately does not redefine (SPEC §1 non-goals). Complementary, not competing.

### H6. Open PR #202 is payer-side mandates, not payee-side requests

**VERIFIED (PR head `hilarl/cips@8df29d4`, retrieved 2026-07-29).** Open PR #202, "cip: add
Agentic Identity & Mandate-Bound Payments (Standards Track / Daml)", Draft, created 2026-05-03.
The draft CIP binds DID-controlled agents to Canton parties and carries the **agent's payment
mandate** (IntentMandate: a class of purchases over a window; CartMandate: one specific purchase)
in the `meta` field of CIP-56 transfer instructions, validated registry-side against spending
ceilings. The mandate authorizes what the **payer's** agent may spend; it does not define how a
payee requests payment. Adjacent, not competing; a mandate-bound agent could in principle fulfil
a CPR.

### H7. Open PR #171: CPRP acronym collision risk

**VERIFIED (PR head `pdomenighetti/canton-cips-forked@bebc746`, retrieved 2026-07-29).** Open PR
#171 from Freename AG (author Paolo Domenighetti), created 2026-03-06, titled exactly
**"Canton Party Resolution Protocol - PR"**. At the current head the original `CPRP-spec.md`
opens "# CPRP-spec.md — Retired" (quoted verbatim) and records a Working Group decision of May
28, 2026 to split into three draft CIPs (`cprp-resolution.md`, titled "Canton Party Name
Resolution — FQPN, Resolver Interface, and Composition", quoted verbatim; `cprp-verification.md`;
`cprp-imported-names.md`). The abbreviation **CPRP** remains in active use throughout (e.g.
`cprp-resolution.md`: "CPRP's role is disambiguation via trust path"; credential claim keys
`cprp/trust-anchor`, `cprp/featured-resolver`). **Acronym collision risk with CPR is real** and
is now an open decision item for the maintainer (ROADMAP §6, Q10): keep the CPR name or rename before going
public. Also relevant to Q6: `cprp-resolution.md` resolves a Token Standard instrument admin
party to a verified FQPN, which overlaps CPR's future CNS/naming-based `recipient` resolution.

### External note (not verifiable from GitHub)

- **WalletConnect supports Canton. VERIFIED (source) 2026-09-06.** WalletConnect's own
  documentation carries a Canton chain-support page,
  https://docs.walletconnect.network/wallet-sdk/chain-support/canton (retrieved 2026-09-06, HTTP
  200), listing Canton alongside Ethereum, Solana, Bitcoin and its other supported chains.

  This is a product-level fact and **not** a standards-lane occupant: a wallet connection SDK
  supporting a chain is not a CIP-track payment request standard, so H1 is unaffected. It is
  relevant to Payvol only as a transport a wallet may already speak.

  What this citation does **not** establish, stated because the earlier note claimed more: nothing
  here says WalletConnect Pay ships a payment-request product on Canton, and no announcement URL
  for that is on file. The page cited says the SDK supports the chain, and that is all it says.
