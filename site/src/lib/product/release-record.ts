/**
 * Which package carries a module's code, read from the packages themselves.
 *
 * WHY THIS EXISTS. A module page said "It is not published yet, so there is
 * nothing to install" for Route, Observe and Reconcile while every function
 * those pages import shipped in `@payvol/core/draft02` on npm. The sentence was
 * attached to a status word, not to a fact about a package, so it stayed true
 * in the file after it stopped being true on the registry.
 *
 * A module now names the entry point that carries it and the exports it is made
 * of. The build checks both against the package: the entry must be declared in
 * the manifest's `exports`, and every name must be a function in that entry. A
 * module is shipped when those hold, the manifest version is not the workspace
 * default, and `RELEASE.packagesPublished` says a release happened. Nothing in
 * that chain is a sentence.
 *
 * OFFLINE BY CONSTRUCTION, for the reason `publication.ts` gives: the version is
 * the workspace manifest's, and the exports are the workspace build's. A check
 * that needed the registry would fail in CI for reasons unrelated to the claim.
 * `publication.test.ts` already holds `RELEASE.packagesPublished` against the
 * manifests, so a manifest version that never reached the registry cannot be
 * claimed as released.
 */
import * as core from '@payvol/core';
import * as draft02 from '@payvol/core/draft02';
import * as qr from '@payvol/qr';
import corePkg from '../../../../packages/payvol-core/package.json';
import qrPkg from '../../../../packages/payvol-qr/package.json';

import { RELEASE } from './release';
import { UNPUBLISHED, versionOf } from './publication';

/** Every entry point a module may name, with what the build actually exports. */
const ENTRIES = {
  '@payvol/core': core,
  '@payvol/core/draft02': draft02,
  '@payvol/qr': qr,
} as const;

export type Entry = keyof typeof ENTRIES;

const MANIFESTS: Readonly<Record<string, { exports?: Record<string, unknown> }>> = {
  '@payvol/core': corePkg,
  '@payvol/qr': qrPkg,
};

/** What a module declares: the entry that carries it and the exports it is. */
export interface Carrier {
  entry: Entry;
  names: readonly string[];
  /**
   * The first release that carries these exports, when it is not out yet. The
   * site is written as it reads once that release is on npm, and
   * `scripts/assert-release-ready.mjs` refuses to publish the site before then.
   */
  since?: string;
}

/** What the record concludes: shipped, in this package, at this version. */
export interface Shipped {
  pkg: string;
  version: string;
  entry: Entry;
  names: readonly string[];
}

/** `@payvol/core/draft02` is carried by `@payvol/core`; a bare name by itself. */
export function packageOf(entry: Entry): string {
  const parts = entry.split('/');
  return parts.slice(0, 2).join('/');
}

/** The key the manifest's `exports` map must declare for this entry. */
function subpathOf(entry: Entry): string {
  const rest = entry.split('/').slice(2).join('/');
  return rest === '' ? '.' : `./${rest}`;
}

/**
 * Check a carrier against its package, failing the build naming what is wrong.
 * Returns the shipped facts, or `null` when the code exists but no release
 * carries it yet.
 */
export function ship(carrier: Carrier, owner: string): Shipped | null {
  const pkg = packageOf(carrier.entry);
  const manifest = MANIFESTS[pkg];
  if (!manifest) {
    throw new Error(
      `release-record: ${owner} names ${carrier.entry}, and no manifest is known for ${pkg}.`,
    );
  }
  const subpath = subpathOf(carrier.entry);
  if (!Object.keys(manifest.exports ?? {}).includes(subpath)) {
    throw new Error(
      `release-record: ${owner} names ${carrier.entry}, but ${pkg}'s manifest does not export "${subpath}".`,
    );
  }
  if (carrier.names.length === 0) {
    throw new Error(`release-record: ${owner} names ${carrier.entry} and no export in it.`);
  }
  const namespace = ENTRIES[carrier.entry] as Readonly<Record<string, unknown>>;
  for (const name of carrier.names) {
    if (typeof namespace[name] !== 'function') {
      throw new Error(
        `release-record: ${owner} names ${name}, which ${carrier.entry} does not export.`,
      );
    }
  }
  const version = versionOf(pkg);
  if (!RELEASE.packagesPublished || version === UNPUBLISHED) return null;
  return { pkg, version, entry: carrier.entry, names: carrier.names };
}

/** The shipped facts for anything that declares a carrier, or `null`. */
export function shippedIn(subject: { id: string; carrier: Carrier | null }): Shipped | null {
  return subject.carrier === null ? null : ship(subject.carrier, subject.id);
}
