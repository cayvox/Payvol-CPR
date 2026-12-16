/**
 * Whether the package behind a module is actually published.
 *
 * WHY THIS EXISTS. A visitor reads `available` as "I can use this today". The
 * site said `available` for Request and Verify while `@payvol/core` was version
 * `0.0.0` and npm returned a 404 for it, which is not something a visitor could
 * act on. Request having claimed it first was not a defence: it made two wrong
 * claims rather than one right one.
 *
 * The fix is not to argue about the word. It is to make the word depend on a
 * fact the build can check, so the claim becomes true when publication happens
 * rather than when somebody edits prose.
 *
 * OFFLINE BY CONSTRUCTION. The version is read from the workspace package.json
 * at build time through a static import, not from a registry. A gate that needs
 * the network is a gate that fails in CI for reasons that have nothing to do
 * with the claim, and this site's whole argument is that its checks run without
 * asking anyone for anything.
 */
import corePkg from '../../../../packages/payvol-core/package.json';
import qrPkg from '../../../../packages/payvol-qr/package.json';

/** The version a workspace package carries before it has ever been released. */
export const UNPUBLISHED = '0.0.0';

/** Every package a module status is allowed to depend on. */
export const PACKAGE_VERSIONS: Readonly<Record<string, string>> = {
  '@payvol/core': corePkg.version,
  '@payvol/qr': qrPkg.version,
};

/** The version, or a build failure naming the package that was asked for. */
export function versionOf(pkg: string): string {
  const version = PACKAGE_VERSIONS[pkg];
  if (version === undefined) {
    throw new Error(
      `publication: no version known for "${pkg}". ` +
        `Known: ${Object.keys(PACKAGE_VERSIONS).join(', ')}.`,
    );
  }
  return version;
}

/**
 * Published means installable. `0.0.0` is the workspace default and means the
 * package has never been released, so it is the one version that reads as
 * unpublished.
 */
export function isPublished(pkg: string): boolean {
  return versionOf(pkg) !== UNPUBLISHED;
}
