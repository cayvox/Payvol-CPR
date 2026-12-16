# Payvol site: design contract

Extracted from the landing as it stands at commit `99c21bb` on `feat/site-product-pages`.
**Every rule below carries the `file:line` it was read from.** Nothing here is a preference; if a
rule has no citation it does not belong in this file.

This document is the acceptance criterion for every new page. A new page that needs a rule this
contract does not have adds the rule here, in the same commit that needs it, with its citation.

Paths are relative to `site/`.

---

## 0. Two systems, one boundary

There are two design systems in this repository and they do not mix.

| | landing / product pages | app |
|---|---|---|
| class prefix | `pv-` | `pva-` |
| stylesheet | `src/styles/global.css` (6,644 lines) | `src/styles/app.css` (2,228 lines) |
| loaded by | `src/layouts/Base.astro:2`, `src/layouts/Bare.astro:16` | `src/layouts/AppBase.astro:15-16` (both files) |
| theming | none | `.pva` token root, light + dark |

`app.css:20-22` states the boundary itself: *"Class prefix is `pva-`, distinct from the landing's
`pv-`, so the two design systems cannot collide in a shared stylesheet."*

**Rule 0.1 — Product pages are `pv-`.** Every `pva-*` class resolves against `--pva-*` custom
properties declared on the `.pva` root (`app.css:43-…`). Using one outside `AppBase` yields an
unstyled element. A shared component may not reference a `--pva-*` variable.

**Rule 0.2 — Product pages do not import `app.css`.** `AppBase.astro` is the only file that may.

> **Drift from `docs/02-SITE-IA.md:20-27`.** That plan says to build product pages on `pva-*`
> primitives. It cannot be followed as written: `pva-*` carries the app's two-theme token set, and
> the frontend brief forbids shared components depending on the app's theme variables. Product
> pages compose `pv-*` and are light.

---

## 1. Type

Three families, all self-hosted, declared `@theme` at `global.css:172-174`:

```
--font-display : 'Bricolage Grotesque', ui-sans-serif, system-ui, sans-serif
--font-sans    : 'Inter', ui-sans-serif, system-ui, sans-serif
--font-mono    : 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace
```

**Weights that exist.** Only these faces are loaded (`global.css:50-123`), so only these weights
may be asked for:

| family | weights available |
|---|---|
| Bricolage Grotesque | 600, 700 |
| Inter | 400, 500, 600, 700 |
| JetBrains Mono | 400, 500, 700 |

**Rule 1.1 — Never request a weight that has no face.** Asking for 800 gets a synthesised face.
ADR-0024 ("No synthesised font weight anywhere, asserted against the computed style") is the
standing decision.

**The landing scale, as declared:**

| role | class | rule |
|---|---|---|
| page title | `.pv-h1` | `global.css:219-226` — display, **600**, `clamp(2.5rem, 1.6rem + 3.9vw, 5.5rem)`, line-height `1.02`, tracking `-0.025em` |
| section title | `.pv-h2` | `global.css:231-238` — display, **600**, `clamp(2rem, 1.6rem + 1.4vw, 2.75rem)`, line-height `1.1`, tracking `-0.02em` |
| eyebrow | `.pv-eyebrow` | `global.css:249-258` — mono, **700**, `11px`, tracking `0.34em`, uppercase, `--pv-blue-600` |
| body | inherited | `global.css:211` — sans on `body` |
| mono run | `.pv-mono` | `global.css:1613-1618` — mono, `11.5px`, `#161a2b` |

**Rule 1.2 — A section opens eyebrow, then `.pv-h2`, then a lead paragraph.** Every one of the
eight landing sections does this; `HowItWorks.astro:158-159` is the plainest instance.

**Rule 1.3 — Nothing renders below 10px.** `site/README.md:305`.

**Rule 1.4 — Mono is for machine output only:** URIs, digests, canonical JSON, party ids, update
ids, reason keys, vector ids. Prose is never mono. The eyebrow is the single exception, and it is
mono because it is a label, not a sentence.

---

## 2. Spacing, container, rhythm

**Scale**, 8px based, `global.css:379-387`:

```
--pv-s1 8   --pv-s2 16   --pv-s3 24   --pv-s4 32   --pv-s5 48   --pv-s6 64   --pv-s7 96
--pv-nav-h 72        --pv-container 72rem
```

**Rule 2.1 — Every section body sits in `.pv-container`** (`global.css:415-419`:
`margin-inline: auto; max-width: var(--pv-container); padding-inline: var(--pv-s3)`). 15 uses
across `src/`. A section that sets its own max-width drifts off the shared grid.

**Rule 2.2 — Section vertical padding is 84-88px top, 96-110px bottom, and it is set on an inner
wrapper, not on the section root.** The section root paints the ground and clips; a `-wrap` or
`-inner` child holds the padding, which is what lets a full-bleed background sit under a contained
column. Measured across all eight:

| section | wrapper | top | bottom |
|---|---|---|---|
| Rail | `.pv-rail-inner` `global.css:1974-1977` | 84 | 96 |
| Surface | `.pv-surf-wrap` `global.css:4210-4215` | 84 | 96 |
| Institutions | `.pv-ib-wrap` `global.css:4765-4768` | 84 | 96 |
| Scenarios | `.pv-gal-wrap` `global.css:1418-1425` | 88 | 110 |
| Developers | `.pv-dev-inner` `global.css:5494-…` | 86 | 148 |
| Anywhere | `.pv-any` `global.css:6019-6027` (root, no photo to clip) | 88 | 120 |
| How it works | `HowItWorks.astro:156` (`pt-20 sm:pt-24`) | 80 → 96 | — |

**84 / 96 is the default pair.** A larger bottom (110, 120, 148) is used only where the section
ends on a visual object that needs air beneath it. A new product page uses 84 / 96 unless it has
that reason.

**Rule 2.3 — Ground alternation is the page rhythm.** The landing is a light page containing dark
sections; it is not a dark theme and carries **zero** `prefers-color-scheme` or `[data-theme]`
rules in `global.css`. Read in order from `src/pages/index.astro:49-56`:

| # | section | ground | citation |
|---|---|---|---|
| 1 | Hero | paper | `.pv-hero` `global.css:790-792` (isolation only; body paper) |
| 2 | Rail | **`#0e1120`** | `global.css:1957-1965` |
| 3 | Scenarios | `--pv-paper` + `1px` top hairline | `global.css:1413-1416` |
| 4 | How it works | white, `1px` top hairline | `HowItWorks.astro:155` |
| 5 | Surface | **`#0c0f1c`** | `global.css:4177-4182` |
| 6 | Institutions | white, `1px` top hairline | `global.css:4761-4763` |
| 7 | Developers | **`#080b14`** + photograph | `global.css:5419-5424` |
| 8 | Anywhere | radial white over `#fbfcfe → #e9eefa` | `global.css:6019-6027` |

So the pattern is **light · DARK · light · light · DARK · light · DARK · light**. A dark section
never follows a dark section.

**Rule 2.4 — A new product page uses the same rhythm and at most three dark sections.** Its hero is
light so the header hairline reads, and its evidence strip is light so the fixture values sit on
paper.

---

## 3. Radii, hairlines, elevation

**Radius.** One token: `--radius-panel: 16px` (`global.css:176`). Buttons are `10px`
(`.pv-btn-primary`, `global.css:529-539`).

**The panel standard.** `.pv-panel`, `global.css:262-267`:

```css
border: 1px solid var(--pv-ink-100);
border-radius: var(--radius-panel);
background: var(--pv-white);
overflow: hidden;
```

**No shadow.** That is the page-level container and it is a hairline box.

**Rule 3.1 — Elevation is earned, not decorative.** The brief for this work assumed "hairlines, not
shadows". Measured, that is not what the landing does: `global.css` carries **50** `box-shadow`
declarations against **59** `1px solid` borders. The real policy, read off where each shadow sits:

| shadow is used for | example |
|---|---|
| something that lifts off the page | hero artifact card, `global.css:591` (`0 12px 32px -8px rgb(27 30 46 / 10%)`) |
| a surface that floats over other content | nav dropdown, `global.css:566` (`0 1px 2px rgb(27 30 46 / 4%)`); menu panel `global.css:1320` |
| a primary CTA's colour glow | `global.css:1634`, `:3540`, `:3695`, `:4860` (`rgb(47 81 237 / 55-62%)`) |
| a focus ring | `global.css:3124`, `:3833`, `:4392` (`0 0 0 Npx rgb(47 81 237 / 10-18%)`) |
| a panel on a dark or photographic ground | `global.css:2101`, `:2206`, `:2451` (`rgb(0 0 0 / 55-75%)`) |

**Rule 3.2 — On a flat light ground, a container is a hairline box with no shadow.** Use
`.pv-panel`.

**Rule 3.3 — On a dark ground, the border is the primary depth cue**, because a shadow on near
black has almost nothing to darken (`site/README.md:236-239`). Dark-ground panels get a border at
16-22% white plus the three-layer shadow ladder described at `site/README.md:245-249`.

**Rule 3.4 — One light source, top left** (`site/README.md:234-237`). Every rim highlight sits on a
top edge; every shadow falls down and right. No panel may contradict it.

---

## 4. Colour

**Tokens.** Single source is `brand/color/payvol.tokens.json`, synced by `scripts/sync-brand.mjs`
and re-exported at `global.css:146-170`. Two 10-step ramps and three semantic values:

```
blue.50 … blue.900   anchored on brand #2F51ED (= blue.600)
ink.50 … ink.950
settle #15B981   warn #E8A13D   reject #E23D3D
paper #FBFCFE    white #FFFFFF
```

**Rule 4.1 — Colour carries state, not decoration.** The three semantic tokens exist for settled,
warning and rejected. They may not be used to make something look nice. Every use in `global.css`
is a state: `.pv-settled-chip` (`:782-784`), the settled pulse (`:500`, `:521-524`), the matched
border (`:1372-1373`).

**Rule 4.2 — Blue is the brand and the interactive colour.** Eyebrows (`global.css:258`), primary
buttons (`:534`), focus outlines (`:298-301`: `outline: 2px solid var(--pv-blue-600)`), and
nothing else.

**Rule 4.3 — `--pv-settle` is not the colour of settled *text*.** At 10-11px on a light ground the
brand green measured **2.31:1** and fails AA. `--pv-settle-text: #0d7a55` exists for small text and
keeps the same green-to-blue ratio of 1.435, so the state language is unchanged and only the
lightness moves (`global.css:181-191`). Small settled text uses `--pv-settle-text`; a chip fill or a
2px rule may use `--pv-settle`.

**Rule 4.4 — Contrast is measured against the ground, not assumed.** Every ground on this site is a
gradient, a photograph or glass, so a colour must clear AA 4.5:1 at the darkest **and** the
lightest painted pixel under its own glyphs. The method is `site/README.md:268-305` (sample the
glyph run, not the element box). Thirteen values have already moved off the design sources as a
result; they are listed there. **Where an accessible value and a design source disagree, the
accessible value wins** (`site/README.md:303`).

**Rule 4.5 — Tinted whites on dark, never pure white body text.** `#E9EDFA` is the established
value (`site/README.md:266`).

**Rule 4.6 — The design package's palette defers to the brand kit.** The package (pass 8) grants
its mocks authority over layout, spacing, motion, figures and copy. **Colour is not on that list**,
and ADR-0018 already makes the kit the single source. So a package colour that is a near-match for
a kit colour is dropped and the kit token is used: `--muted` defers to `--pv-muted`, `--line` to
`--pv-ink-200`, `--panel` to `--pv-ink-50`, `--wash` to `--pv-blue-50`, `--blueD` to
`--pv-blue-700`, and `--blue` and `--soft` were exact matches for `--pv-blue-600` and `--pv-paper`.
Seven roles the kit has no colour for became new tokens, each recording why. `tokens.test.ts` fails
the build if a site token re-types a value the kit already names; it was written first and shown
failing on the naive port.

**Rule 4.7 — Status chips are small text and obey Rule 4.3.** The package's chip colours were
measured against its own chip grounds at 10.6px mono, where AA wants 4.5:1: ok `#2E9E63` on
`#F4FBF7` is **3.23:1**, warn `#B57C0A` on `#FEFAF0` is **3.44:1**, dashed `#8C93AE` on white is
**3.04:1**. All three fail. Neutral `#5D6484` passes at 5.80:1 and is kept exactly as drawn. The
remedy is Rule 4.3's, same hue and enough lightness: ok uses `--pv-settle-text` (5.08:1), warn
`--pv-ds-warn-text: #946408` (4.93:1), dashed `--pv-ds-dim-text: #6e7590` (4.56:1). This matters
more than it looks: the honesty rules put **module status** on these chips, which makes them the
most important small text on the site.

**Rule 4.8 — A figure stroke is not text, and is not darkened.** Rule 4.7 stops at glyphs. The
figure system's `.ok` and `.warn` strokes keep the package's `#2E9E63` and `#D9A441` because a 2px
rule has no AA text threshold to clear, and moving them would break the pairing with the chip
beside them reading the same state. Figure LABELS are text and do obey Rule 4.4.

---

## 5. Motion

**Tokens**, `global.css:193-201`. Nothing hand-rolls a duration or a curve
(`global.css:179-180` says so):

```
--pv-reveal-duration 800ms   --pv-reveal-ease cubic-bezier(0.44, 0, 0.13, 0.96)   --pv-reveal-shift 16px
--pv-hover-duration  250ms   --pv-hover-ease  ease-out
--pv-feature-duration 600ms  --pv-feature-ease cubic-bezier(0.77, 0, 0.175, 1)
```

**`.pv-reveal` — scroll reveal, runs once.** `global.css:270-288`. 81 uses in `src/`.

The important part is which way round it is written. The **base rule is the finished state**
(`opacity: 1; transform: none`, `:271-274`). The `pending` and `in` states exist only inside
`@media (prefers-reduced-motion: no-preference)` (`:276-288`) and are driven by a `data-reveal`
attribute set from script.

**Rule 5.1 — Animate from readable.** A visitor with no JavaScript, or with reduced motion, sees
the finished layout, because the finished layout is the CSS default. A new animated element that
starts at `opacity: 0` in its base rule breaks this and is wrong. `global.css:269-270` states the
intent; `src/lib/motion.ts` drives it.

**`[data-enter]` — entrance animation.** `global.css:452-…`, again inside
`prefers-reduced-motion: no-preference`, with a per-element `--pv-enter-delay`
(e.g. `Hero.astro:35`: `style="--pv-enter-delay:220ms"`). Same from-readable rule.

**Reduced motion is handled in three layers**, and all three are required:

1. A global damper: `global.css:303-310` sets `animation-duration`, `transition-duration` to
   `0.01ms` and `animation-iteration-count: 1` on everything.
2. `scroll-behavior: auto` (`global.css:408-412`).
3. Feature-level opt-**in**: every decorative animation lives inside
   `@media (prefers-reduced-motion: no-preference)`. There are 13 such blocks in `global.css`.

**Rule 5.2 — Reduced motion may be turned on mid-session.** `src/lib/how-it-works.ts:303-316`
listens for `change` on the media query and tears the pinned stage down, because the preference was
otherwise read once at startup. Any new scroll-driven section must do the same.

**Rule 5.3 — Motion may not carry meaning.** The pinned How-it-works sequence degrades to a stacked
list with all five figures in their final state (`HowItWorks.astro:5-10`). A reader who never sees
the animation loses nothing but delight.

**Rule 5.4 — Hover and focus use `--pv-hover-*`.** `a, button` already transition colour,
background-color and border-color globally (`global.css:290-296`).

**Focus is never removed.** `global.css:298-301`: `:focus-visible { outline: 2px solid
var(--pv-blue-600); outline-offset: 2px; }`.


**Rule 5.9 — The finished state is the default; motion removes from it.** An element's CSS default
is what it looks like when the animation has ended, and a script opts it into animating by marking
it. `.pv-reveal` already worked this way; the figure system and the answer panel now do too. The
design package's mocks do the opposite, setting `stroke-dashoffset` and `opacity:0` and animating
them away, which renders **empty boxes and an empty verdict panel** for any visitor whose
JavaScript does not run. Porting that faithfully reproduces the bug faithfully, and no browser with
JavaScript enabled will ever show it to you. `figures.test.ts` asserts that no rule styles `.draw`
or `.fadein` without an explicit `data-fig` state.

---

## 6. Icons

Two sets, and the boundary is the same as the CSS boundary.

| set | count | source | component |
|---|---|---|---|
| brand kit | 18 | `brand/icons/*.svg` | `src/lib/Icon.astro` → `src/lib/icons.ts` |
| app set | 30 | drawn inline | `src/components/app/AppIcon.astro` |

Brand kit names (`git ls-files brand/icons`): `agent assets bridge dvp expiry globe invoice ledger
link nfc privacy qr reconcile request route settle sign wallet`.

**Rule 6.1 — Product pages use `Icon.astro`, not `AppIcon.astro`.** `AppIcon` is app-scoped and
sized against app tokens.

**Rule 6.2 — An unknown icon name throws at build time.** `src/lib/icons.ts:32-36` throws and
lists the available names, "so a typo can never ship as a silently missing icon". `AppIcon.astro:15-16`
holds the same contract for the app. Neither may be softened to a fallback glyph.

**Rule 6.3 — No icon library, ever.** `AppIcon.astro:11-13`: *"No icon library is used and none may
be introduced, not even for search or a plain chevron."* A product page that needs a glyph the kit
does not have adds it to `brand/icons/` as part of the kit, or does without.

**Rule 6.4 — Icons are inlined at build**, never `<img>`, so they inherit `currentColor` and cost no
request (`src/lib/Icon.astro:2-5`).

---

## 7. Claims discipline

This is the part that makes the marketing voice safe, and it is mechanical rather than a matter of
remembering.

**Rule 7.1 — A number on a page is derived at build time, or it is not on the page.** It is read
from a committed fixture in `packages/payvol-conformance/fixtures/`, or produced by running
`@payvol/core` / `@payvol/qr` / `@payvol/conformance` in Astro frontmatter. Worked examples:

- `Rail.astro:66` computes the elapsed seconds as `(recordTime − requestedAt)/1000` rather than
  typing `5.7`.
- `Surface.astro:73-76` and `HowItWorks.astro:72-73` call `toCanonical` then `sha256` and print a
  truncation of the result, rather than typing the digest.
- `src/lib/app/vectors.ts:50` derives the vector count as `VECTORS.length`.
- `src/lib/app/fixtures.ts:160-166` reads the instrument's display name out of the registry
  capture's own `name` field (ADR-0008), rather than typing "Canton Coin".

**Rule 7.2 — Every fixture read goes through `need()`.** `src/lib/app/need.ts:14-19` throws with
the name of the missing key, so a fixture that stops carrying a value **fails the build** instead
of rendering an empty cell. The landing currently defines the same four lines **seven** times
(`Anywhere.astro:37`, `Developers.astro:51`, `Scenarios.astro:37`, `Rail.astro:29`,
`HowItWorks.astro:42`, `Institutions.astro:54`, `Surface.astro:48`), which `need.ts:9-12` records
as deliberate at the time. Step 2 of the product-site work promotes it to one shared helper.

**Rule 7.3 — Invented data lives in one module and never shares a component with captured data.**
`src/lib/app/illustrative.ts:9-28` is the only module allowed to invent a value.
`src/lib/app/illustrative.test.ts:30-45` reads the imports of every page and asserts no page
imports both `illustrative.ts` and `fixtures.ts`, because "a panel showing a captured update id
beside an invented amount looks exactly like a panel where both are real"
(`illustrative.test.ts:6-8`).

**Rule 7.4 — A guarantee is asserted by a test, or it is not written.** If a page claims something
is checked, the check exists and runs in CI. This rule exists because the audit found two claims
that were not: `site/README.md:604-606` claimed a forbidden-strings harness that does not exist,
and `src/lib/app/flags.ts:18` claimed a CI step that is not in `ci.yml`.

**Rule 7.5 — What you cannot prove yet is written as an intention, in plain words.** Not as a fact,
not as a hedge, and not omitted. `/app` is the model: *"Payvol cannot sign anything today, so this
button does not pretend to."*

**Rule 7.7 — A citation names a file, and the file is resolved, not typed.**
Added by `/products/verify`. `EvidenceRow` requires a `from` on every item and resolves it against
the real contents of both `packages/payvol-conformance/fixtures/` and `.../vectors/`, then prints
the **resolved** path. An earlier draft cited `reconciliation-devnet.json` for counts that came
from `validate.json` and passed, because the check only asked whether the named file existed. A
citation that can name the wrong real file is not a citation
(`src/components/product/EvidenceRow.astro`).

**Rule 7.8 — A banned claim is banned in the shapes someone would reach for.**
Added by `/`. The landing was written with "Four ecosystems standardised this years ago", which is
the claim `site/README.md:602-616` bans as "four systems", with one noun changed, and it walked
past a list that only knew the word "systems". `copy.test.ts` now also bans "four ecosystems",
"four networks" and "four chains". When a claim is retired, retire its near-variants in the same
commit.

**Rule 7.9 — A component states counts, never locations.**
Added by `VerdictPanel`. Its footer said "4 more below", which is a promise about the rest of the
page that a component has no way to keep: it does not know what its host renders. It states
"8 of 12 validate vectors" instead. A shared component may describe only what it itself contains.

**Rule 7.6 — A verification that cannot fail is worse than none**, because it reports success.
Three existing guards do this correctly and are the pattern to copy:
`src/lib/app/vectors.ts:55-64` (throw if the suite loads zero vectors),
`scripts/assert-app-routes.mjs` (fail if `dist` is empty),
`illustrative.test.ts:34-36` (assert pages were found before asserting anything about them).


**Rule 7.10 — A test asserts an OUTCOME, not the implementation's own logic.** A test that
recomputes the formula it is checking passes whenever the formula is consistently wrong, which is
the one case that matters.

**The bug that taught this** (pass 8d): the console dashboard's `needingReview` counted every
record whose readiness was not `'ready'`. The library never returns `'ready'`; its vocabulary is
`eligible-for-closure`, `requires-review`, `not-satisfied`. So a fully settled, on time, policy
satisfied record counted as needing review and the dashboard read 3 of 3. The test did not catch it
because the test filtered with **the same comparison against the same function**, so both agreed
and both were wrong.

Two consequences, and the second is the mechanical one:

- Assert what a reader would see. `needingReview` for a clean record is **0**, and its queue is
  empty. Not `stats.needingReview === recon.filter(sameExpression).length`.
- **Where a test needs a constant from a library, it takes it from that library's own type**, never
  as a typed string. `READY: ClosureReadiness = 'eligible-for-closure'` fails to compile if the
  union changes; `'ready'` fails silently forever.

**Rule 7.11 — A malformed input must not look like a legitimate state.** "We could not read this"
and "there is nothing to read" are different facts, and a screen that renders one word for both is
confidently wrong rather than usefully empty.

**The bug that taught this** (pass 8d): the console passed `reconcile()` an observation with the
wrong field names, using `settlementEffectiveAt` where the library expects `effectiveAt` and the
whole destination object where it expects a party. `reconcile()` did not throw. It answered
`unknown` on every axis it could not read, which is the same word it uses for an axis that is
genuinely unanswerable because no settlement has arrived. The screen would have shipped full of
confident unknowns and nothing would have failed.

So the console validates an observation's shape before handing it over, and reports the mismatch
as **malformed**, distinctly from an axis that is `unknown` because no data exists.

**The check is for an UNRECOGNISED key, not a missing one**, and getting that right took a second
attempt. The obvious implementation validates required fields, and it is wrong here: in
`SettlementObservation` every field except `observationId` is optional **on purpose**, and the
library says why, that "absent means lateness is unknown, not that the payment was on time."
Reporting an absent field as malformed is the same category error pointed the other way. The bug
was never absence. It was `settlementEffectiveAt` where the library expects `effectiveAt`, a key the
library silently ignores. That is what is checked.
---

## 8. Voice

Forbidden words, from the frontend brief: *seamless, unlock, empower, revolutionise, next
generation, trustless, blazing fast, simply, just works, the future of*. No sentence opens with
"In today's". No em dashes or en dashes in prose or copy.

Forbidden claims, from `site/README.md:602-616` — six strings that must never come back:
`"four systems"`, `"SEPA RtP"`, `"SEPA Request to Pay"`, `"another system, another timing"`,
`"no new message format"`, `"the message is the money"`. Each has a recorded reason and a
replacement. `"SEPA RtP"` may return only if an EPC primary source is supplied.

**Rule 8.1 — "any wallet" versus "any conforming wallet" is a deliberate split**
(`site/README.md:618-631`). Marketing voice keeps "any wallet"; technical voice always says "any
conforming wallet". The test is the sentence's job, not its location: if it is selling, the short
form; if it is describing behaviour, the qualifier.

**Rule 8.2 — Every page has one sentence a reader could repeat to a colleague from memory.**
Write it first; it goes in the hero.

**Rule 8.3 — Every product page states its non-goals**, in a Boundaries section, in the same place
on every page. Payvol does not own execution, custody, checkout, or the ERP's decision.

---

## 9. Structural rules for product pages

**Rule 9.1 — No component reads request fields directly.** Everything that renders a request goes
through `src/lib/product/request-shape.ts`. Importing an encoder type into a component is the
error this prevents; the protocol lane is changing the request shape underneath these pages.

**Rule 9.2 — The page spine is fixed.** ProductHero, How it works, FeatureGrid, Boundaries,
EvidenceRow, Get started. Content and the hero artifact vary; the spine does not.

Boundaries is a `FeatureGrid` with a different eyebrow, not a component of its own. "Get started"
is `GetStarted.astro`, a **sixth** shared component beyond the five the audit named: the audit
scoped a page template, not the page spine the build brief later fixed, and a code sample is not a
card.

**Rule 9.3 — Every module gets a visual object drawn for it.** Not the request artifact recoloured,
not a stock illustration, not a gradient. Built the way `HeroArtifact.astro` is built:
server-rendered complete, no-JS safe, motion added on top rather than required for meaning
(`HeroArtifact.astro:5-8`, `:81-92`).

**Rule 9.5 — Resolve build-time file paths with `import.meta.glob`, never with `import.meta.url`.**
Added by `/`. `EvidenceRow` walked up from `import.meta.url` to reach the fixtures directory. That
works in dev and breaks in a production build: Astro hoists a shared component into `dist/chunks/`,
the walk then climbs out of the repository, and the failure is
`ENOENT: ... scandir '/Users/.../Desktop/packages/payvol-conformance/fixtures'`. `import.meta.glob`
is resolved by the bundler against the source file, so it cannot drift with the output layout.

**Rule 9.6 — A module curtain is written in the future tense.**
Added by the four planned modules. `Holding.astro` with a `name` requires an `intent`, and
`copy.test.ts` fails on an intent that lacks "will" or that makes a present-tense claim about the
module ("Route expresses", "Observe reads"). A page about something that does not exist is the page
most likely to overstate.

**Rule 9.4 — A module that is not ready ships a page anyway**, using `Holding.astro` under the
`Bare` layout, with copy that says what it will do and does not imply it exists.
