# Changesets

Release notes live here, one file per change, so a version bump carries the
reason for it rather than a number somebody chose.

**`@changesets/cli` IS NOT INSTALLED YET, and this directory is written by hand
until it is.** The format is the tool's own, so adopting it later reads what is
already here rather than starting over. What the tool would add is the automation:
`changeset version` bumping the manifests and generating each `CHANGELOG.md`, and
`changeset publish` releasing only what changed. Both are done by hand for the
0.1.0 release.

**The four packages are `fixed`**, which is a deliberate choice recorded in
`config.json`: they version together. `@payvol/qr` layers on `@payvol/core`,
`@payvol/conformance` pins the behaviour of both, and `@payvol/cli` wraps all
three, so a reader holding four different version numbers has to work out which
combination was ever tested together. One number answers that.
