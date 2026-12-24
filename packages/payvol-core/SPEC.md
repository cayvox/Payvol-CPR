# Payvol Specification, v0.1

References such as ADR-0011 point to the project's design records, which are not part of this
repository.

> **License.** This specification is dedicated to the public domain under
> [CC0-1.0](https://creativecommons.org/publicdomain/zero/1.0/). The reference implementation's
> source code is Apache-2.0.

Payvol: an open payment request standard for the Canton Network. A portable, session-less
request-to-pay artifact.
This document is the engineering-normative spec for the reference implementation. It is
**v0.1** (sealed 2026-08-01 for internal review; behaviour pinned by the conformance vectors)
and tracks the companion CIP draft (in preparation); where this spec is more detailed than the
CIP, this spec governs the implementation, and changes flow back into the CIP.

> **Zero-assumptions notice.** Items marked **`OPEN`** are *not yet verified against the live Canton
> system or settled in CIP review* and MUST NOT be treated as fact. Payvol's own data model (URI,
> JSON, field names) is a design decision (ADR-0002/0003); Canton-side wiring (Token Standard
> interface, Ledger API shapes, instrument identities) is flagged `OPEN` until confirmed
> (§13, Q1-Q4). RFC 2119 keywords (MUST/SHOULD/MAY) are used normatively.

---

## 1. Scope & non-goals

**In scope.** A portable artifact (a `canton:` URI and/or a canonical JSON object) that a payee
creates and shares over any channel (QR, link, NFC, e-mail, chat, button), and that any conforming
wallet can parse, present for review, turn into a Canton transaction, sign, and submit, **with no
live application↔wallet session.**

**Out of scope (complementary, not redefined here).** Wallet connection / RPC / session protocols;
wallet discovery; account management; event subscription; the Token Standard itself; the Ledger API
itself. Payvol *references* these; it does not replace them.

## 2. Terminology

- **Payee / requester**: the party requesting payment (ISO 20022 *Creditor*). Creates the Payvol request.
- **Payer**: the party who fulfils it (ISO 20022 *Debtor*); holds the signing key.
- **Party**: a Canton party identifier. *(Exact serialization: `OPEN` Q-format; follow Canton's
  canonical PartyId form; CNS names are an alternative, Q6.)*
- **Instrument**: a Token Standard (CIP-0056) asset identifier. Verified to be **structured**:
  `InstrumentId = { admin : Party, id : Text }`: the registry/issuer `admin` party plus an `id`
  string (`hyperledger-labs/splice@fcdadce:token-standard/splice-api-token-holding-v1/daml/Splice/Api/Token/HoldingV1.daml`).
  A Payvol request `instrument` MUST therefore carry **both** parts; v0.1 carries them as an opaque string,
  with a structured representation planned for v1 (ADR-0011). Live identities are captured per
  network in `packages/payvol-conformance/fixtures/` (Q4: devnet Canton Coin
  `{admin: DSO::1220be58...471a, id: Amulet}`; MainNet USDCx), and the demo settled a transfer
  end to end with the devnet identity (Q3 live evidence).
- **Artifact**: the Payvol request itself, in URI form, JSON form, or both.
- **Static Transfer Request**: a self-contained Payvol request; no server round-trip (§7.1).
- **Dynamic Transaction Request**: a Payvol request pointing at an HTTPS endpoint that returns a prepared
  transaction (§7.2).
- **Prepared transaction**: a Ledger-API transaction prepared for external signing via the
  interactive submission service (`InteractiveSubmissionService.PrepareSubmission`; JSON:
  `POST /v2/interactive-submission/prepare`, `JsPrepareSubmissionRequest/Response`). Verified
  against `digital-asset/canton@f38708c` (Q3; see §7.2, §8, `docs/RESEARCH-CANTON.md`).

## 3. The artifact: two forms

A Payvol request MAY be expressed as a `canton:` URI (§4), a canonical JSON object (§5), or both. When both are
present, **the JSON form is normative** and the URI is a transport convenience. A signed Payvol request
(`signer`/`signature`, §6) is signed over the **canonical JSON** (§5.2).

## 4. URI scheme

**Scheme:** `canton:` (ADR-0002, **PROPOSED**: the collision research is done, the naming decision
awaits CIP review, Q1). The collision check is verified (2026-07-29): the IANA URI Schemes
registry has no `canton` entry, and the CIP registry at `canton-foundation/cips@63761df` contains
no URI-scheme prior art (see `docs/RESEARCH-CANTON.md`, Q1).

Browser protocol-handler registration MUST use **`web+canton:`**: the WHATWG HTML Standard's
"normalize protocol handler parameters" algorithm (verified at `whatwg/html@b9110b8:source`)
throws a `SecurityError` unless the scheme is safelisted or starts with `web+` followed by ASCII
lower alphas, and `canton` is not safelisted. Bare `canton:` therefore cannot be registered via
`navigator.registerProtocolHandler()`; `decode()` already accepts `web+canton:` as an input alias
(ADR-0010). Whether the ecosystem's canonical printed form is `canton:` or `web+canton:` is a
CIP-review question (Q1, cip-discuss). Wallets that deep-link SHOULD register the scheme.
Percent-encoding follows RFC 3986; all query values MUST be percent-encoded (note that a PartyId
may contain reserved characters such as `:`).

### 4.1 Static Transfer Request (grammar)

```
canton:<recipient>?instrument=<id>[&amount=<dec>][&reason=<text>]
       [&reference=<id>][&expiry=<iso8601>][&dueDate=<iso8601-date>]
       [&label=<text>][&message=<text>]
```

- `<recipient>`: the payee Party (or a CNS name, Q6). Path component.
- Query keys are defined in §6 (Field definitions). `instrument` is REQUIRED; `amount` MAY be
  omitted (the payer enters it); `reference` is RECOMMENDED. `expiry` is RECOMMENDED in `0.1` and
  **REQUIRED in `0.2-draft`** (ADR-0055).
- The `instrument` value denotes a Token Standard `InstrumentId = {admin, id}` (§6, §8). In v0.1 it
  is a single opaque string carrying both parts; the structured URI/JSON encoding is deferred to v1
  (ADR-0011). Implementations MUST NOT assume the internal structure beyond non-empty in v0.1.

Example (illustrative; placeholders, not a live party/instrument; see Q2/Q4):

```
canton:<payee-party>?instrument=<canton-coin-id>&amount=125.00&reference=INV-2026-0042&expiry=2026-07-01T00:00:00Z&label=Acme%20Ltd&message=Invoice%202026-0042
```

### 4.2 Dynamic Transaction Request (grammar)

```
canton:<https-url>
```

`<https-url>` is an HTTPS endpoint implementing the Transaction Request protocol (§7.2). The URL MAY
carry opaque parameters the server understands. Example:

```
canton:https://pay.example.com/cpr/abc123
```

## 5. Canonical JSON object

### 5.1 Shape

```jsonc
{
  "version": "0.1",                 // REQUIRED: spec version
  "type": "transfer" | "transaction", // REQUIRED: static | dynamic
  // --- static (type=transfer) ---
  "recipient": "<party-or-cns>",    // REQUIRED for transfer
  "instrument": "<instrument-id>",  // REQUIRED for transfer
  "amount": "125.00",               // OPTIONAL: decimal string
  "reason": "Invoice 2026-0042",    // OPTIONAL: maps to the reason metadata key
  "reference": "INV-2026-0042",     // RECOMMENDED: reconciliation id
  "expiry": "2026-07-01T00:00:00Z", // REQUIRED in 0.2-draft: RFC 3339, offset required
  "dueDate": "2026-07-01",          // OPTIONAL: settle-by date
  "label": "Acme Ltd",              // OPTIONAL: who is requesting
  "message": "Thanks for your business", // OPTIONAL: note
  // --- dynamic (type=transaction) ---
  "url": "https://pay.example.com/cpr/abc123", // REQUIRED for transaction
  "domains": ["pay.example.com"],   // OPTIONAL: origin binding (dynamic)
  // --- authenticity (either type) ---
  "signer": "<party>",              // OPTIONAL: requester identity
  "signature": "<base64>"           // OPTIONAL: signature over canonical JSON (§5.2)
}
```

Unknown keys MUST be ignored by consumers (forward compatibility) and MUST be preserved by
canonicalization only if they are within a defined extension namespace *(extension mechanism:
`OPEN`, post-v1)*.

An unknown **`version`** is not an unknown key, and the two rules point opposite ways.
A consumer MUST reject an artifact whose `version` names a profile it does not implement, with
reason code `UNKNOWN_VERSION` (ADR-0033), and MUST NOT fall back to parsing it as an earlier
profile. Forward compatibility applies *within* a profile; across profiles a consumer declines
rather than half-understands, so that a profile bump is safe for already-deployed readers.

An **absent** `version` is not an unknown one: the `canton:` URI form carries no `version` field
at all (§4.1), so a consumer defaults it to the profile it implements.

### 5.2 Canonicalization

`signature` MUST be standard base64 (RFC 4648 §4); the base64url alphabet is not accepted
(ADR-0034). A consumer that does not verify signatures MUST NOT report a present signature as
verified: this implementation returns `signatureVerified: 'absent' | 'not-checked'` alongside
`valid: true`, because signature *verification* awaits the Canton external-party key scheme.

Signing, hashing, and equality use **JCS (RFC 8785, JSON Canonicalization Scheme)** over the object
**excluding** the `signature` field. Implementations MUST NOT hand-roll canonicalization; they MUST
use JCS and ship a conformance vector proving byte-equality (`docs/TEST-VECTORS.md`).

## 6. Field definitions

| Field | Form | Presence | Type / format | Semantics |
|---|---|---|---|---|
| `version` | JSON | REQUIRED | string | Spec version (`"0.1"`). A value naming a profile the consumer does not implement is rejected with `UNKNOWN_VERSION` (§5.1, ADR-0033); absent in the URI form, where it defaults. |
| `type` | JSON | REQUIRED | `transfer`\|`transaction` | Static or dynamic. URI infers it (path = party ⇒ transfer; path = https URL ⇒ transaction). |
| `recipient` | both | REQUIRED (transfer) | Party / CNS name | Payee. ISO 20022 *Creditor*. |
| `instrument` | both | REQUIRED (transfer) | Token Standard `InstrumentId = {admin: Party, id: Text}` (verified, CIP-0056) | Token Standard asset (currency analogue). Carries the registry `admin` party **and** `id`. v0.1: opaque string carrying both; v1: structured (ADR-0011). |
| `amount` | both | OPTIONAL | decimal string | If absent, payer enters it. No locale formatting; `.` decimal separator. |
| `reason` | both | OPTIONAL | string | Human reason. Wallet MUST write it to the Token Standard `reason` metadata key on the resulting transfer (§8). |
| `reference` | both | RECOMMENDED | string | Correlation id for **private reconciliation** (§9). ISO 20022 *EndToEndId*. |
| `expiry` | both | **REQUIRED in `0.2-draft`**, RECOMMENDED in `0.1` | RFC 3339 §5.6 `date-time`, offset REQUIRED | Request validity deadline. **A request with no deadline stays payable forever, which is where replay, double payment and "when is this closed" all come from, so `0.2-draft` rejects its absence `MISSING_EXPIRY` (ADR-0055).** `0.1` is unchanged: it is shipped and deprecated, and a retroactive rejection would break payloads already in the world. Wallets MUST reject expired requests. Validated strictly, not with a permissive host date parser; an offset-less local time names no instant and is rejected `MALFORMED` (ADR-0036). |
| `dueDate` | both | OPTIONAL | RFC 3339 §5.6 `full-date` (`YYYY-MM-DD`) | Settle-by date (display/scheduling). ISO 20022 *RequestedExecutionDate*. A date-time is rejected `MALFORMED`: this field is a date (ADR-0036). |
| `label` | both | OPTIONAL | string | Who is requesting (display). |
| `message` | both | OPTIONAL | string | Free-text note (display). |
| `url` | both | REQUIRED (transaction) | https URL | Dynamic endpoint (§7.2). MUST be `https`. |
| `domains` | JSON | OPTIONAL | string[] | Allowed **hostnames** for the dynamic endpoint (bare hosts; no scheme, port, or wildcards) (anti-phishing, §10). If present it MUST contain the host of this artifact's own `url`, else `DOMAIN_MISMATCH` (ADR-0035). |
| `signer` | JSON | OPTIONAL | Party | Requester identity for a signed Payvol. |
| `signature` | JSON | OPTIONAL | base64 | Signature over canonical JSON sans `signature` (§5.2). |

### 6.1 What a string field may contain

**`0.2-draft` and later:** no string value, at any depth, may contain a character in Unicode
general category **`Cc`** (control) or **`Cf`** (format). A payload that does is rejected with
`INVISIBLE_CHARACTER`, naming the code point and the path (ADR-0051).

This is a rejection and not a normalisation, and the reason is the identifier. Every such character
is invisible and every one of them changes the digest: measured across twelve of them, including
`U+FEFF`, `U+200B`, `U+202E`, `U+0000` and `U+001B`, both profiles accepted all twelve and all
twelve moved it. Two `reference` values rendering identically to a person, 23 code points against
24, produced `96454e12…` and `52a922a2…`. A payer cannot review a character they cannot see, so
they cannot know which of two identical-looking requests they are signing.

Stripping them silently would be worse than rejecting: the sender's bytes and the receiver's would
then differ with nobody told.

Letters and marks from every script remain valid. `Cc` and `Cf` are invisible by definition and the
rule is not a script restriction; vector `draft02-validate-0019` pins that. Newline and tab are
included, because they are `Cc`, are not reviewable in a payment field, and are an injection
surface for any consumer rendering the value into a line-oriented format.

**`0.1` does NOT carry this rule.** It is shipped and deprecated, and retroactively adding a
rejection to a shipped profile is a breaking change. `0.1` therefore accepts invisible characters
and is subject to the identifier ambiguity described above. This is one more reason it is
deprecated.

## 7. Request types

### 7.1 Static Transfer Request (non-interactive)

1. Wallet parses + validates the artifact (§5/§6); rejects if expired or malformed.
2. Wallet resolves the `instrument`'s registry and builds the Token Standard transfer to
   `recipient` for `amount` (or prompts for `amount`) via `TransferFactory_Transfer`, writing
   `reason` to the `splice.lfdecentralizedtrust.org/reason` metadata key (§8; Q2 verified).
3. Wallet **renders the transfer for review** (recipient, instrument, amount, reason, requester),
   the payer signs (external-party key), the wallet submits. No server round-trip.

### 7.2 Dynamic Transaction Request (interactive)

1. `GET <url>` → `{ label, icon }` for display. *(Response schema beyond `label`/`icon`: `OPEN`.
   This is a Payvol request protocol design choice, finalized in M2, not a Canton fact.)*
2. `POST <url>` with `{ "payer": "<party>" }` → a Ledger-API prepared-transaction payload. The
   payload shape is verified (Q3, `digital-asset/canton@f38708c`): the JSON Ledger API's
   `JsPrepareSubmissionResponse`, i.e. `{ "preparedTransaction": "<base64>",
   "preparedTransactionHash": "<base64>", "hashingSchemeVersion": "HASHING_SCHEME_VERSION_V2" |
   "HASHING_SCHEME_VERSION_V3", "hashingDetails"?, "costEstimation"? }`, where
   `preparedTransaction` is the Base64-encoded serialized `PreparedTransaction` proto message.
   *(Which of these fields the Payvol request server relays verbatim vs wraps is an M2 protocol design
   choice: `OPEN`, tracked with Q5.)*
3. Wallet **renders the prepared transaction's effects (clear-signing)**; the payer signs the
   `preparedTransactionHash` with the external-party key (the resulting `Signature` carries
   `format`, `signature`, `signedBy`, `signingAlgorithmSpec`); the wallet submits via
   `POST /v2/interactive-submission/execute` (`partySignatures`, `submissionId`,
   `hashingSchemeVersion`). If the transaction depends on ledger time, signing and submission must
   happen within a short window around the assigned ledger time (about 1 minute); otherwise the
   window is bounded by the preparation time plus a configurable skew in the order of hours
   (verified, Q3). Wallets SHOULD treat a prepared dynamic Payvol as short-lived.
- The server MAY **decline or condition** its response (compliance / eligibility pre-flight),
  enabling permissioned payments.
- The flow supports any Token Standard interaction the server constructs (simple transfer, DvP
  allocation, multi-leg, fee sponsorship). The wallet only ever signs what it can display.

## 8. Token Standard mapping (CIP-0056)

Payvol **references, it does not redefine** the Canton Token Standard. The interface below is
**verified against CIP-0056 (Final) and the `hyperledger-labs/splice@fcdadce` Daml APIs**
(Q2 resolved; see `docs/RESEARCH-CANTON.md`).

- The wallet resolves the `instrument`'s **registry** and uses its standard entry points:
  - **Direct transfer (static Payvol):** `TransferFactory.TransferFactory_Transfer`
    (`expectedAdmin : Party`, `transfer : Transfer`, `extraArgs`) → `TransferInstructionResult`,
    controlled by `transfer.sender` (the payer). The `Transfer` record carries `sender`, `receiver`,
    `amount : Decimal`, `instrumentId : InstrumentId`, `requestedAt`/`executeBefore : Time`,
    `inputHoldingCids`, and `meta : Metadata`
    (`token-standard/splice-api-token-transfer-instruction-v1/.../TransferInstructionV1.daml`).
  - **DvP allocation (dynamic Payvol):** `AllocationFactory.AllocationFactory_Allocate`
    → `AllocationInstructionResult`, with settlement modelled by `interface Allocation`
    (`…/AllocationInstructionV1.daml`, `…/AllocationV1.daml`).
- **Payvol field → Token Standard mapping:** `recipient` → `Transfer.receiver`; `amount` →
  `Transfer.amount`; `instrument` → `Transfer.instrumentId` (= `{admin, id}`); `reason` →
  `meta.values["splice.lfdecentralizedtrust.org/reason"]`; `expiry`/`dueDate` inform
  `Transfer.executeBefore`.
- The `reason` value is written to the standard's **`reason` metadata key**, verified as
  **`splice.lfdecentralizedtrust.org/reason`** (CIP-0056 §Metadata). `Metadata = { values : TextMap Text }`.

### 8.1 Metadata attachment points — measured, not assumed

Measured on **devnet, 2026-08-27, in one environment, at one point in time.** Every figure below is
read from `packages/payvol-conformance/fixtures/metadata-*-devnet.json` by
`packages/payvol-conformance/src/metadata-fixture.test.ts`, which recomputes the digest from the
request and checks it against what the ledger returned. The captures are in `packages/payvol-conformance/fixtures/`.

| Attachment point | Reaches the prepared tx | Survives to the ledger | Readable by the payee |
|---|---|---|---|
| **`Transfer.meta.values`** | yes | **YES** | **yes** — 2 Ledger API calls, 3 595 bytes |
| `extraArgs.meta.values` | yes | **NO — dropped** | no |
| `extraArgs.context.values` | yes (registry-written, echoed back) | n/a | not a caller write surface |
| `SettlementInfo.meta` (allocation flow) | **UNTESTED** | **UNTESTED** | **UNTESTED** |

A consumer MUST write correlation metadata to **`Transfer.meta.values`**. `extraArgs.meta.values` is
an argument to the *choice* and is not a field of the resulting contract: a value written there
reaches the transaction and is absent from the created contract, so it is unreadable by anyone
afterwards.

**After settlement**, accepting the transfer consumes the `TransferInstruction`; what the payee
holds is a plain holding carrying no metadata. The digest is therefore **absent from current state**
and present **only in the update history**. A reconciliation adapter MUST read the update stream,
not active contracts (ADR-0048).

**The allocation mapping above is UNTESTED.** No allocation was settled: devnet provides no
`AllocationRequest` for the payer to allocate against and no executor application. The claim that
Payvol maps onto `SettlementInfo` rather than replacing it is a design intention, not a measured
result, and must be labelled so wherever it appears.

### 8.1a The correlation carrier — what a wallet actually accepts

§8.1 says where correlation metadata must *land*. This says how it *gets there*, and the two are
different questions because a browser wallet does not take a metadata map at all.

**Every wallet that implements a typed transfer carries exactly one unkeyed string, called `memo`.**
Console, Nightly and 5N Loop each expose a single `memo` field and each **rejects** a metadata map
carrying any other key, rather than dropping the unknown keys silently — which their adapter
contract requires of them and which is the correct behaviour. A consumer that hands a wallet
`meta: { reference: … }` is refused by all three.

**A conforming wallet lands that string on `splice.lfdecentralizedtrust.org/reason`.** Measured on
devnet on 2026-09-05 by signing a real transfer from a browser through 5N Loop and reading the
resulting transaction tree: the memo appears under that exact key in the
`TransferFactory_Transfer` choice argument, and on the Token Standard's `EventLog_HoldingsChange`
on both legs. Evidence:
`packages/payvol-conformance/fixtures/wallet-memo-devnet.json`.

Therefore:

- A consumer handing a request to a wallet's typed-transfer entry point **MUST** carry the
  correlation reference as the wallet's single `memo` string.
- A wallet implementing that entry point **SHOULD** write it to
  `splice.lfdecentralizedtrust.org/reason` in `Transfer.meta.values`. That key is CIP-0056's own —
  "used to communicate a human-readable reason for calling a choice" — and using it is what makes
  the correlation readable by a party that knows only the standard.
- A reader **MUST** look the reference up **by key**, and **MUST NOT** assume the metadata map is
  its own. Wallets write their own keys alongside it; observed on the same transfer, where Loop's
  keys sit beside ours and ours survives unchanged. A reader that expects a known set of keys, or
  validates that nothing else is present, breaks on a wallet doing nothing wrong.

**Two limits on this evidence, stated because they bound it.** The capture records the command
observed before submission together with the completion the wallet pushed back; **no independent
ledger read confirms it**, because no wallet reachable from a browser today permits one — Loop
publishes no update-by-id route, and Walley's proxy answers `403 PERMISSION_DENIED` for
`/v2/updates/update-by-id` as a matter of policy (`docs/WALLET-FINDINGS.md` §4, §9). And the
`memo`-to-`reason` mapping is **one wallet's behaviour, measured once**; it is written here as what
a conforming wallet does, and a second wallet disagreeing would make it a range rather than a rule.

### 8.2 Who can read the metadata — measured

Measured by fetching as each party, not by reasoning about disclosure rules
(`packages/payvol-conformance/fixtures/visibility-devnet.json`). For the direct
transfer-instruction path, the `AmuletTransferInstruction` carrying the digest declares
**signatories `{instrument admin, sender}`** and **observers `{payee}`**.

| Party | Sees the digest |
|---|---|
| sender | yes |
| payee | yes |
| instrument admin / registry | **yes — it is a signatory, so this is structural** |
| a party that took no part | **no** — `UPDATE_NOT_FOUND`, 0 contracts |

On a participant node, Canton Coin metadata written to `Transfer.meta.values` is therefore
**counterparty-plus-registry** visible. Canton Coin transfers are also **visible to everyone**: the
Super Validators publish them, metadata included, through the
[Scan API](https://docs.canton.network/sdks-tools/api-reference/splice-scan-api).

**The reader set is a property of the instrument's registry, not of this profile.** Each registry
defines its own transfer-instruction and holding templates, and with them their stakeholders. The
table above is Canton Coin's. Another registry can add parties of its own, such as an operator,
as signatories or observers. Those parties then see the transfer and its metadata as well. A
consumer MUST NOT assume the Canton Coin reader set for another instrument. A consumer MUST NOT
place anything in this surface that it would not disclose to the instrument's registry **and to
any party that registry makes a stakeholder**. That is why the profile carries a digest and a
profile identifier only, and no business reference (ADR-0046).

Two limits on that measurement: the registry admin party is not hosted on the measuring
participant, so what was read is that participant's record of the stakeholder set (the
Daml-level answer) rather than a query against a registry-operated node; and the measuring
participant runs with authentication disabled, which affects *who may ask*, not *who is disclosed
to*.
- The transaction is built as a Ledger-API **prepared transaction** and signed by an **external
  party** key. Shapes verified against `digital-asset/canton@f38708c` (Q3): gRPC
  `InteractiveSubmissionService.PrepareSubmission` (`PrepareSubmissionRequest` with required
  `command_id`, `commands`, `act_as`) returns `PrepareSubmissionResponse` with
  `prepared_transaction` and `prepared_transaction_hash`; the payer signs the hash; execution goes
  through `ExecuteSubmission` with `party_signatures`. JSON API:
  `POST /v2/interactive-submission/prepare` / `.../execute` with `JsPrepareSubmissionRequest` /
  `JsPrepareSubmissionResponse` / `JsExecuteSubmissionRequest` (bytes as Base64 strings). The proto
  mandates clear-signing: clients "MUST display the content of the transaction to the user for
  them to validate before signing the hash if the preparing participant is not trusted" (§10).
  A live prepare response and an externally signed execute result are CAPTURED from devnet
  (2026-08-01, updateId `122097838979b331f7dd...162d`;
  `packages/payvol-conformance/fixtures/interactive-submission-*-devnet.json`).
- Payvol is therefore **multi-asset by construction** (Canton Coin and any other CIP-0056
  instrument, including tokenized stablecoins) and inherits the standard's settlement and
  compliance semantics.
  Instrument identities are asserted only once captured from a live registry and scoped per
  network (ADR-0008 addendum, Q4): devnet Canton Coin and MainNet USDCx are captured; anything
  else stays generic.

## 9. Privacy & reconciliation

- The artifact lives **off-ledger**; the resulting transfer is **private** under Canton's
  sub-transaction privacy. "Private" here means the reader set in §8.2. For Canton Coin that set
  is measured as **counterparty-plus-registry**: the payer, the payee and the instrument's registry
  admin, the last of these because it is a signatory. Canton Coin transfers are also published
  through Scan, so they are visible to everyone. For other instruments it is whatever that
  instrument's registry makes it, and it can include further parties the registry adds. It does
  **not** mean payee-private, and §8 records the measurement that disproved that reading.
- Reconciliation is **private-by-design**: the requester correlates fulfilment via `reference` by
  querying its **own** ledger / ACS (or a callback it controls), without needing a
  public index.
- A standardized fulfilment callback/notification (the `pain.014` analogue) is **`OPEN`** (Q5, M2).
- **What `allowPartial` enforces.** `allowPartial: false` means a total short of the requested
  amount does not satisfy the request; multiple payments that together reach it do. A
  single-payment constraint is a separate requirement not expressed by this field, reserved for
  the M1 Requirement vocabulary (ADR-0108). The wording is here because an independent review read
  the field's name as forbidding several payments and reported the difference as a defect;
  the behaviour was as intended and the documentation was not.

## 10. Security model

- **Authenticity.** A Payvol request’s JSON form MAY be signed (`signer`/`signature`, §5.2). Wallets SHOULD
  verify and clearly display verification status. For dynamic requests, wallets SHOULD bind the
  request to the endpoint origin via `domains`. A consumer MUST reject an artifact whose own `url`
  host is absent from its own `domains` list (`DOMAIN_MISMATCH`, ADR-0035); matching is exact
  hostname, case-insensitive, with no wildcard or parent-domain semantics. Binding the request to
  the origin it was *obtained from* needs context the artifact does not carry and remains a wallet
  responsibility.
- **Clear-signing (MUST).** Wallets MUST render a transaction's effects before signature and MUST
  NOT blind-sign. A static Payvol or a dynamic server can only *propose*; only the payer's signature
  moves value.
- **Replay / expiry.** `reference` + `expiry` give replay protection; wallets SHOULD reject expired
  requests. **`expiry` is REQUIRED in `0.2-draft`** rather than recommended, because the
  protection is not optional: a request with no deadline is payable forever and has no defined
  answer to a second payment or to "when is this closed" (ADR-0055). The requirement came from a
  wallet refusing a request for the want of a deadline rather than inventing one, which was the
  right instinct and pointed at a gap in the profile rather than at one wallet's constraint.
  or already-fulfilled references where detectable.
- **Phishing.** Wallets MUST clearly show recipient, instrument, amount, and verification status;
  SHOULD warn on unsigned or cross-origin dynamic requests.
- **Untrusted input.** Parsers MUST treat artifacts and server responses as untrusted (bounded
  sizes, strict validation, no code execution from fields).
- No private key material ever appears in a Payvol request.

## 11. ISO 20022 Request-to-Pay alignment

Payvol's data model maps cleanly to ISO 20022 `pain.013` (request) / `pain.014` (status), so a gateway
can bridge bank-rail Request-to-Pay ⇄ Canton Payvol. Payvol is **not** an ISO 20022 XML reimplementation.
(Mapping verified against the EPC SRTP rulebook, The Clearing House, the FedNow ISO 20022 guide, and
NACHA, 2026-06.)

| ISO 20022 `pain.013` | Payvol | Notes |
|---|---|---|
| Creditor (payee) | `recipient` | Party / CNS name |
| Debtor (payer) | payer party | `POST {payer}` (dynamic) or the paying wallet (static) |
| InstructedAmount (Amount + Currency) | `amount` + `instrument` | currency → CIP-0056 instrument |
| RequestedExecutionDate / DueDate | `dueDate` (+ `expiry`) | settle-by / validity |
| RemittanceInformation (structured) | `reason` + `reference` | `reason` → metadata key; `reference` → correlation id |
| EndToEndId / PaymentId | `reference` | reconciliation key |
| Payer response (full / part / defer / decline) | wallet actions | dynamic server MAY offer / condition |
| Creditor/Debtor Agent (banks) | instrument registry + wallet | no banks; Canton parties + registry |
| Status report (`pain.014`) | fulfilment status / callback (Q5) | private reconciliation via `reference` |
| Settlement rail (SEPA Inst / RTP / FedNow) | Token Standard transfer / allocation | on-chain, atomic, multi-asset, private |

## 12. Versioning & conformance

- **Version** is carried in `version` (JSON) and pinned per spec release. Behavioural changes bump
  the spec version and the conformance-vector set version together.
- **Conformance levels** (proposed): **L1** parse/encode/validate static + canonical JSON; **L2**
  add signature verify + dynamic protocol; **L3** add Token Standard settlement on a live network.
- A conforming implementation MUST pass the published vectors for its level (`docs/TEST-VECTORS.md`).

## 13. Open items (must be resolved before v1)

- **Q1** `canton:` scheme. Research VERIFIED 2026-07-29 (no IANA or CIP-registry collision;
  browsers can only register `web+canton`, per `whatwg/html@b9110b8`). The native vs `web+canton:`
  canonical-form decision remains with CIP review / cip-discuss; ADR-0002 stays PROPOSED. See
  `docs/RESEARCH-CANTON.md` (Q1).
- ~~**Q2** Exact Token Standard transfer/allocation interface + `reason` metadata key.~~
  **VERIFIED (source) 2026-06-19** against CIP-0056 (Final) + `hyperledger-labs/splice@fcdadce`
  (`TransferFactory_Transfer` / `AllocationFactory_Allocate`; key `splice.lfdecentralizedtrust.org/reason`;
  `InstrumentId = {admin, id}`). Live registry confirmation CAPTURED 2026-07-29 (Q4). See
  `docs/RESEARCH-CANTON.md` and ADR-0011.
- ~~**Q3** Exact Ledger-API prepared-transaction request/response JSON.~~ **VERIFIED (source)
  2026-07-29** against `digital-asset/canton@f38708c` (`InteractiveSubmissionService` proto +
  JSON Ledger API `JsPrepareSubmissionRequest/Response`, `JsExecuteSubmissionRequest`,
  `/v2/interactive-submission/*` endpoints). Live evidence CAPTURED 2026-08-01: the demo
  settled end to end on devnet. See `docs/RESEARCH-CANTON.md` (Q3).
- ~~**Q4** Real instrument identities on devnet/mainnet.~~ **VERIFIED (live) 2026-07-29**:
  devnet Canton Coin and MainNet USDCx captured with provenance; residuals (independent-operator
  DSO cross-check, cBTC) tracked in `docs/RESEARCH-CANTON.md` (Q4).
- **Q5** Fulfilment callback / notification (the `pain.014` analogue).
- **Q6** CNS-based `recipient` resolution and PartyId serialization in URIs.
- Extension namespace; multi-recipient / splits; batching (post-v1).
