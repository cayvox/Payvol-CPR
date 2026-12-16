# @payvol/cli



## 0.4.0

_2026-09-12_

A third independent review of `0.3.2` reported twelve findings, A01 to A12, and
a thirteenth — A06-b — came out of reproducing them and was confirmed by the
reviewer on the unmodified package. This release closes all thirteen, with the
observation-model change verified on a live ledger across all three transfer
outcomes.

The review worked from the four published `0.3.2` tarballs, a clone of the
source, and a fresh cn-quickstart LocalNet pinned at `5c89291` with new Docker
volumes, new Ed25519 keys and two new external parties. Nothing from the earlier
reviews was assumed.


**`run()` returns a result. It does not throw (A06).**
`run(['inspect', json])` on a payload whose `message` was a lone surrogate threw
`PayvolError` straight out of a function whose declared return type is
`CommandResult`, so anything embedding this — a script, a server, the `payvol`
binary — had no failure to report, only a stack. The input is refused at the
validator now, and every command's library call is wrapped, so a refusal always
arrives as an exit code and a message.

Minor: `encode` with a flag carrying an unpaired surrogate previously produced a
corrupted URI and exited 0; it now refuses and exits 1.

### Corrected before release, after a follow-up review of the candidate

No change to this package. It moves with the group.

## 0.3.2

_2026-09-09_

**A consumer could not read the version of a package they had installed.**

All four `exports` maps omitted `./package.json`, so
`require('@payvol/core/package.json')` answered
`ERR_PACKAGE_PATH_NOT_EXPORTED`. Reading a dependency's own version is ordinary
work: bug reports, telemetry, compatibility branches. The only routes left were
reading through `node_modules` by path, which breaks under pnpm's layout and in
bundlers, or not knowing.

Patch: a subpath that threw now resolves, and nothing a correct caller already
received has changed.

### No other change

Republished so the four packages stay on one version, which is what
`.changeset/config.json` declares and what makes a tested combination
identifiable.

## 0.3.1

_2026-09-08_

**A second technical review of 0.3.0 reported five findings. This release closes
all five, at one boundary rather than five patches.**

Conducted by the project maintainer using a separate toolchain, working from the
published 0.3.0 tarballs, the public site, and a clone of the source at
`9c26866`. Prior results were not assumed: the registry was re-read, tarballs
re-verified, and the earlier review's tests used only as re-runnable regression
input.

The review named the cause the five share, and it is the more useful finding:
**0.3.0 fixed the shape each earlier finding showed, not the class.** F07 caught
a field that was absent; N01 is the same field present and unparseable. F11
caught `'oops'`; N03 is `'-0.5'`. F03 bounded hour 24 in the `0.1` date parser;
N04 is the `0.2-draft` parser, a second copy that never received it.

**Patch, because nothing a correct caller receives changes.** Clean observations
produce byte-identical records with identical `recordId`s. What changes is that
malformed input which previously threw, or was silently dropped, now reports.

### No behaviour change

Republished at 0.3.1 so the four packages stay on one version, which is what
`.changeset/config.json` declares and what makes a tested combination
identifiable. The second review's findings were all in `@payvol/core`.

## 0.3.0

_2026-09-08_

**A technical review of the four packages at 0.2.0 reported fifteen findings.
This release closes all fifteen.**

The review was conducted in September 2026 by the project maintainer using a
separate toolchain, working from the published 0.2.0 tarballs, the public site,
and a clone of the source at `d39c8c7`. It was not commissioned to produce a
passing result. All fifteen findings were reproduced before any fix, and all
fifteen are fixed here.

Against 0.2.0 its 113-check harness reported 92 passed and 21 failed.

The work stands on the findings, not on who ran it.

**Most of what follows changes what a caller receives.** That is the point of the
fixes, and while below 1.0 it is a minor bump rather than a patch.

### `inspect` reports what was validated (F13)

It printed `valid`, the payload, the canonical form and the SHA-256, and dropped
`warnings` and `signatureVerified` — the two fields that say what `valid: true`
does *not* mean. `signatureVerified: 'not-checked'` is not a pass, and omitting
it read as one. Both now appear, always present rather than conditional.

### The package can be imported (F14)

One entry served both `bin` and `exports` and called `main()` at module top
level, so `import { run } from '@payvol/cli'` printed the help text and killed
the importing process at `process.exit(1)`. The programmatic `run` the manifest
and the `.d.ts` advertise could not be used. A direct-execution guard separates
the two; `dist/index.js` remains the executable.

### A misspelled flag fails (F15)

`--ammount 100` exited 0 having built a request with **no amount**. Every field
is optional in the profile, so a typo produced a valid request for the wrong
thing. Each command now declares the flags it accepts and refuses anything else,
naming the nearest match.

### Also

`engines.node` is now `>=20.19.0`. The `SPEC.md` link in the README resolves from
an installed package rather than from this repository's layout (O03).

## 0.2.0

_2026-09-06_

**Identical in content to 0.1.1. Republished at the honest version number.**

0.1.1 carried a breaking change: `runAllVectors` changed signature and the Node
loaders moved to a subpath. Under semver that is a minor bump while below 1.0,
never a patch, and shipping it as a patch put a breaking change where a consumer
using a caret range would take it without being asked. 0.1.1 is deprecated
pointing here.

Nothing else changed. If you are on 0.1.1 the upgrade is the version number.

## 0.1.1

_2026-09-06_

- `payvol --version` (and `-v`) added. It read as `error: unknown command "--version"`.
- `--help` is documented in the README, and its text now explains what a party id and an instrument id are.
- README: what those identifiers are and where to get them, and Node support stated.

## 0.1.0

_2026-09-06_

First public release.

- The `payvol` command: `encode`, `decode`, `inspect` and `conformance`.
- `inspect` exits non-zero on an invalid request, so it drops into a script or a CI step.
