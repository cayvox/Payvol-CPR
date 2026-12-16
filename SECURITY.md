# Security policy

Payvol is an open payment request standard for the Canton Network. A Payvol artifact or server
must never be able to move funds without the payer's explicit signature over a transaction they
can review. We treat any way around that, and any flaw in the packages that could mislead a payer,
as a security issue.

## Supported versions

| Package | Supported |
|---|---|
| `@payvol/core`, `@payvol/qr`, `@payvol/conformance`, `@payvol/cli` `0.4.x` | yes |
| earlier `0.x` releases | no: upgrade to `0.4.x` |

While the packages are `0.x`, fixes land in the latest minor release only.

## Reporting a vulnerability

**Please do not open a public issue, discussion or pull request for a security problem.**

Report it privately, by either:

- GitHub's private vulnerability reporting: the **Report a vulnerability** button under this
  repository's **Security** tab; or
- email to **anil@cayvox.com**, with `Payvol security` in the subject.

Include what you found, the affected package and version, how to reproduce it, and the impact you
expect. A proof of concept helps; please use LocalNet or DevNet, never MainNet funds.

## What happens next

1. We acknowledge your report within **3 business days**.
2. We confirm or rule out the issue, and agree a severity with you, within **10 business days**.
3. We fix confirmed issues in a new release and publish a GitHub security advisory. We aim to
   release a fix within **90 days** of the report, sooner for issues that put funds at risk.
4. We credit you in the advisory unless you ask us not to.

We ask that you give us that time before disclosing the issue publicly, and we will keep you
informed of progress. If a fix needs more time, we will tell you why and agree a new date with you.

## Scope

In scope: the four published packages, the conformance vectors, the specification, and the
browser application at payvol.xyz/app.

Out of scope: wallets, validators, registries and other third-party software that Payvol
interoperates with. Report issues in those to their maintainers.

## Handling keys and credentials in this repository

- Signing keys are referenced by file path only (`PAYVOL_PAYER_KEY_FILE`); key material never
  enters the repository or any output.
- `.env`, `.env.*` (except `.env.example`), key files (`*.key`, `*.pem`, `*.p12`, `*.pfx`) and the
  LocalNet example's `secrets/` directory are gitignored. `.env.example` holds placeholders only.
- The DevNet demo runs under a dedicated demo party with minimal funds. Validator operator or
  admin credentials are never used.
- Captured fixtures contain only public ledger metadata (party ids, instrument ids, update
  contents as served), never tokens, auth headers, cookies or internal hostnames.

## Artifact security model

See `SPEC.md` §10: clear-signing is a MUST, artifacts and server responses are untrusted input,
and no private key material ever appears in a Payvol artifact.
