# Payvol brand guidelines v1.0

Payvol is an open payment request standard for the Canton Network. The brand's job is to make
an infrastructure standard feel inevitable: precise, calm, verifiable, and quietly premium.
No em or en dashes anywhere in brand copy. Use a colon, a comma, a middle dot, or a new sentence.

## 1. The mark: Route Block

Two routes meet at a ledger block. The left leg is the request going out; the right leg is the
value coming back; they settle on the block, the unit of the ledger. The punched center keeps
the block honest: settlement is a place, not a decoration. The V is also the V of payvol.

Construction: drawn on a 100 grid, exactly as approved in round 3. The V: (26,30) to (50,62)
to (74,30), stroke 12, round caps and joins. The block: 14 x 14, radius 4.5, at (43,57), its
frame transparent (mask) on universal files and ground-colored on tile files; inner solid
square 7 x 7, radius 2.5, at (46.5,60.5).
Never redraw by eye: use the SVGs in logo/svg.

Clearspace: half the mark height on all sides. Minimum sizes: mark 16 px, tile 24 px,
horizontal lockup 110 px wide. Below minimum, use the tile alone.

## 2. Logo system

- payvol-mark-{blue|ink|white}.svg: the naked glyph for surfaces that already carry the brand.
- payvol-tile.svg: the app icon and avatar form. Blue tile, white glyph, radius 26 percent.
- payvol-lockup-horizontal(.dark).svg: default lockup. Stacked for square placements.
- The wordmark is outlined Bricolage Grotesque Bold with tightened tracking: always use the
  provided files, never retype it.

Do not: recolor outside the variant set, add gradients or shadows to the mark, rotate it,
place it on photography without a surface panel, pair it with the Cayvox mark in one lockup
(attribution reads "built by Cayvox Labs" in text), or outline the tile.

## 3. Color

Brand pair: Payvol Blue 600 (#2F51ED) and White. Ink is the typography and surface neutral,
never a brand color. Paper (#FBFCFE) is the default light surface; Night (#111322) the dark.
Semantic colors (Settle #15B981, Warn #E8A13D, Reject #E23D3D) mark state only, never
decoration. Full ramps and tokens: color/payvol.tokens.css, .json, tailwind.colors.js.
Rule of restraint: blue is the only voice that shouts; one blue moment per viewport.

## 4. Typography

Display and headlines: Bricolage Grotesque (Bold for the wordmark and H1, SemiBold for H2).
Body and UI: Inter (400 to 700). Code, amounts, references, ledger values: JetBrains Mono.
All OFL licensed; files and licenses ship in type/fonts. Tracking: display slightly tight
(minus 1 to 2 percent), mono never tracked. Sentence case everywhere; uppercase only for
small labels with wide tracking.

## 5. Voice

Precise, calm, verifiable. Short sentences. Every bold claim sits next to its proof or is
framed as vision ("building", "designed to"), never as adoption we do not have.

## 6. Motion

Purposeful and few: 200 to 350 ms, ease-out, animate once on scroll, respect
prefers-reduced-motion. The mark may animate only as: legs draw in, block lands, hole punches.

## 7. File index

logo/svg and logo/png (all variants and sizes), favicon (svg, png set, webmanifest),
color (tokens in css, json, tailwind), type/fonts (Bricolage, Inter, JetBrains Mono + OFL),
social (og-template, x-banner, avatar), boards (the decision history).
