# @payvol/conformance

The Canton payment-request conformance vectors, and the runner that executes
them. Language-neutral data plus a reference runner, so a second implementation
in any language can prove it agrees with this one rather than asserting it.

Pinned here: URI encode and decode, canonical JSON byte equality, validation
accept and reject with a reason code, and the NFC NDEF round trip.

## Install

```bash
npm i @payvol/conformance
```

Tested on Node 20; the `engines` field records the supported range.

## Two entry points, and why

`@payvol/conformance` is **browser safe**: it imports no Node builtin and
bundles. `@payvol/conformance/node` holds the loaders that read the vector files
from disk, which is the one thing a browser cannot do.

```js
// Node: load from disk, then run
import { loadAllVectors, runBundledVectors } from '@payvol/conformance/node';
import { runAllVectors, formatSummary } from '@payvol/conformance';

console.log(formatSummary(runAllVectors(loadAllVectors())));
console.log(formatSummary(runBundledVectors()));   // the same, in one call
```

```js
// Browser or bundler: vectors are data, from wherever you got them
import { runAllVectors, formatSummary } from '@payvol/conformance';

const vectors = await fetch('/vectors/validate.json').then((r) => r.json());
console.log(formatSummary(runAllVectors(vectors)));
```

The Node call runs the whole bundled suite:

```
  profile 0.1: 62 passed, 0 failed, 0 skipped (62)
  profile 0.2-draft: 86 passed, 0 failed, 0 skipped (86)
PASS: 148 passed, 0 failed, 0 skipped (148 total)
```

The browser call runs **only the file it fetched**, so it prints that file's
numbers and not the suite's:

```
  profile 0.1: 34 passed, 0 failed, 0 skipped (34)
PASS: 34 passed, 0 failed, 0 skipped (34 total)
```

Fetch every file under `vectors/` and concatenate them to run the full suite in
a browser. The two outputs were previously shown as identical, which made the
browser example look like it ran the whole suite when it ran one file of it.

## Signatures

```ts
runAllVectors(vectors: readonly ConformanceVector[], options?: { level?: 'L1' | 'L2' | 'L3' }): RunSummary
runVector(vector: ConformanceVector, level?: 'L1' | 'L2' | 'L3'): VectorOutcome
formatSummary(summary: RunSummary): string

// from '@payvol/conformance/node'
loadAllVectors(): ConformanceVector[]
loadVectorFile(fileName: string): ConformanceVector[]
runBundledVectors(options?: { level?: 'L1' | 'L2' | 'L3' }): RunSummary
VECTORS_DIR: string
```

`runVector` runs one case when you want to drive the set yourself, and
`VECTORS_DIR` is the absolute path to the shipped JSON so another language's
harness can read the same files rather than a copy:

```js
import { runVector } from '@payvol/conformance';
import { loadVectorFile, VECTORS_DIR } from '@payvol/conformance/node';

const [first] = loadVectorFile('validate.json');
runVector(first);
// { id: 'validate-0001', category: 'validate', specVersion: '0.1', status: 'passed' }

VECTORS_DIR;  // '/path/to/node_modules/@payvol/conformance/vectors/'
```

The count is never typed into prose. The runner derives it, and the suite asserts
the whole-set total equals the sum of its files, so a number in a document cannot
go stale without something failing.

## Running it without writing code

```bash
npx @payvol/cli conformance
```

## What a party id and an instrument id are

A **Canton party id** is `name::fingerprint`, where the fingerprint is 68 hex
characters beginning `1220` (a multihash prefix: sha2-256 over 32 bytes). You get
yours from the validator or wallet that hosts the party: it is shown when the
party is allocated, and any wallet connected to it will display it. A shorter
string is a placeholder, not a party.

An **instrument id** is `admin/id`. `admin` is the party id of the registry that
issues the asset and `id` is its symbol within that registry. On Canton DevNet,
Canton Coin is
`DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a/Amulet`,
where the `DSO` admin comes from the network's own registry metadata endpoint and
is captured in this repository's fixtures rather than typed by hand.

**A valid request is not a settleable one.** `validate()` answers whether the
artifact is the right shape. It returns `warnings` when the recipient is not a
full party id, or the instrument names no registry admin, because those are well
formed and unpayable. What settles a request is a wallet: the payer opens it,
the wallet builds a Canton Token Standard transfer, and the payer signs it.

## The specification

Section 12 of [`SPEC.md`](../@payvol/core/SPEC.md), shipped in `@payvol/core`,
defines the conformance levels. The repository at
[github.com/cayvox/Payvol-CPR](https://github.com/cayvox/Payvol-CPR) carries the
vector format document; those links resolve once the repository is public.

Apache-2.0. The vectors themselves are CC0-1.0.
