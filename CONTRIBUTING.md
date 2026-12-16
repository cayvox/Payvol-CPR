# Contributing to Payvol

Thanks for working on Payvol, an open payment request standard for the Canton Network, and its
reference implementation. This project holds a high engineering bar; please read this file
before opening a pull request.

---

## Principles

Source comments in this repository refer to the three rules below by name.

### Zero assumptions

No fabricated facts. An external fact (a Canton API shape, a Token Standard interface, a metadata
key, an ISO 20022 field, a package's API, a name or a price) is verified against a primary source
or the live system before it is written as normative, in code, in the spec or in documentation.
If it cannot be verified yet, write the smallest honest placeholder and mark it `OPEN`. Design
choices of our own are allowed, and are labelled as decisions, not as external facts. Cite the
sources you relied on in your pull request.

### Engineering standard

- **Conformance-driven.** Behaviour is pinned by versioned vectors (`docs/TEST-VECTORS.md`). A
  change to encoding or validation adds or updates vectors.
- **Strict typing.** TypeScript in `strict` mode; no `any` without a written reason; untrusted
  input (URIs, JSON, server responses) is validated at the boundary.
- **Determinism.** Encoding and canonicalization are deterministic and round-trip stable.
  Canonical JSON uses JCS (RFC 8785); canonicalization is not hand-rolled.
- **Security.** A Payvol artifact or server can never move funds without the payer's explicit
  signature over a transaction they can review (clear-signing).
- **Small modules.** `@payvol/core` stays dependency-light and side-effect free; network and
  ledger calls live outside it.

### Never fabricate

Never invent an API signature, field name, error code, price or product name. A module that is
not written has no signature, and documentation does not show one for it. Never design a flow that
signs a transaction the user has not reviewed. Never put a private key in a Payvol artifact.

## Prerequisites

- Node.js `>=20.19` (CI uses Node 20).
- pnpm `9.15.9`, as pinned by `packageManager` in the root `package.json` (`corepack enable`
  picks it up).

## Setup and checks

These are the checks CI runs, in the same order:

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm format                  # prettier --check
pnpm docs:packaged:check     # packaged docs match their source
pnpm fixtures:manifest:check # committed evidence matches its sha256 manifest
pnpm build:dev               # packages, examples and the site
pnpm check:site
pnpm test                    # the test suite (Vitest)
pnpm coverage                # the coverage floor
pnpm conformance             # the conformance vectors, through the CLI
```

Some site tests read the built site in `site/dist` and are skipped without it, so run
`pnpm build:dev` before `pnpm test`. Two browser tests drive Chrome through the `chromedriver`
version pinned in `site/package.json`; set `PAYVOL_CHROME_BIN` to a Chrome of the same major
version if your installed Chrome differs.

## Pull requests

1. Branch from `main`: `feat/…`, `fix/…`, `spec/…`, `docs/…`, `test/…`, `chore/…`, `refactor/…`.
2. Use conventional commits: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`.
3. Keep each pull request to one logical change.
4. The description states **what** changed, **why**, and the **primary sources** consulted for
   any external fact it relies on.
5. CI must be green. A maintainer reviews and merges.

## Tests

- Unit tests (Vitest) sit next to the code they test.
- Conformance vectors are the source of truth for cross-implementation behaviour; see
  `docs/TEST-VECTORS.md`. Adding a behaviour means adding a vector.

## Adding or changing test vectors

- Vectors live in `packages/payvol-conformance/vectors/` and are documented in
  `docs/TEST-VECTORS.md`.
- Add the input, the expected output, and a one-line description of what it pins.
- A behavioural change bumps the vector-set version together with the spec version (SPEC §12).

## Spec changes

- Open an issue first for any change to `SPEC.md`, with the decision, the rationale and the
  alternatives considered. If part of it is not yet verified externally, mark it `OPEN`.
- Keep `SPEC.md` and `README.md` consistent; `packages/payvol-core/SPEC.md` is a copy kept
  identical by `pnpm docs:packaged`.

## Code style

TypeScript `strict`, ESM, no `any` without a written reason, untrusted input validated at the
boundary. ESLint and Prettier are enforced by CI. Public APIs get TSDoc.

## Releasing

- Packages are versioned with changesets and published per package. Code is **Apache-2.0**; the
  spec and the conformance vectors are **CC0-1.0**. The spec version and the vector-set version
  bump together.
- **Publish with `pnpm publish`, never `npm publish`.** `npm pack` does not rewrite the
  `workspace:*` protocol, so an `npm publish` puts an unresolvable range on the registry.
  `publish-contract.test.ts` packs each package for real and asserts on the manifest inside the
  tarball.

### A breaking change bumps the minor while `0.x`, never the patch

A caret range on a `0.x` package (`^0.1.0`) admits later patches and refuses later minors. A
breaking change shipped as a patch is therefore taken by every consumer on that range without
anyone being asked. The same change as a minor is one they opt into.

### The version comes from the changeset

Write the changeset first, classify each package in it, and let the version follow. If a change
removes an export, changes a signature, moves an entry point, or narrows what an input accepts, it
is `minor` while `0.x` and `major` after. If it only adds, fixes or documents, it is `patch`.

## The coverage floor only goes up

`packages/payvol-core/src/**` carries a coverage threshold in `vitest.config.ts`, and CI runs it.
The committed numbers are what the code achieves, rounded down, because parts of the suite are
environment-conditional and branch coverage varies by hundredths between machines. `autoUpdate`
is off for the same reason.

The floor is a ratchet: a change that covers less fails CI, and raising the floor is a deliberate
edit made with the work that earned it. If you find yourself lowering a number, write the test
instead.

## Security

Never commit secrets, keys or seed phrases. Report vulnerabilities privately as described in
[`SECURITY.md`](./SECURITY.md), not in a public issue.

## License of contributions

By contributing, you agree that your contributions are licensed under the same terms as the files
they change: Apache-2.0 for code, CC0-1.0 for the specification and the conformance vectors.
