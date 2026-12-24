# @payvol/core

## Unreleased

**A payment as a line for the books (draft profile).** `draftPosting()` joins a
request, the settlements an adapter reported and the record `reconcile()` made of
them into one flat line. It refuses when the three are not about the same
payment, and when the record holds no total. `writePostings()` writes lines in
columns the caller names: CSV as RFC 4180 describes it, with `;` or a tab and a
decimal comma where a system wants them, or JSON with the amount as text. A CSV
cell that a spreadsheet would run as a formula is refused, not altered.

Neither function posts anything, picks an account or decides tax. Both are
exported from `@payvol/core/draft02`.

## 0.4.0

_2026-09-12_

A third independent review of `0.3.2` reported twelve findings, A01 to A12, and
a thirteenth — A06-b — came out of reproducing them and was confirmed by the
reviewer on the unmodified package. This release closes all thirteen, with the
observation-model change verified on a live ledger across all three transfer
outcomes.

The review worked from the four published `0.3.2` tarballs, a clone of the
source, and a fresh cn-quickstart LocalNet pinned at `5c89291` with new Docker
volumes, new Ed25519 keys and two new external parties. Nothing from the earlier
reviews was assumed.


**An offer is not a settlement (A01).** The review created a real transfer,
had the recipient **reject** it with their own key, confirmed on the ledger that
no holding was created and that re-accepting was refused — and then fed the
persisted observation back through this library, which answered
`closureReadiness: 'eligible-for-closure'` with no flags. `recordFromUpdate` had
read the creation of a `TransferInstruction`, which is an offer awaiting the
receiver, and produced a record whose `effectiveAt` was the moment the *offer*
was made.

An `ObservationRecord` now carries `lifecycle` — `offered`, `settled`,
`rejected`, `withdrawn`, `unknown` — the `contractId` that correlates an offer to
its outcome, and `offeredAt`. `effectiveAt` exists only on a settled record.
`resolveOffer(offer, resolvingUpdate, input)` is the only route to `'settled'`,
and it needs a consuming exercise on that offer's own contract through a trusted
identity, a choice the policy names as an accept, and a result carrying the
completed tag naming holdings created in that same update. A consuming event is
not an acceptance: `Archive` consumes too. `toSettlementObservation` refuses
anything else and throws, so a record persisted before the outcome was known
cannot become a payment after a restart.

**Trust is your configuration, not the update's (A03).** Selection was
`String(templateId).includes('TransferInstruction')`, so
`untrusted:FakeTransferInstruction:SomethingElse` became a payment observation.
A `TransferTrustPolicy` now names exact `{packageId, module, entity}` triples,
the choice names grouped by what they prove, and the completed result tag. **This
package ships no default policy and no package ids** — which packages a network
runs is an external fact that differs between networks — and without a policy
`recordFromUpdate` produces no record at all.

**Two transfers are two (A04).** `.find()` meant an update carrying two 50-unit
transfers produced a record of 50 and dropped the other without a word.

**An observation identity is required and unique (A05).** A record with
`observationId` deleted still closed, and the output listed `null` where its
identity should have been.

**Nested required fields are required (A11).** `{admin: '', id: ''}` satisfied
"instrument is present" because the object was there.

**Policy evidence is an own property, and satisfaction is literal `true` (A02).**
A requirement whose id was `toString`, with an **empty** evidence table, found
`Object.prototype.toString`: not `undefined`, and truthy, so an independent
approval nobody had given read `satisfied`.

**A lone surrogate is refused at every UTF-8 boundary (A06, A06-b).**
`validate()` called `message: '\uD800'` valid and `toCanonical()` on that same
payload threw. Worse, `percentEncode` handed it to `TextEncoder`, which
substitutes U+FFFD, so `decode(encode(x))` came back a **different artifact with
a different digest**, silently.

**A control character is not a URI character (A09).** The NDEF parser refused
`0x7f`; the encoder wrote it, producing a record this package could not read
back.

**An identity is not a join (A07).** `` `${admin}/${id}` `` could not tell
`{admin:'registry/asset', id:'USD'}` from `{admin:'registry', id:'asset/USD'}`,
so a request for one reconciled as a match against a settlement in the other.
`acceptedConversions` is now a list of `{instrument, rate}` pairs.

**A due date is a day (A08).** `dueDate: '2026-09-13'` became the instant
`23:59:59Z`, so a payment at `23:59:59.500Z` was late. `expiry` keeps its own
boundary, which is an instant's.

**Every `domains` entry is a hostname (A10).** A scheme, a port, a wildcard and
an empty string all validated. Nothing was bypassed — a url whose host is absent
still fails `DOMAIN_MISMATCH` — but an author got no error and an entry that
could never match.

**Documentation that ships inside the package is derived and checked (A12).**
The `SPEC.md` in this tarball was six lines behind the root document.

### Migration

| before | after |
|---|---|
| `recordFromUpdate(raw, {observationId, observedAt, metadataKeys})` | add `trust: TransferTrustPolicy` |
| `record.effectiveAt` on a fresh record | `record.offeredAt`; `effectiveAt` appears when settled |
| `toSettlementObservation(offerRecord)` | `resolveOffer(...)` first, then convert |
| `SettlementObservation` literals | add `lifecycle: 'settled'` |
| `acceptedConversions: { 'admin/id': '1.00' }` | `[{ instrument: { admin, id }, rate: '1.00' }]` |

`lifecycle` is required in TypeScript so a caller has to state it; omitted at
runtime it reads as `'settled'`, which is what the type has always meant for a
caller who hand-builds one. What changed is that this library will no longer
*produce* a settlement observation from an offer. A caller who does not migrate
`acceptedConversions` gets a named `malformed` entry, never a wrong total.

**Minor, not patch.** Every one of these narrows what an input is accepted as,
and `CONTRIBUTING.md` classifies that as minor while `0.x`. A caller handling
well-formed Unicode, ordinary URIs and boolean evidence sees no change.

### Verified live

All three transfer outcomes, on a fresh LocalNet with new volumes, new keys and
new parties: accept (`12208b825d…`, payee holds `1.5000000000`, settlement time
is the acceptance's), reject (`12208c4b5a…`, holdings unchanged) and withdraw
(`122058ace5…`, holdings unchanged, and the choice name read out of the ledger
rather than written from documentation). See `examples/localnet-e2e/EVIDENCE.md`.

### Corrected before release, after a follow-up review of the candidate

Three findings on the 0.4.0 candidate itself, all against the same reviewer's
ledger evidence.

**An unstated `lifecycle` is `unknown`, never `settled` (R01).** The candidate
read an omitted field as a settlement and called it backwards compatibility. The
review took the **persisted pre-0.4 record of a transfer the recipient had
rejected on a real ledger**, wrote it to JSON, read it back, and reconciled it:
`eligible-for-closure`, no flags — the finding this release exists to close,
reached by the one route `toSettlementObservation` does not guard. `null` and
every near miss are `unknown` too. **`migrateLegacyRecord(legacy, {offer,
resolution?}, input)`** rebuilds such a record from the offer update,
cross-checks the stored fields against it, and resolves it with the update that
ended it; with no resolving update the answer is `offered`, which closes
nothing. Writing `lifecycle: 'settled'` across old records is not a migration.

**A contract id is not evidence that value arrived (R02).** `resolveOffer`
filtered `receiverHoldingCids` to the ids it could find and settled on the
remainder, so an acceptance naming two holdings and creating one settled, a
credited holding with no payload settled, and a holding created **for somebody
else** settled. Every named holding must now resolve to a created event carrying
a `Holding` interface view the policy trusts, whose `owner` is the offer's
receiver and whose `instrumentId` is the offered instrument. The token standard's
view is `{owner, instrumentId, amount}` for every registry; a registry's private
`createArgument` is not (Amulet's amount is `{initialAmount, createdAt,
ratePerRound}`). A settled record's `amount` is now the sum of what those views
say arrived, not the offer's amount copied across — a short credit settles and
reconciliation calls it partial, because that is reconciliation's question.

`TransferTrustPolicy` gains **`holdingInterfaces`**. The Ledger API returns the
view only when the query asks for the interface; a wildcard filter alone gives
`interfaceViews: []`, and the refusal says so.

**A record now says which event changed it (R03).** Every outcome carries
`resolution: {updateId, contractId, choice, effectiveAt, sourceHash}`. A settled
record kept the offer's source hash and nothing of the acceptance's; a rejected
or withdrawn record kept neither the update nor the time nor the choice. The
hash detects a changed copy and does not prove provenance, which is the
participant's authentication.

Migration for an integration is one field in the policy and one line in the
update query; for stored records it is `migrateLegacyRecord`.

**One holding is one credit (R04).** Resolving every named `receiverHoldingCid`
did not require them to be distinct, so a result naming one contract twice
summed its amount twice: a single `0.75` credit against a request for `1.50`
totalled `1.50` and reconciled `exact`. A repeat is refused rather than
de-duplicated — a result that names one credited holding twice contradicts
itself, and collapsing it silently makes incoherent evidence look coherent. Two
distinct holdings of `0.75` still sum to `1.50`.

## 0.3.2

_2026-09-09_

**A consumer could not read the version of a package they had installed.**

All four `exports` maps omitted `./package.json`, so
`require('@payvol/core/package.json')` answered
`ERR_PACKAGE_PATH_NOT_EXPORTED`. Reading a dependency's own version is ordinary
work: bug reports, telemetry, compatibility branches. The only routes left were
reading through `node_modules` by path, which breaks under pnpm's layout and in
bundlers, or not knowing.

Patch: a subpath that threw now resolves, and nothing a correct caller already
received has changed.

### No other change

Republished so the four packages stay on one version, which is what
`.changeset/config.json` declares and what makes a tested combination
identifiable.

## 0.3.1

_2026-09-08_

**A second technical review of 0.3.0 reported five findings. This release closes
all five, at one boundary rather than five patches.**

Conducted by the project maintainer using a separate toolchain, working from the
published 0.3.0 tarballs, the public site, and a clone of the source at
`9c26866`. Prior results were not assumed: the registry was re-read, tarballs
re-verified, and the earlier review's tests used only as re-runnable regression
input.

The review named the cause the five share, and it is the more useful finding:
**0.3.0 fixed the shape each earlier finding showed, not the class.** F07 caught
a field that was absent; N01 is the same field present and unparseable. F11
caught `'oops'`; N03 is `'-0.5'`. F03 bounded hour 24 in the `0.1` date parser;
N04 is the `0.2-draft` parser, a second copy that never received it.

**Patch, because nothing a correct caller receives changes.** Clean observations
produce byte-identical records with identical `recordId`s. What changes is that
malformed input which previously threw, or was silently dropped, now reports.

### One validation boundary at observation intake

Every field the reconciler judges on is now checked for presence **and validity**
at a single boundary, in `reconcile()` and `recordFromUpdate()`:

- **`null` is `undefined`.** Both mean absent evidence, and absence already
  degrades an axis to `'unknown'` with `missing-evidence`. An observation whose
  `instrument` was `null` used to vanish from the evidence entirely while closure
  proceeded (N02).
- **Present but unusable marks the observation malformed**, with the failing
  field named in a new optional `malformed` list on the record, and the field
  withdrawn so the axis it feeds reads `'unknown'`. An `effectiveAt` of
  `'invalid'` was previously filtered out by `Date.parse` and vouched for by a
  valid sibling, producing `eligible-for-closure` on a payment whose time was
  never proven (N01).
- **`closureReadiness` cannot reach `eligible-for-closure`** while anything in
  the observation set is malformed.
- **Settlement amounts are unsigned decimals.** `'-0.5'` passed the old signed
  test and threw `SyntaxError: Cannot convert - to a BigInt` from inside the
  matcher; it is now refused at intake with the named flag `negative-amount`
  (N03).
- **Absent `updateId` or `profile` flags `missing-evidence`.** Neither feeds an
  axis, but deduplication and version-conflict detection run on them, so their
  absence is evidence those checks could not cover.
- **`recordFromUpdate` guards `null` and non-object at every level** before
  reading. `events: [null]` threw `TypeError: Cannot read properties of null`
  from the function whose entire purpose is absorbing malformed ledger responses
  (N05). It also now refuses a present-but-invalid `effectiveAt` or `amount`,
  naming the field, rather than storing a record that cannot be reconciled.

### One RFC 3339 parser for both profiles

`src/rfc3339.ts` is now the only implementation. The `0.1` validator and the
`0.2-draft` validator each carried their own copy, so bounding hour 24 in one
left `2027-07-01T24:00:00Z` valid in the other (N04). Fixing a shared rule in one
of its copies is how that finding was manufactured.

### The class is pinned, not the instances

A property test mutates every judged field of every observation in a valid
two-payment set to absent, null, wrong type, invalid value and NaN-producing
string, and asserts the result is never `eligible-for-closure` and never throws.
It found a sixth gap while being written: an absent `updateId` blocked nothing.

One documented exemption: `updateId` **content** gets no format rule. Every other
field is cross-checked against the request or has a grammar of its own; an update
id is the ledger's opaque identifier, and the `1220`+hex shape seen on devnet and
LocalNet is an observation rather than a specification. Refusing formats we cannot
cite would reject real ledgers.

## 0.3.0

_2026-09-08_

**A technical review of the four packages at 0.2.0 reported fifteen findings.
This release closes all fifteen.**

The review was conducted in September 2026 by the project maintainer using a
separate toolchain, working from the published 0.2.0 tarballs, the public site,
and a clone of the source at `d39c8c7`. It was not commissioned to produce a
passing result. All fifteen findings were reproduced before any fix, and all
fifteen are fixed here.

Against 0.2.0 its 113-check harness reported 92 passed and 21 failed.

The work stands on the findings, not on who ran it.

**Most of what follows changes what a caller receives.** That is the point of the
fixes, and while below 1.0 it is a minor bump rather than a patch.

### `reconcile()` certifies less, and stops throwing

**It no longer reports `eligible-for-closure` on evidence it did not check
(F07).** Each axis used to drop the observations that omitted its field and judge
the axis on the ones that remained, so two payments of 50 against a request for
100, with the receiver missing from the second, read `receiver: 'match'` and
reached closure. The second payment's receiver had never been proven, only never
looked at. An axis is now decidable only when every observation carries the field
it is judged on, and otherwise returns `'unknown'` with `missing-evidence`.

**An accepted conversion rate is now applied (F08).** `acceptedConversions` is
documented as "the rate to the requested instrument" and nothing multiplied by
it, so a 50 USD observation at rate 2 totalled 50. Rates now apply in fixed-point
decimal, so 0.5 is exact.

**An observation claiming the wrong profile is a conflict (F10),** even when it
is the only observation.

**It is total over untrusted observations (F11).** A non-numeric amount threw
`SyntaxError: Cannot convert oops to a BigInt`; a `null` in the array threw a raw
`TypeError`. Both are now reported as `unknown` / `missing-evidence` /
`malformed-metadata`. Missing *arguments* still throw `PayvolError`: a
programming error at the call site is not untrusted ledger data.

**`windowCovers` no longer claims a window it cannot read (F12).** Bounds were
compared only when they parsed, so `{from: 'invalid', to: 'invalid'}` returned
`true`. A given-but-unreadable bound now covers nothing; a reversed range is
rejected.

If your observations are complete, nothing here changes. If they are not, you
will see `requires-review` or `not-satisfied` where you saw closure eligibility.

### `encode()` can now refuse

**A request that validates may still not fit the URI transport (F04).** `decode`
refused anything over `MAX_ARTIFACT_LENGTH` and `encode` did not, so a valid
request could be encoded into a URI this library's own reader rejects. A message
of 1000 CJK characters produces 9057 characters against a limit of 8192. `encode`
now throws `INPUT_TOO_LARGE`. Callers who never wrapped `encode` will see a new
error where they previously got an unusable URI.

### `percentDecode()` refuses where it used to corrupt

**A raw astral character is no longer silently mangled (F02).** The loop walked
UTF-16 code units, so an emoji arrived as two surrogate halves, each UTF-8
encoded alone, and came back as two replacement characters with no error.
Percent-encoded input was never affected. An unpaired surrogate is now refused.

### `validate()` and the canonicalizer reject more

- **A dynamic `url` must parse and have a host (F01).** `https://` passed the
  prefix test, and was caught only when `domains` was supplied, so the artifact
  declaring *less* was the one that passed.
- **RFC 3339 time components are bounded (F03).** `2027-01-01T24:00:00Z` matched
  and `Date.parse` rolled it into the next day. Hour is 00-23.
- **Invalid Unicode cannot be canonicalized (F05).** RFC 8785 §3.2.2.2 requires
  it to be rejected; an unpaired surrogate was canonicalized and hashed. Both
  profiles refuse it.

### Documentation only

**F09 changed no behaviour.** The review found that with `allowPartial: false`,
two payments of 50 against a request for 100 reached `eligible-for-closure`, and
left the resolution open. `allowPartial` governs whether an incomplete **total**
is acceptable; several payments that together reach the requested amount satisfy
it. A single-payment constraint is a separate requirement, reserved for the M1
Requirement vocabulary. The field name and behaviour stay; the type doc and
`SPEC.md` §9 were wrong and now say this (ADR-0108).

### Also

`engines.node` is now `>=20.19.0`, matching what the resolved `@noble/hashes`
requires. The README states what each of the three version numbers versions: the
npm version, the data profile inside an artifact, and `SPEC.md`'s own revision.

## 0.2.0

_2026-09-06_

**Identical in content to 0.1.1. Republished at the honest version number.**

0.1.1 carried a breaking change: `runAllVectors` changed signature and the Node
loaders moved to a subpath. Under semver that is a minor bump while below 1.0,
never a patch, and shipping it as a patch put a breaking change where a consumer
using a caret range would take it without being asked. 0.1.1 is deprecated
pointing here.

Nothing else changed. If you are on 0.1.1 the upgrade is the version number.

## 0.1.1

_2026-09-06_

Documentation and safety, from a first-run audit by a developer with no access to the repository.

- `validate()` now returns `warnings`. A recipient that is not a full 68-hex party id, or an instrument whose admin is not one, is reported as well formed and not settleable rather than passing silently. `valid` still answers shape only.
- `reconcile()` called with missing arguments refuses with a named `PayvolError` instead of throwing `TypeError: Cannot read properties of undefined`.
- **`SPEC.md` now ships inside the package**, so the normative document is in the tarball regardless of repository visibility.
- README: what a Canton party id and an instrument id are and where to get them; a runnable `0.2-draft` example that names the artifact/payload boundary; a "now what" section on getting a request paid; Node support stated.

## 0.1.0

_2026-09-06_

First public release.

- `canton:` URI encode and decode, canonical JSON (JCS, RFC 8785) and validation for profile `0.1`.
- The `0.2-draft` profile on the `@payvol/core/draft02` entry point: structured payee, instrument, requested-receive, execution-scope and security-requirement objects, the domain-separated payload digest, and the reconciliation model.
- `validate()` reports `signatureVerified` as `absent` or `not-checked`, never as verified: the Canton external party key and signature scheme is an open question.
