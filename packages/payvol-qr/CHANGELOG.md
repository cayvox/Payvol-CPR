# @payvol/qr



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


**A control character is not a URI character (A09).** The NDEF parser refused
`0x00`–`0x1f` and `0x7f`, as RFC 3986 §2 and RTD_URI §3.2.3 require. The encoder
checked only `<= 0x1f`, so a URI carrying a DEL was **written** into a record
this package then rejected as `MALFORMED`: a tag we produced and could not read.
Encoder and parser now refuse the same set.

**A lone surrogate never becomes NDEF bytes (A06-b).** The URI the encoder is
handed goes through `@payvol/core`'s `encode`, which now refuses an unpaired
surrogate rather than letting `TextEncoder` substitute U+FFFD.

Minor: the encoder refuses input it previously wrote. Every well-formed URI
encodes exactly as before, and a percent-escaped control is data, not a control.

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

### The NDEF reader enforces its own contract (F06)

It accepted records with the MB/ME message flags unset, trailing bytes after the
record, and control characters inside the URI, and leaked a native
`ERR_ENCODING_INVALID_ENCODED_DATA` instead of `PayvolError('MALFORMED')`. All
four are now refused by name.

`parseNdefUriRecord` therefore rejects input it previously accepted. Anything
`ndefUriRecord` produces still round-trips; what changed is what a *foreign*
writer can hand you.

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

Documentation, from a first-run audit by a developer with no access to the repository.

- `linkPayload`'s second argument is documented: `{ scheme: 'canton' | 'web+canton' }`, and why the two exist. It was discoverable only from the type declarations.
- The `qrcode` package is named as the renderer this was tested against, with byte-mode guidance. This package produces the string and draws nothing.
- What a Canton party id and an instrument id are, and Node support stated.

## 0.1.0

_2026-09-06_

First public release.

- QR and deep-link payloads for a Payvol request.
- NFC Forum NDEF URI records, encode and parse, with the round trip pinned by the `ndef-uri` vectors.
