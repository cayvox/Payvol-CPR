# Asset marks

Third-party instrument logos, used nominatively to identify the instruments a Payvol request
can carry. They are not Payvol marks and are not part of the Payvol brand system.

| File | Mark | Provenance |
|---|---|---|
| `canton-network.svg` | Canton Network | supplied by the maintainer on 2026-09-05, unmodified |
| `canton-network-reverse.svg` | Canton Network | `canton-network.svg` with its 108 `#030206` wordmark fills set to `#FFFFFF` for dark grounds; the lime `#F3FF97` fills are untouched, and `site/src/lib/product/standards.test.ts` asserts the derivation |
| `canton-coin.png` | Canton Coin | extracted from `payvol-rail-v4.svg`, the maintainer's design source for the rail |
| `usdc.png` | USDC | same |
| `cbtc.svg` (not in this repository) | CBTC | BitSafe's brand kit, https://bitsafe.finance/brand-kit, the file the kit labels "CBTC Logo" (`https://framerusercontent.com/assets/gkcxKCAqzAwpto5z0m6e5cHDDLY.svg`), SHA-256 `c65928955bc7ee3058fec411b96656d544cdb40352230195f76c7adbc18c0efe`, recorded 2026-10-19 and rechecked 2026-12-17. Used with BitSafe's permission, received on 2026-10-19. That permission does not cover redistributing the file, so the site loads it from that URL (`site/src/lib/app/cbtc-mark.ts`) and no copy is kept here. |

Extracted rather than redrawn on purpose: an approximation of somebody else's mark is a
fabricated logo, and this project does not fabricate. If an owner publishes a canonical
asset file, replace the extracted one with it and record the swap here.

The full list of third-party material in this repository, including the photography, fonts
and flags, is in [`THIRD-PARTY-ASSETS.md`](../../THIRD-PARTY-ASSETS.md).
