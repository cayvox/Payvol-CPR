# Payvol brand fonts v1.2

Nine faces, subset and converted to woff2. Replaces the raw ttf files shipped in kit v1.0.

Measured by summing file sizes, not du, which reports block allocation:
346.8 KB across all nine faces. Only the faces a page uses are fetched.

## What this revision fixes

Kit v1.0 shipped five raw ttf files at 1.9 MB and was missing three faces the site
actually uses. Every one of those was being synthesised by the browser, which global.css
already treats as a defect:

- Inter Medium, SemiBold and Bold were absent, so every font-medium and font-semibold on
  the site was a synthesised weight. This is a rendering correctness fix, not only a size
  one.
- Bricolage SemiBold was absent, needed for H2.
- JetBrains Mono Bold was absent. The app's mono labels are set at 700 in 54 places and
  were falling back to Medium 500 to avoid a synthesised bold. With this face they can
  return to their authored weight in one token.

## Coverage

Latin, Latin Extended-A and B, the schwa, general punctuation including the ellipsis and
middle dot the copy uses, superscript four, currency symbols, the trademark sign, arrows,
minus and division slash, ballot and check marks, geometric shapes, and the replacement
character. Turkish characters are covered by Latin Extended-A, so Turkish-language
material renders correctly.

Layout features kept: kern, liga, calt, tnum, ss01. Tabular numerals matter here because
amounts and identifiers sit in aligned columns across both the site and the app.

One gap, unchanged from v1.2's first cut: JetBrains Mono has no lira glyph upstream, in
any weight, so a lira sign in a mono context falls back to Inter. Nothing currently sets
one; if it is ever needed it should be set in Inter deliberately rather than by fallback.

## Using them

Self-host all of them. Preload only what is above the fold: on the landing that is
Bricolage Bold and Inter Regular. Everything else loads normally with font-display swap.
The raw ttf files stay in the kit as source; the woff2 files are the delivered faces.
