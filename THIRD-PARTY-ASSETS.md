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

### Logos in the grant figures

Figure 1 of the grant proposal compares payment-request standards and shows each one's icon. Its
source, `docs/grant/figures/src/`, keeps the icons in `docs/grant/figures/src/logos/`, and the
figure `docs/grant/figures/2026-09-Cayvox-payvol-00-capability-comparison.svg` embeds them. Each
file is used as downloaded on 2026-12-17: not redrawn or recoloured, and only the Stellar file is
cropped, as described below. Every icon is drawn in the same 28 px square box, scaled to fit with
its proportions kept, and only to identify the standard in its row. The figure carries the line
"Logos are trademarks of their respective owners. Lightning icon by Ole Henrik Skogstrøm, CC BY-SA
4.0."

- **Bitcoin:** `bitcoin-logo_ios.png`, the orange circle icon
  - **Owner:** none. The design has no trademark owner: its designer released it into the public
    domain ("This work is in the Public Domain.", BitcoinTalk topic 1631, 1 November 2010).
  - **Source:** <https://bitcoin.org/img/icons/logo_ios.png>, the icon bitcoin.org serves for its
    own pages (114 × 114 PNG). The site's footer reads "Released under the MIT license".
  - **SHA-256:** `70a39ca6f8a889fa58da5c6c2489a18552d91e3e16b90be73442c947bd48c043`
- **Lightning:** `Lightning_Network.svg`, a community logo
  - **What it is:** there is no official Lightning Network logo. The specification site and the
    `lightning` GitHub organisation publish none, and neither CoinGecko nor CoinMarketCap lists the
    network. This is the community logo on Wikimedia Commons. The same designer's "Bitcoin over
    Lightning Network.svg", which pairs this mark with the Bitcoin symbol, illustrates the
    Lightning Network article on the English Wikipedia.
  - **Author:** Ole Henrik Skogstrøm
  - **Source:** <https://commons.wikimedia.org/wiki/File:Lightning_Network.svg>
  - **File:** <https://upload.wikimedia.org/wikipedia/commons/5/5a/Lightning_Network.svg>
  - **License:** Creative Commons Attribution-ShareAlike 4.0
    (<https://creativecommons.org/licenses/by-sa/4.0/>), used unmodified.
  - **Attribution:** "Lightning Network.svg" by Ole Henrik Skogstrøm, CC BY-SA 4.0, unmodified.
    Figure 1 carries it as "Lightning icon by Ole Henrik Skogstrøm, CC BY-SA 4.0."
  - **SHA-256:** `ae8bca9ac46118559496912a9e51f4dfa7e13b294a0219b07c8b5aaa0c27ce9e`
- **Ethereum:** `eth-diamond-black.svg` ("ETH diamond (gray)")
  - **Owner:** Ethereum Foundation
  - **Source:** <https://ethereum.org/en/assets/>
  - **File:** <https://ethereum.org/images/assets/svgs/eth-diamond-black.svg>
  - **SHA-256:** `4611f65a00cff2e61dd7815aa59cb1bed0e0a266acca7eafc8212e78c7c7d10e`
  - **Terms:** the site's terms of use license its material under CC BY 4.0 "unless otherwise
    marked". They also name the Foundation's logos as trademarks that may not be used without its
    prior written permission. The diamond is used for identification only and implies no
    endorsement.
- **Stellar:** `stellar-coingecko-100-original-cropped.jpg`, the Stellar mark
  - **Owner:** Stellar Development Foundation
  - **Source:** Stellar's brand resources (<https://stellar.org/brand-resources>) offer the mark only
    inside the full logo, with the wordmark, and no separate icon file. The mark alone is therefore
    taken from CoinGecko's Stellar page, <https://www.coingecko.com/en/coins/stellar>.
  - **File:** <https://coin-images.coingecko.com/coins/images/100/original/fmpFRHHQ_400x400.jpg>
    (400 × 400 JPEG, SHA-256
    `3a601884347271219261a16896f4feb29c57a1b07b3fd256797ca919f7067a1a`)
  - **Change:** only the empty white margin around the mark was cropped away, so that the mark
    fills its box like the other icons. The crop was made losslessly with `jpegtran -crop`, which
    keeps the image data and does not re-encode it. The mark itself, its colour and its
    proportions are untouched. The result is 304 × 264 px.
  - **SHA-256 (cropped file):** `0cd39995a282f1664590f1c2c73473aded21b7e233c8a5fc4982d90bc158999d`
  - **Policy:** <https://stellar.org/brand-policy>, which requires the logo to be used unaltered and
    not as the most prominent feature.
  - **Notice the brand policy asks for:** "“Stellar” is a trademark of the Stellar Development
    Foundation. All rights reserved." This is an independent project, not affiliated with,
    sponsored or endorsed by the Stellar Development Foundation.
- **Solana:** `solanaLogoMark.svg`
  - **Owner:** Solana Foundation ("The Solana name, logos, and other Solana marks belong to the
    Solana Foundation.")
  - **Source:** <https://solana.com/branding>
  - **File:** `https://solana.com/src/img/branding/solanaLogoMark.svg`, taken from the site's
    source repository `solana-foundation/solana-com` at commit
    `65d507a620a6d6863e246739a725fcb624b1f8fc`.
  - **SHA-256:** `3d3401109aa061dec40a8659f1847817a8e647f98de1e65e76e86a95bbe1f08a`
  - **Terms:** the brand page forbids altering or recolouring the mark (its gradient is part of the
    official artwork) and implying sponsorship, endorsement or affiliation.
- **Canton Network:** `Canton-Logomark-Black.svg`, the "C" logomark (both Canton rows)
  - **Owner:** Digital Asset (Switzerland) GmbH
  - **Source:** <https://www.canton.network/brand-kit-trademark-use>, the "All Canton Logos"
    archive, which supplies the logomark as its own file. Its fine yellow lines are part of the
    official artwork.
  - **SHA-256:** `25f847aef96ac90a41702b14c42b33aa3811f80729e04447880308a1874f8fb5`
  - **Notice the trademark guidelines ask for:** "Canton is a registered trademark of Digital Asset
    (Switzerland) GmbH. Digital Asset is not affiliated with, and has not sponsored or endorsed,
    Payvol."

### Where the logos also appear

- `docs/grant/figures/2026-09-Cayvox-payvol-00-capability-comparison.svg` embeds the logos listed
  under "Logos in the grant figures".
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
