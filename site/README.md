# payvol.xyz

The Payvol website: the landing and product pages, the documentation at `/docs`, and the
browser application at `/app`. Static Astro output, Tailwind 4, no third-party scripts.

It lives in the monorepo so `/app` imports the built `@payvol/core` and `@payvol/qr` bundles
directly: the packages running in the visitor's browser are the same ones published to npm.

## Commands

Run from the repository root, after `pnpm install`:

```bash
pnpm --filter payvol-site dev       # hot-reloading dev server, http://localhost:4321
pnpm --filter payvol-site build:dev # static build to site/dist
pnpm --filter payvol-site preview   # serve the built output
pnpm --filter payvol-site check     # astro check and the duplicate-class check
```

`build` is `build:dev` followed by `scripts/assert-release-ready.mjs`, which refuses to build
while a claim the site makes is not backed by a release fact in `src/lib/product/release.ts`.

The workspace packages expose their types from `dist`, so build them first
(`pnpm --filter='!payvol-site' -r run build`, or `pnpm build:dev` from the root).

`sync:brand` runs before `dev` and `build`. It copies the favicon set, logos and social
assets out of `/brand`, and fails the build if the committed woff2 fonts do not cover the
brand kit's ttf set.

## The brand kit is read-only

`/brand` is ingested verbatim from the brand kit and is not edited from here. Colour tokens
are imported from `brand/color/payvol.tokens.css` and mapped into the Tailwind theme with
`var()` references; no hex value is retyped in this directory. Icons come only from
`brand/icons`.

Fonts are converted from the kit's `.ttf` to `.woff2` by `tools/ttf-to-woff2.py`. That is a
format conversion, not a redraw; the `.ttf` files remain the source.

## Structure

```
site/
  public/          favicon, logos, social images, fonts (synced or derived from /brand)
  scripts/         build, release, SEO and verification scripts
  src/
    components/    Astro and React components
    content/       documentation sources
    layouts/       page layouts
    lib/           the app, the docs generator, product facts and their tests
    pages/         routes: /, /products, /solutions, /docs, /app, /brand, /licenses
    styles/        global.css (token import, font faces, theme, motion tokens)
```

## Tests

The site's tests run with the rest of the repository (`pnpm test` from the root). Several of
them read the built output in `site/dist` and are skipped when it does not exist, so build
before testing to run all of them.
