# Grant proposal figures: source

The thirteen SVG figures of the Payvol Development Fund proposal are built from this folder.
Edit the source here, rebuild, and commit the SVGs with it; do not edit the SVGs by hand.

```sh
node docs/grant/figures/src/build.mjs                       # writes docs/grant/figures/*.svg
node docs/grant/figures/src/build.mjs --preview /tmp/figs   # also PNG previews and a contact sheet
node docs/grant/figures/src/build.mjs --only 05-reconciliation
```

Needs Google Chrome (or set `CHROME_BIN`) and `pdftocairo` from poppler. No npm dependencies.

## How a figure is made

1. `figures.mjs` lays each figure out as HTML on a 1200 px canvas, using the shared design
   system in `kit.mjs`.
2. `build.mjs` opens the page in headless Chrome and checks the layout. A figure fails the build if
   any of these is true:
   - text is clipped or overflows its card;
   - an arrow label sits on a card or on other text;
   - something falls outside the canvas;
   - any text is smaller than 15 px.
3. Chrome prints the page to a one-page PDF. `pdftocairo -svg` converts it to SVG and outlines
   every glyph, so the figure looks the same on every system.
4. The SVG gets `<title>`, `<desc>` and `role="img"`, and is published at 900 units wide.

## Design system

- **Canvas:** 1200 px, 48 px margins. Published at 900 units, so 15 px text reads at about 11 px
  and body text at 12 px.
- **Type:**
  - title: Bricolage Grotesque Bold 38;
  - message line: Inter 19;
  - card title: Inter SemiBold 18;
  - card body: Inter 16;
  - labels: 15;
  - identifiers: JetBrains Mono.

  The faces come from `brand/type/fonts`.
- **Colour:** Payvol Blue 600 marks what Payvol itself does. Everything else is ink:
  - neutral outline: an external system;
  - ink fill: the Canton ledger;
  - tint: an input or something delivered;
  - dashed: a state or an illustrative item.

  Every figure that uses colour carries a legend.
- **Lines:** a solid arrow is a call or a hand-over; a dashed arrow is evidence or a returned
  result.
- **Corners:** cards 8 px, panels 12 px. The background is flat Paper (`#FBFCFE`), never
  transparent.

## Content rule

Every label and number must come from the proposal text. File names match the proposal's image
links and must not change.
