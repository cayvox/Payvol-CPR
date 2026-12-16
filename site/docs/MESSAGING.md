# Messaging

The source every sentence on this site conforms to. If a page disagrees with this file, the page is
wrong.

Written 2026-08-27. Changes to the category sentence or the pillars need a reason recorded here.

---

## Category

Payvol is **the payment layer for Canton**. Not a wallet, not an issuer, not a chain: the layer that
carries a payment from the moment someone asks for money to the moment the books close.

**The category sentence. Used in the hero, and never modified:**

> Payments that explain themselves.

**The explanatory line under it:**

> The open payment layer for Canton.

Both are exact strings, and both live in `src/lib/product/messaging.ts` rather than in the page.
`copy.test.ts` asserts them, so an edit fails the build rather than drifting quietly.

### How this sentence was chosen

The hero became full-bleed footage, and a headline read against moving pictures is read in a glance
or not at all. The criteria, in order: it names what the product does for someone rather than what
it is built on; four to six words, and no comma; it survives being read alone; and it claims nothing
we cannot defend, which here means nothing implying that payments close themselves.

**Chosen: "Payments that explain themselves."** Four words. It says the thing the whole product is
about, which is that the identifier travels with the payment so money arrives already tied to what
it paid for. It describes what arrives, not what happens afterwards, so it does not cross the
Reconcile boundary below.

Considered and not chosen:

| Candidate | Why not |
| --- | --- |
| Ask for money on Canton. Know exactly what arrived. | The previous sentence and the design package's deck verbatim. Not wrong: two sentences and eight words, and it spends the first four naming the chain. |
| Money that arrives explained | Same idea, weaker verb. "Arrives explained" reads as a state something did to it; "explain themselves" is the payment doing it. |
| Ask once. Know exactly what arrived. | Six words but two sentences, which is the shape the change was made to leave. |
| The payment layer Canton was missing | Names what it is built on rather than what it does for someone, which is criterion one. It also makes a claim about Canton rather than about us. |

None of the four overclaims, so none is in the banned list in `copy.test.ts`. What IS banned there is
the closure claim, by shape rather than by string, because the shorter a headline gets the more
tempting it becomes and a future editor will write a new sentence rather than reuse a banned one.

### The drift this correction fixes

Until now this section still recorded "Canton settles money. Payvol runs the payment." as the
category sentence. That had not been true since pass 8, when the sentence became "Ask for money on
Canton. Know exactly what arrived." in code. The deck and the code disagreed for two passes and no
test compared them, because `copy.test.ts` asserts the CODE against a literal and never reads this
file. Recorded rather than quietly corrected: the deck is only authoritative if it is maintained,
and this one was not.

## The three pillars

Every page ladders up to one of these. A section that belongs to none of them is cut.

**1. The open profile.** One canonical request format, one digest, one conformance suite. Anyone can
implement it and prove they implemented it correctly. This is what makes Payvol a standard rather
than a product.

**2. The six modules.** Request, Verify, Route, Observe, Reconcile, Connect. Each installs
separately, each reads the same profile. This is what makes it usable today.

**3. The evidence.** Every claim on this site is derived from a committed artifact or asserted by a
test. This is what makes it credible without a customer list.

## Proof strategy

Large infrastructure projects prove themselves with adoption numbers: transaction volume, named
institutions, chains supported. We have none of those and will not imply we do.

What we have is stronger for an engineer evaluating a standard: **everything we say is checkable.**
The settlement is committed as a fixture. The digest is recomputed at build time and compared
against what the ledger returned. The conformance vectors run in the reader's own browser. The
visibility claim comes from fetching the same settlement as four different parties.

So confidence comes from **specificity, not volume**. Where another project writes "trusted by
leading institutions", we write what was measured, in which environment, on which date, and link to
the artifact.

This is a visible virtue, not an apology. `/evidence` exists to say it in one place: this site
publishes only what it can prove, and here is how to check each one.

### Never write

Any of these is a build failure, not a review comment:

- trusted by, leading, enterprise grade, battle tested, institutional grade, industry standard
- any transaction volume, any user count, any customer name without written permission
- any count of institutions, banks, chains or networks that we cannot cite

### Always carry scope

Any sentence reporting a measurement carries three things: **which path, which environment, which
date.** A measurement without them reads as a general claim, and it is not one.

The canonical form: *measured on devnet, on 2026-08-27, on the direct transfer path.*

## Audience order

Write for these three, in this order, on every page.

**1. The payments or treasury person with an invoicing problem.** They decide. They do not know what
a canonical artifact is and do not need to. Lead with what happens to their invoice.

**2. The engineer who has to integrate.** They evaluate. They need the mechanism, the field names
and the failure modes, and they need them within two scrolls.

**3. The ecosystem reviewer judging whether this belongs in Canton.** They gatekeep. They will
check a claim at random. Never make them wince.

## Voice

Confident, concrete, short. A serious infrastructure company that happens to be early, not a startup
performing scale.

- **Outcome before mechanism.** "Get paid in any wallet" before "canonical request artifact".
- **One idea per sentence.**
- **Numbers where we have them, nothing where we do not.** No rounding up, no "over", no "up to".
- **Technical precision is the selling point in the technical sections.** Do not soften it.
- **Every page has one sentence a reader can repeat to a colleague.** Write that sentence first.
- Where the honest sentence is longer than the punchy one, use the honest one. Precision is the
  brand.

### Banned words and shapes

In addition to the six strings already in the harness:

seamless, unlock, empower, revolutionise, revolutionize, next generation, trustless, blazing fast,
simply, just works, the future of, cutting edge, game changing, robust, leverage (as a verb).

No sentence opens with "In today's". No em dashes or en dashes anywhere.

## Status discipline

Module status comes from `site/src/lib/product/modules.ts` and nowhere else. Three values, and the
difference is what has run, not how anyone feels:

| status | means |
|---|---|
| `available` | the code ships and there is evidence of it having run |
| `in-development` | the code exists and is reachable, and what it grows into is not finished |
| `planned` | the design exists, the code does not |

A `planned` module's page does not describe itself in the present tense as if deployed. It says what
it will do and what it does not do yet.

## The exact statements

These are fixed wordings. They are exact because they are the ones most likely to be softened by a
later edit, and each is asserted by test.

**Visibility.** The payer, the payee and the instrument registry see the settlement metadata. A
party that took no part sees nothing. This is structural to the template the transfer settles
through, not a Payvol choice, and no Payvol-side change narrows it.

**Reconcile's boundary.** Payvol classifies and hands over. The ERP closes.

**Observe's spine.** After the payee accepts, the digest leaves the active contract set and survives
only in the update history, so an adapter reads the update stream rather than querying active
contracts.

**The allocation route.** Untested. Two blockers were recorded: no allocation request to allocate
against, and no executor application. Nothing on this site implies it works today.

**Signature verification.** Not performed by any implementation yet, because the Canton external
party key and signature scheme is an open question. The bytes a signature must cover are pinned by
conformance vector.
