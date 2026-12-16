# Third-party assets

Cayvox Labs did not make the files listed here. The code in this repository is Apache-2.0, and
the specification and conformance vectors are CC0-1.0 (see [`LICENSE`](./LICENSE)). Neither
licence covers these files; each keeps its owner's terms. npm dependencies are not listed here.
Each one carries its own licence (see `pnpm-lock.yaml`).

## Logos

These are the owners' own files, not redrawings. They are used unmodified unless a row says
otherwise.

### Canton Network

- **Files:** `brand/assets/canton-network.svg` and `site/src/assets/canton-network.svg`.
  `canton-network-reverse.svg` in the same two folders is the same file with its 108 `#030206`
  wordmark fills set to `#FFFFFF` for dark grounds. Its 102 lime `#F3FF97` fills are untouched.
  `site/src/lib/product/standards.test.ts` asserts this derivation.
- **Owner:** Digital Asset (Switzerland) GmbH
- **Source:** <https://www.canton.network/brand-kit-trademark-use>. The maintainer supplied the
  file on 2026-09-05.
- Trademark of Digital Asset (Switzerland) GmbH, used for identification only; not covered by the
  Apache-2.0 license.

### Canton Coin

- **Files:** `brand/assets/canton-coin.png` and `site/src/assets/canton-coin.png`
- **Owner:** Digital Asset (Switzerland) GmbH. Canton's trademark guidelines name this company as
  the owner of the Canton Marks. The brand kit does not list a Canton Coin logo file separately.
- **Source:** <https://www.canton.network/brand-kit-trademark-use>. The file was extracted from
  the Payvol design source for the site's rail (`payvol-rail-v4.svg`).
- Trademark of Digital Asset (Switzerland) GmbH, used for identification only; not covered by the
  Apache-2.0 license.

### USDC

- **Files:** `brand/assets/usdc.png` and `site/src/assets/usdc.png`
- **Owner:** Circle Internet Group, Inc.
- **Source:** <https://www.circle.com/pressroom> ("Download USDC logos"). The file was extracted
  from the same design source.
- Trademark of Circle Internet Group, Inc., used for identification only; not covered by the
  Apache-2.0 license.

### CBTC

- **Files:** none. BitSafe gave permission on 2026-10-19 to use the mark. That permission does
  not cover redistributing the file, so this repository keeps no standalone copy. The site
  loads it at runtime from the URL BitSafe's brand kit links to as "CBTC Logo":
  `https://framerusercontent.com/assets/gkcxKCAqzAwpto5z0m6e5cHDDLY.svg`. Its SHA-256 is
  `c65928955bc7ee3058fec411b96656d544cdb40352230195f76c7adbc18c0efe`, recorded 2026-10-19 and
  rechecked 2026-12-17. The URL is set in `site/src/lib/app/cbtc-mark.ts`.
- **Owner:** DLC-Link, Inc. dba BitSafe
- **Source:** <https://bitsafe.finance/brand-kit>
- Trademark of DLC-Link, Inc. dba BitSafe, used for identification only; not covered by the
  Apache-2.0 license.

### Where the logos also appear

- `site/public/docs/cbtc/1-vision-*.svg` embed the Canton Network logo (or its reverse variant)
  and the CBTC logo.
- `site/public/docs/cbtc/5-backing-*.svg` embed the CBTC logo.
- `site/public/docs/cbtc/pay-light.png` and `request-light.png` are screenshots of the Payvol app
  that show the CBTC logo as the app renders it.

## Photography and video

| File | What | Source |
|---|---|---|
| `site/public/media/hero/lower-manhattan.*` (`.webm`, `.mp4`, poster `.jpg`) | Aerial footage of Lower Manhattan, cut to a 10.5 s loop and re-encoded from a 4K source | Stock media used under a free stock license (Unsplash or similar); exact source to be added. |
| `site/src/assets/payvol-dev-bg.jpg`, `payvol-dev-bg.webp`, `payvol-dev-bg-960.webp` | Photograph of a city skyline | Stock media used under a free stock license (Unsplash or similar); exact source to be added. |

## Fonts

All three families are under the SIL Open Font License 1.1. The faces are subset and converted
to woff2. None of the three declares a Reserved Font Name. The licence texts sit next to the
faces in both `brand/type/fonts/` and `site/public/fonts/`.

| Family | Upstream | Licence text |
|---|---|---|
| Inter | <https://github.com/rsms/inter> | `OFL-Inter.txt` |
| JetBrains Mono | <https://github.com/JetBrains/JetBrainsMono> | `OFL-JetBrainsMono.txt` |
| Bricolage Grotesque | <https://github.com/ateliertriay/bricolage> | `OFL-Bricolage.txt` |

## Flags

`site/src/assets/flags/*.svg` (ae, br, gb, jp, sg, tr, us) come from
[HatScripts/circle-flags](https://github.com/HatScripts/circle-flags). They are unmodified and
under the MIT License. The licence text is in `site/src/assets/flags/LICENSE`.
