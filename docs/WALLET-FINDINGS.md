# Wallet findings

Things observed in real wallets while building Payvol, which are **not** defects in Payvol and not
defects in the carriage of a request. They are recorded because an integrator meets them, and
because a finding nobody wrote down is one the next person rediscovers.

Each entry says what was observed, where, and whether it affects correctness. **Nothing here is
inferred from source**; every entry names the run or the page it came from.

---

## 1. A memo can arrive intact and still be labelled so the user cannot tell where it went

**Wallet:** 5N Loop · **Observed:** 2026-09-04, devnet, transaction history page · **Correctness:**
unaffected.

Loop carries the memo faithfully. The string reached
`splice.lfdecentralizedtrust.org/reason` — the exact metadata key Payvol reads back — and Loop's own
history page shows it against the same `updateId`.

It shows it as **Description**. There is **no field named `memo`, `meta`, `reason` or `metadata`
anywhere on that page**.

So a user reconciling by eye has no way to know the text they typed is the same text a payee's
system will match on, and an integrator reading the UI would not guess which key to look under. The
reference is carried correctly and presented under a name that says nothing about where it went.

**Why it is worth recording rather than fixing:** it costs nothing at settlement and everything at
support time, and it is the wallet's own naming to change.

## 2. A self-transfer is described in two contradictory directions at once

**Wallet:** 5N Loop · **Observed:** 2026-09-04, devnet, transaction history page · **Correctness:**
unaffected.

For a single transfer where payer and payee are the same party, the page header reads **Received**
while the Type row on the same record reads **Sent**.

Both are defensible in isolation and they cannot both be the primary framing. Not chased: a
self-transfer is an artifact of how this experiment isolates its question, not a shape real users
send.

## 3. `From` and `To` render as the same truncated string

**Wallet:** 5N Loop · **Observed:** 2026-09-04, devnet, transaction history page · **Correctness:**
unaffected.

They were genuinely the same party in this run, so the values are right. The finding is that the
truncation is short enough that two different parties sharing a prefix would render identically —
and this repository has just spent four runs on a party id that was wrong in characters a
truncation would have hidden (ADR-0071).

Not chased, and noted because the failure mode is the one we met: **a truncated identifier that
looks complete.**

## 4. Loop hands over the ledger transaction tree, once, on a channel with no second chance

**Wallet:** 5N Loop · **Established:** 2026-09-05 from `docs.fivenorth.io/loop-sdk` and
`@fivenorth/loop-sdk@0.13.4` · **Correctness:** unaffected — this is a capability, not a fault.

Loop has **no route that reads an update by id**. Confirmed twice: nothing matching `updates/` or
`update-by-id` appears anywhere in the published package, and Loop's own server guide lists
*pending* transfers by querying `getActiveContracts` with the `TransferInstruction` template rather
than by any id lookup. "Query DAML contracts", in Loop's own words, is exactly
`getActiveContracts({ templateId?, interfaceId? })` — no offsets, no history, no by-id.

But its `TRANSACTION_COMPLETED` WebSocket push carries `update_data`, which Loop's **v0.8.0 release
note** defines verbatim as *"the ledger transaction tree"*.

So Loop does surface ledger-derived data — once, at completion, on a channel that cannot be replayed.
Any consumer that is not listening at that instant has lost it. Recorded here because an integrator
reading only the HTTP routes concludes Loop offers no read access at all, and that is wrong.

**Related, and upstream rather than Loop's:** `@partylayer/adapter-loop@0.5.0` receives this payload
as `onTransactionUpdate` and passes it to `ctx.logger.debug(...)`. The one channel where Loop
volunteers the ledger's own account is logged at debug level and dropped.

## 5. Walley's ledger proxy restricts the origin, never the path

**Wallet:** Walley · **Established:** 2026-09-05 from `docs.walley.cc` and
`@k2flabs/walley-dapp-sdk@1.2.0` · **Correctness:** unaffected.

`handleLedgerApi` forwards **any** resource to `${apiBaseUrl}/v1/proxy${resource}` with the session
bearer token. The only client-side restriction is `allowedApiOrigins`, which constrains where the
token may be *sent* — the proxy's origin — and never which path is requested.

The documentation describes the proxy as read-only and names `/v2/state/active-contracts` as its
example; the Python SDK's passthrough example is `/v2/updates/flats`. **`/v2/updates/update-by-id`
is not named in either.** So the `/v2/updates/*` family is documented as forwardable while that
exact path is inferred, and whether the server-side proxy permits it is one authenticated request
away. That is why the experiment asks rather than assumes, and records a refusal as an answer.

## 6. Loop submits its own fee transaction first, on the same socket, under its own command id

**Wallet:** 5N Loop · **Observed:** 2026-09-05, devnet, live run · **Correctness:** unaffected —
this is how Loop charges, not a fault. It is a **correlation hazard**, and it caught us.

A single `loop.wallet.transfer(...)` produces **two** `TRANSACTION_COMPLETED` pushes on the pairing
WebSocket, and **the fee arrives first**:

| # | `command_id` | what it is |
|---|---|---|
| 1 | `cantonloop_fee:…:fee` | Loop's own fee transaction — two Amulets archived, one created |
| 2 | the transfer's own id | the transfer, carrying the memo |

The fee push is a complete, well-formed completion: it has an `update_id`, a `status` of
`succeeded`, and a populated `update_data` transaction tree. Nothing about it looks partial. It
simply is not yours, and it carries no memo, because a fee has none.

**Any consumer correlating by "the first push" gets the fee.** We did. The capture recorded the fee's
tree as the answer to *where does a memo land*, found no metadata in it, and — because `ok` then
meant only "a payload arrived" — reported that absence as a successful read and certified it in the
fixture's provenance.

**The rule:** correlate on `update_id` equal to the updateId the transfer returned, or `command_id`
equal to the returned commandId. Keep listening until one matches, the socket closes, or a deadline
passes; treat each of those three outcomes as a distinct fact. `@partylayer/adapter-console`'s
`ConsoleTransferWaiter` already does exactly this for the same reason — it buffers every event,
resolves the command id, then scans only for the terminal event whose `commandId` matches.

**And a second rule the same incident produced:** an empty extraction on a successful read is a
signal, not a success. A response that arrives and contains none of what you were looking for must
not be recorded as having found it.

## 7. The reason reaches the standard's own event log, not only the choice argument

**Source:** live devnet transfer, 2026-09-05, 5N Loop · **Correctness:** this is the good news.

The memo reaches `splice.lfdecentralizedtrust.org/reason` in the `TransferFactory_Transfer` choice
argument — and it also appears on the Token Standard's **`EventLog_HoldingsChange`, on both legs.**

That matters more than the choice argument does. A choice argument is a property of the transaction
that was submitted; an event log entry is what the standard emits for holdings changing hands. A
payee's observer reading the standard's own event log sees the reference **without having to know
which choice was exercised or how the payer's wallet framed it.** It is the difference between
reconciliation that depends on the sender's shape and reconciliation that depends only on the
standard.

Recorded as a finding rather than folded into the spec because it is an observation about where the
value is *visible*, and the spec's claim is about where it is *put*.

## 8. Loop writes its own metadata keys alongside ours, and ours survives

**Wallet:** 5N Loop · **Observed:** 2026-09-05, devnet · **Correctness:** unaffected.

The metadata map on the settled transfer carries **Loop's own keys next to
`splice.lfdecentralizedtrust.org/reason`**. Ours is not replaced, not namespaced away, and not
reordered into anything lossy — it is simply one entry among several.

**The rule this fixes in place: Payvol reads by key, and never assumes the map is its own.** A
reader that treated the metadata as Payvol-shaped — expecting one entry, or a known set, or
validating that nothing else is present — would break on a wallet doing something entirely
legitimate. The map belongs to the transfer, not to us; we contribute one key to it and look that
one key up.

This is why the read side needed no change when the write side moved from `reference` to `memo`
(ADR-0076): it was already a lookup rather than a shape assumption.

## 9. Walley's proxy refuses `/v2/updates/update-by-id` with 403 PERMISSION_DENIED

**Wallet:** Walley · **Observed:** 2026-09-05, devnet, `dev.walley.cc` · **Correctness:** unaffected
— this is **policy, not a defect.**

Walley's documentation describes the ledger proxy as read-only and names `/v2/state/active-contracts`
as its example; its Python SDK's passthrough example is `/v2/updates/flats`. We asked whether
`/v2/updates/update-by-id` was carried, because no document said either way.

It is not. The proxy answers **403 `PERMISSION_DENIED`**.

That is a deliberate boundary and a reasonable one: update history is the whole record of what a
party was involved in, and a wallet handing a dApp an unrestricted window onto it is a much larger
grant than letting it read that party's current holdings. **`/v2/state/active-contracts` is
permitted**, and that is what the receiving-side read uses.

**The consequence, stated so it is not rediscovered:** no wallet reachable from a browser today
permits an independent read of an update by id. Loop has no such route at all (finding 4), Walley
refuses it by policy, and Console and Nightly are unavailable. A capture's ledger-side evidence
therefore comes from what the wallet volunteers, not from a read we perform — and that limit belongs
next to the evidence rather than discovered later.

## 10. Walley provisions transfer preapprovals for its users, with its own provider party as witness

**Wallet:** Walley · **Observed:** 2026-09-05, devnet, from the settled transaction tree ·
**Correctness:** unaffected — this is a product decision, and a consequential one.

The transfer to the Walley party **settled immediately** rather than landing as an offer, because
the recipient holds a `TransferPreapproval`. Walley provisions these for its users, and its own
**provider party appears as a witness** on the preapproval.

Two consequences worth stating.

**For the payer:** a Payvol request paid to a Walley user settles in one step, with no accept. That
is the better user experience and it is not universal — a recipient without preapproval gets a
`TransferInstruction` and nothing moves until they accept it, which is what our own 2026-08-01
capture recorded.

**For anyone reasoning about who sees what:** the provider party is a witness to the preapproval,
not to the transfer's metadata. It is named here because "the recipient is preapproved" is not a
property of the recipient alone — a third party provisioned it and is visible on it — and a
disclosure analysis that models only sender, receiver and admin would miss it.

## 11. `TransferPreapproval_SendV2` has its own `description` field, and Loop writes the memo twice

**Standard + wallet:** Splice `TransferPreapproval_SendV2`, exercised by 5N Loop ·
**Observed:** 2026-09-05, devnet · **Correctness:** unaffected.

The preapproved path does not go through `TransferFactory_Transfer`. It exercises
`TransferPreapproval_SendV2`, which carries a **dedicated `description` field** — a first-class
argument, not a metadata key.

Loop writes the memo **into that field and under `splice.lfdecentralizedtrust.org/reason`**. Both.

**Why that matters to a reader:** a correlation implementation that looked only at `description`
would work on this path and fail on the instruction path, which has no such field; one that looked
only at `/reason` works on both. Payvol reads `/reason`, so it is already on the right side of this
— but the duplication is the kind of thing that makes a narrower implementation look correct until
the other path is exercised.

## 12. The reference reaches the payee's own event log, with the payee as sole observer

**Standard:** `EventLog_HoldingsChange` · **Observed:** 2026-09-05, devnet · **This is the finding
that matters most.**

The recipient's own `EventLog_HoldingsChange` — **with the recipient as sole observer** — carries
`splice.lfdecentralizedtrust.org/reason` in its transfer leg.

So the reference is **not only in the payer's command.** It is in an event the payee is party to, on
their own view, emitted by the standard rather than by the sender's choice of shape. That is what
Walley displays to its user, and it is what Match reads.

**Stated plainly, because it is the claim the product rests on: the reference provably reaches the
payee's own event log.** Everything before this established where the payer *put* it. This
establishes that the payee can *see* it, without access to the payer's transaction, without knowing
which choice was exercised, and without a relay.

## 13. The standard adds `/sender` and `/tx-kind` to the exercise result metadata

**Standard:** Splice Token Standard · **Observed:** 2026-09-05, devnet · **Correctness:**
unaffected — useful, and not ours.

The exercise result's `meta` carries `splice.lfdecentralizedtrust.org/sender` and
`splice.lfdecentralizedtrust.org/tx-kind` alongside `/reason`. These are written by the **standard**,
not by the caller.

Worth recording for two reasons. A reader matching on the metadata map must expect keys it did not
write — see finding 8, where Loop's own keys sit beside ours — and this is a second, independent
source of them. And `/sender` and `/tx-kind` are genuinely useful to a reconciler: they say who sent
it and what kind of movement it was, without the reader having to infer either from the event shape.

## 14. Walley's proxy was never refusing the route — it was enforcing visibility

**Wallet:** Walley · **Observed:** 2026-09-05, devnet · **Correctness:** the proxy is behaving
correctly, and finding 9 was half wrong.

Finding 9 recorded a `403 PERMISSION_DENIED` on `/v2/updates/update-by-id` and read it as **policy**:
the wallet declining to forward that route. That reading was wrong, and the correction matters more
than the original.

The 403 was **Canton privacy working as designed.** We asked `walley-anil` about a **self-transfer
it was not party to**. A party cannot read an update it has no stake in, and the ledger said so. When
the same route was asked about a transfer `walley-anil` *was* the recipient of, **it answered** —
returning a real `Transaction` with `recordTime` and the created `Amulet`.

**That is the first independent ledger read in this repository.** Every ledger-side value held before
it came through a wallet's own account of the transaction; this one is the ledger answering for
itself, fetched by us.

**The lesson, which is not about Walley:** a 403 from a privacy-preserving ledger is ambiguous
between *"you may not use this route"* and *"you may not see this data"*, and the two have opposite
consequences for a design. We recorded the first and it was the second. **The disambiguating test is
to re-ask as a party who is genuinely entitled**, and it costs one request.

## 15. The flat view answers, and does not carry the reference

**Standard:** Canton JSON Ledger API · **Observed:** 2026-09-05, devnet, through Walley's proxy ·
**Correctness:** unaffected — a shape fact, not a defect.

`/v2/updates/update-by-id` with `TRANSACTION_SHAPE_ACS_DELTA` returns a flat `Transaction`: created
and archived events, `recordTime`, and no `ExercisedTreeEvent`. So it carries **no `choiceArgument`
and no `splice.lfdecentralizedtrust.org/reason`.**

The reference lives in the **tree**: in the exercise's `choiceArgument`, and in the
`EventLog_HoldingsChange` the payee observes (finding 12). **Match needs the tree, not the flat
view** — which is the concrete shape of what "wire Match to a live read" actually requires.

**A successful read of a view that does not contain what you sought is not a failed read**, and our
own tooling got that wrong before it was separated (ADR-0082).

## 16. Walley's documented empty `filtersByParty` returns 400 on this Ledger API version

**Wallet:** Walley · **Observed:** 2026-09-05, devnet · **Correctness:** a documentation defect,
worth reporting to them.

`docs.walley.cc/build/ledger-api` gives this as its example:

```ts
body: JSON.stringify({ filter: { filtersByParty: {} }, verbose: false })
```

Against the Ledger API version behind `dev.walley.cc`, that shape returns **HTTP 400**. The request
that works names the party and supplies an `activeAtOffset`.

## 17. `activeAtOffset` was the cause of the empty holdings read

**Observed:** 2026-09-05, devnet · **Correctness:** our defect, now diagnosed.

The recipient-holdings probe returned zero contracts for a party whose wallet showed the holding
(ADR-0079). Asking four shapes and comparing them settled it: **the offset-less shape returned zero
and the offset-bearing shape returned six.** The missing `activeAtOffset` was the whole cause.

This is the value of asking every candidate rather than the most likely one. A single corrected
attempt would have produced six contracts and taught nothing about *why*; the comparison names the
cause, and the cause is now written where the next person reads it.

## 18. `walley-anil`'s `TransferPreapproval` expires 2026-09-11

**Wallet:** Walley · **Observed:** 2026-09-05, devnet · **Time-bound — this finding has an expiry
date, which is the point of it.**

The preapproval that made this transfer settle immediately (finding 10) **expires 2026-09-11.**

After that date, transfers to `walley-anil` **land as `TransferInstruction`s that must be accepted**
rather than settling in one step. Nothing about Payvol changes; the settlement path does, and a run
that "worked last week" will behave differently without any code having moved.

Recorded here so it is read as expected behaviour rather than diagnosed as a regression — and it is
also a live test of the offer path, which no run has exercised end to end yet.

## 19. The payee can read the reference from its own wallet, unprompted — Match is unblocked

**Wallet:** Walley · **Observed:** 2026-09-05, devnet · **This is the finding the product was
waiting for.**

The payee, reading through **its own wallet's proxy with no user prompt**, receives the **transaction
tree** for a payment it received — and that tree carries
`splice.lfdecentralizedtrust.org/reason` in the payee's own **`EventLog_HoldingsChange`** leg.

Every clause in that sentence is load-bearing:

- **The payee**, not the payer. The reference is readable by the side that needs to reconcile.
- **Its own wallet**, not our infrastructure. No relay, no index, no endpoint of ours.
- **Unprompted.** The read needs no popup and no approval — it is a read of data that party is
  already entitled to. A reconciler can run it on a schedule.
- **The tree**, not the flat view. The flat view answers and carries created and archived events
  only (finding 15); `/reason` lives in the tree.
- **`EventLog_HoldingsChange`**, the standard's own event, on the leg the payee observes — so the
  reference is legible without knowing which choice the payer's wallet exercised.

**What this settles.** Match's premise — *payments to your party, matched to the reference each one
carried, read from your own view* — is now demonstrated against a real payment rather than a
committed fixture. **Match can be wired to this.**

**What it does not settle.** One payment, one wallet, one deployment. And it is a read of a *known*
update id; a reconciler polling for *new* payments needs a stream or a repeated query, which is a
different route and has not been exercised. Match's data source is answered; its discovery loop is
not.

## 20. `carriesReference` was false on a tree that carried it three times

**Ours, not a wallet's.** Recorded here because the shape recurs and the diagnosis is cheap to get
wrong.

On the first real tree, the extracted metadata carried
`splice.lfdecentralizedtrust.org/reason` in three positions and our own verdict said the reference
was absent. **The tree was right and the comparison was wrong**: it tested against a memo minted at
page load, while the tree carried the reference of the payment being read — the app's
`INV-ANIL-001`, typed on the Request screen.

The plausible diagnosis was a path-shape mismatch in the walk, and it was not that. **Right value,
wrong expectation.** A comparison has two sides and only one of them was being checked.

The fix reports the `/reason` values it *did* find alongside the verdict, because a bare `false`
cannot distinguish *"no reference in this view"* from *"a different reference"* — and those point at
opposite problems. Pinned by `packages/payvol-conformance/src/reference-in-tree.test.ts` against the
three positions the live tree actually carried.

## 21. Walley never hands the dApp its bearer token, and that closes CIP-0103's direct path

**Wallet:** Walley · **Established:** 2026-09-05 from `@k2flabs/walley-dapp-sdk@1.2.0` and a live
connect · **Correctness:** unaffected — this is a deliberate security decision and a good one.

CIP-0103's direct-read arrangement has a dApp read **straight against the Ledger API** using an
endpoint and token the provider supplies. We tried it, and the live connect returned **neither
`apiBaseUrl` nor `accessToken`** — both null.

**Two things were wrong in our earlier reading of this, and the second matters.**

First, the type. `ConnectResult` declares `accessToken?: string` and `apiBaseUrl?: string` — **both
optional**. An earlier survey here recorded that Walley's `ConnectResult` "carries both", reading
the fields as guaranteed because they appear in the interface. That was a misreading of `?`.

Second, and more to the point: **`ConnectResult` is not what a dApp receives at all.**
`handleConnect` stores the full result internally as `this.session` and returns only:

```js
{ isConnected: true, isNetworkConnected: true }   // plus `signature`, if one was requested
```

`handleStatus` goes further and blanks the token explicitly, with Walley's own comment:
*"accessToken is blanked deliberately — status must not echo the credential back to callers."*

**So the credential is withheld on purpose.** The wallet holds the bearer and proxies on the dApp's
behalf; it does not hand a page a token that would let it read the ledger directly. That is the
safer arrangement, and it means **CIP-0103's direct path is closed on Walley by design rather than
by omission**.

**Nothing is blocked.** The proxy path works, returns the transaction tree, and is the route Match
will use (finding 19). The direct path was worth trying precisely because a refusal narrows the
question — and here the refusal is a design statement rather than a limitation.

## 22. Our own seed lost to stale storage, and "newest wins" would not have fixed it

**Ours.** Recorded because the reasoning generalises to any cache-versus-default precedence.

The app's own payment was seeded as the displayed run with `loadRun() ?? APP_FIRST_PAYMENT`, so
anything already in `localStorage` won — and the experiment's 08:29 run was there. The page kept
showing the wrong payment and the seed never appeared.

**Two obvious repairs are both wrong.** *Seed always wins* discards a real capture on every reload
and undoes the persistence the page needs. *Newest `savedAt` wins* fails because `savedAt` records
when a run was **persisted**, not when its payment happened: the experiment run was re-persisted at
11:45, hours after the 09:02 payment the seed describes.

The rule that works names the only thing that actually distinguishes them: **a stored run wins only
if it was captured after the seed was introduced.** Anything older is superseded by definition; any
run captured from here on keeps precedence. And the banner now says which of the two is on screen,
because a seeded run and a restored one are different claims about where the data came from.

## 23. The tree comes from `update-by-id` with `LEDGER_EFFECTS` — the dedicated route is 404

**Established:** 2026-09-05, devnet, through Walley's proxy · **This is the call Match makes.**

Two spellings were asked for the transaction tree. The answer is unambiguous:

| route | result |
|---|---|
| `POST /v2/updates/transaction-tree-by-id` | **404** — `HttpMethod(POST), uri: …/v2/updates/transaction-tree-by-id` |
| `POST /v2/updates/update-by-id` + `TRANSACTION_SHAPE_LEDGER_EFFECTS` | **answered, with the tree** |
| `POST /v2/updates/update-by-id` + `TRANSACTION_SHAPE_ACS_DELTA` | answered, flat, no reference |

So **`update-by-id` with `LEDGER_EFFECTS` is the call**, and `transaction-tree-by-id` does not exist
on this participant's API version. Had we tried only the dedicated route we would have concluded the
tree was unreachable and left Match fixture-backed — which is the argument for asking every candidate
rather than the most likely one.

**The reference appears four times in that tree**, not three as first assumed: the choice argument,
the exercise result, and the `transferLegSides` of **two separate** `EventLog_HoldingsChange` events —
one per leg, which is finding 7 shown rather than described.

## 24. `activeAtOffset` confirmed against the live ledger, with Walley's own example rejected

**Established:** 2026-09-05, devnet · Closes the diagnosis opened in finding 17.

Four shapes, one run, and the comparison is now measured rather than predicted:

| shape | contracts |
|---|---|
| Walley's documented `filtersByParty: {}` | **400** `INVALID_ARGUMENT` — *"filtersByParty and …"* |
| recipient named + `activeAtOffset: 2704444` | **14** |
| connected party named + offset | **14** |
| recipient named, **no offset** | **0** |

The missing offset was the whole cause, exactly as predicted, and Walley's own published example is
rejected by the Ledger API version behind `dev.walley.cc` (finding 16, now with the error text).

**And the holdings carry no reference**, as expected: 14 contracts, `carriesReference: false`. A
settled Amulet carries `dso`, `owner` and `amount`. The reference lives in the tree — which is why
Match reads the tree and not the ACS.

## 25. `transaction-tree-by-id` does not exist, and asking only it would have said "unreachable"

**Established:** 2026-09-05, devnet · **The shape here is more important than the fact.**

Two routes were asked for the transaction tree:

- `POST /v2/updates/transaction-tree-by-id` → **404**,
  `HttpMethod(POST), uri: …/v2/updates/transaction-tree-by-id`
- `POST /v2/updates/update-by-id` with `TRANSACTION_SHAPE_LEDGER_EFFECTS` → **the tree**

The first is the obvious address. It is named for exactly what we wanted, it is the one a reader
would reach for, and **it does not exist on this participant.** Had it been asked alone, the honest
conclusion from a 404 would have been *"the tree is unreachable through this wallet"* — and Match
would have stayed fixture-backed on a finding that was false.

**This is the same shape as `/wallets.json`.** We read `registry.partylayer.xyz/wallets.json` for a
month: it exists, answers 200, is well-formed, and lists five wallets — while the SDK reads
`/v1/${channel}/registry.json`, which lists ten. There, a plausible address answered *plausible
data*. Here, a plausible address answered *nothing*. Both produce a confident wrong answer from a
check that looks complete.

**The rule generalises past both:** an address that seems right is a hypothesis, not a route. Take
the endpoint from the code path that consumes it, or ask every candidate and compare — the second
costs one extra request and is available even when there is no code path to read, as here, where the
API version was the unknown.

**What Match calls:** `POST /v2/updates/update-by-id` with `TRANSACTION_SHAPE_LEDGER_EFFECTS`.

## 26. Range queries are permitted through the wallet proxy, and the tree range carries the reference

**Established:** 2026-09-05, devnet, by running the probe rather than reasoning about it ·
**This is what unblocked Match.**

All three candidates answered through Walley's proxy for the connected party, **with no sign-in
prompt** — the read needs no approval because it is data the party already holds:

| candidate | result |
|---|---|
| `/v2/updates/flats` over an offset range | **answered** |
| `/v2/updates/trees` over the same range | **answered — and carries `…/reason`** |
| `/v2/updates/flats` with `filter`/`verbose` | **answered** |

**So Match discovers and reads in one call.** The tree range both finds payments the reader was
never told about and carries the reference on the payee's own `EventLog_HoldingsChange` leg, so
there is no second lookup per hit.

**It was asked, not assumed, and it could have gone the other way.** The same proxy 404s a route that
does not exist (§25) and 403s data the party is not entitled to (§14), so a refusal here was entirely
plausible — and would have meant Match reconciles pasted ids and says on screen that it does not
watch. The design followed the answer rather than the answer being arranged to fit a design.

**What this does not establish:** the same question against a **validator**, which is the merchant
path and remains untested (`docs/WALLET-INDEPENDENCE.md`). A validator may permit more, less, or the
same. Match asks each transport separately for exactly that reason.
