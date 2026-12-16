# Payvol Reference Implementation Architecture

How the Payvol reference implementation is structured. Payvol is an open payment request standard
for the Canton Network. Normative behaviour is in `SPEC.md`. External Canton wiring marked
**`OPEN`** is direction only until it is confirmed against a primary source or the live system
(see `docs/RESEARCH-CANTON.md`).

---

## 1. Goals and non-goals

**Goals.** A dependency-light, strictly typed, deterministic TypeScript reference for Payvol that
encodes, decodes and validates the payment request artifact; canonicalizes it; carries it as a
URI, QR code, deep link or NFC record; turns a request into a Canton Token Standard transfer; and
observes and reconciles the resulting payment. Cross-implementation behaviour is pinned by
versioned conformance vectors.

**Non-goals.** Not a wallet, not an SDK for every Canton operation, not a session or RPC layer.
Network and Ledger API access stay out of `@payvol/core`.

## 2. Monorepo layout

```
/packages
  /payvol-core         @payvol/core: URI grammar, canonical JSON (JCS), validation, observation,
                       reconciliation; pure, no I/O
  /payvol-qr           @payvol/qr: QR, deep link and NFC NDEF encodings, over @payvol/core
  /payvol-conformance  @payvol/conformance: the vector set and a runner usable by any implementation
  /payvol-cli          @payvol/cli: the `payvol` command: encode, decode, inspect, conformance
/examples
  /static-devnet       a static request built, shared, decoded and settled on DevNet
  /localnet-e2e        a full merchant-path payment on a fresh Canton LocalNet
  /cbtc                build, verify, pay and observe a cBTC payment request
  /wallet-memo         send a wallet transfer carrying a memo, then read back what the ledger stored
  /playground          a fully client-side demo page
/site                  payvol.xyz: the website, its documentation and the browser app (/app)
/tools                 vector generators, the fixture manifest and the packaged-docs check
/docs                  test vectors, research, wallet and settlement notes
/brand                 the Payvol brand kit (logo, colour tokens, type, icons)
```

The four packages are published to npm at `0.4.0` under Apache-2.0.

### Package responsibilities and dependency rule

- `@payvol/core` is **pure and side-effect free**: no network, no Canton SDK. Its only runtime
  dependencies are `@noble/hashes` and `canonicalize`. Everything else may depend on it; it depends
  on nothing in this repository.
- Network and Ledger API access live in the examples and the site, never in the packages' core.
- Public APIs are documented with TSDoc and reflected in `SPEC.md` and `README.md` when
  user-facing.

## 3. Tech stack

- **Language:** TypeScript, `strict` mode, ESM.
- **Workspaces:** pnpm workspaces.
- **Tests:** Vitest, plus the conformance runner; LocalNet end to end through
  `examples/localnet-e2e`.
- **Validation:** written in `@payvol/core`, with named reason codes and no schema dependency.
- **Canonical JSON:** JCS (RFC 8785) through `canonicalize`; canonicalization is not hand-rolled
  (SPEC §5.2).
- **QR:** `@payvol/qr` supplies the encoded payload; rendering is left to a QR library.
- **Canton:** the JSON Ledger API for prepared transactions and external signing; the Token
  Standard via the instrument registry. *(Interfaces source-verified; see
  `docs/RESEARCH-CANTON.md`.)*
- **Lint and format:** ESLint and Prettier, enforced by CI.

## 4. Data flow

**Static (type=transfer):**
```
payee app → @payvol/core encode → canton: URI / JSON → @payvol/qr (QR / link / NFC)
   → [shared over any channel] →
wallet: @payvol/core decode + validate → Token Standard transfer (correlation → transfer metadata)
   → Ledger API prepare (interactive submission) → payer reviews + signs (external party) → submit
   → settles on Canton → payee observes and reconciles by `reference`
```

**Dynamic (type=transaction):**
```
wallet: @payvol/core decode (url) → GET url → {label, icon}
   → POST url {payer} → {preparedTransaction}   (server MAY decline or condition: compliance)
   → wallet renders effects (clear-sign) → payer signs → submit → settles → reconcile
```

## 5. Canton integration points

- **Token Standard (CIP-0056):** resolve the `instrument` registry, use its transfer entry points,
  and carry the request's correlation data in the transfer metadata.
- **Ledger API (JSON):** build a **prepared transaction** via the interactive submission service,
  sign with an **external party** key, submit.
- **Networks:** tests and the end-to-end example run on **LocalNet**; the captured demo ran on
  **DevNet**.
- Instrument identities are verified on-chain before use, per network.

## 6. Security boundaries (mirrors SPEC §10)

- `@payvol/core` treats every artifact as **untrusted input**: bounded sizes, strict validation,
  and no field is ever executed or interpolated into anything executable.
- A static request and a dynamic server can only **propose**; **only the payer's signature over a
  reviewable transaction moves value** (clear-signing, MUST).
- A request server never holds payer keys and cannot settle on its own; it returns a proposal the
  payer must sign.
- No secrets or keys in artifacts, code or fixtures.

## 7. Build, test, release

- `pnpm install` → `pnpm build:dev` → `pnpm test` → `pnpm conformance`. The full list of CI checks
  is in `CONTRIBUTING.md`.
- Releases: per-package npm publish (`@payvol/*`) via changesets; the spec version and the
  vector-set version bump together (SPEC §12).
- License: **Apache-2.0** for code; **CC0-1.0** for the specification and the conformance vectors.

## 8. Cross-references

`SPEC.md` (normative behaviour) · `docs/TEST-VECTORS.md` (conformance) · `CONTRIBUTING.md`
(workflow and engineering rules) · `SECURITY.md` (vulnerability reporting)
