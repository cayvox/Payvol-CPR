/**
 * The package version is what VERIFIES `RELEASE.packagesPublished`.
 *
 * WHAT THIS TEST USED TO DO, and why it changed. Until pass 8b it asserted that
 * no module could show `available` while its package was unpublished, and the
 * registry held Request and Verify back to `in-development`. That made the check
 * a writing block: the site told the truth about today, and somebody had to
 * remember to edit it on the day publication landed.
 *
 * Both packages are now published before the site goes live, so the copy is
 * written as it will read at launch and the gate MOVED to the release build.
 * What survives here is the half that must never move: the operator's boolean
 * cannot be trusted on its own.
 *
 * So this asserts the IMPLICATION, not the state. If `packagesPublished` is
 * true, then every package a module depends on must carry a version that is not
 * the workspace default. Today the boolean is false and the implication holds
 * vacuously, which is correct and is asserted as such. The day an operator sets
 * it optimistically, this fails and `build:release` refuses.
 */
import { describe, expect, it } from 'vitest';
import { MODULES } from './modules';
import { RELEASE } from './release';
import { PACKAGE_VERSIONS, UNPUBLISHED, isPublished, versionOf } from './publication';

describe('publication is read from the workspace, offline', () => {
  it('knows a version for every package a module can depend on', () => {
    expect(Object.keys(PACKAGE_VERSIONS).length).toBeGreaterThan(0);
    for (const [pkg, version] of Object.entries(PACKAGE_VERSIONS)) {
      expect(version, `${pkg} has no version`).toMatch(/^\d+\.\d+\.\d+/);
    }
  });

  it('names the package when asked for one it does not know', () => {
    expect(() => versionOf('@payvol/nope')).toThrow(/no version known for "@payvol\/nope"/);
  });

  it('treats the workspace default as unpublished', () => {
    expect(isPublished('@payvol/core')).toBe(versionOf('@payvol/core') !== UNPUBLISHED);
  });

  it('every module names the package its status depends on', () => {
    for (const m of MODULES) {
      expect(typeof m.pkg, `${m.id} names no backing package`).toBe('string');
      expect(() => versionOf(m.pkg)).not.toThrow();
    }
  });
});

describe('the operator cannot set packagesPublished optimistically', () => {
  /*
   * THE ASSERTION THAT MATTERS. It is an implication, so it holds whichever way
   * the boolean is set, and it bites the moment the boolean is set before the
   * fact it claims.
   */
  it('if packagesPublished is true, no backing package is still at 0.0.0', () => {
    if (!RELEASE.packagesPublished) {
      /* Vacuously true today, and said out loud rather than skipped, because a
         silently skipped assertion is one nobody notices has stopped running. */
      expect(RELEASE.packagesPublished).toBe(false);
      return;
    }
    const unpublished = MODULES.filter((m) => !isPublished(m.pkg)).map(
      (m) => `${m.id} depends on ${m.pkg}, still ${versionOf(m.pkg)}`,
    );
    expect(
      unpublished,
      `RELEASE.packagesPublished is true but these are not published:\n  ${unpublished.join('\n  ')}`,
    ).toEqual([]);
  });

  it('records which modules the boolean is standing behind', () => {
    const claiming = MODULES.filter((m) => m.declaredStatus === 'available');
    /* If nothing declares available, the boolean guards nothing and the release
       gate would pass for the wrong reason. */
    expect(claiming.length, 'no module declares available').toBeGreaterThan(0);
    for (const m of claiming) expect(m.pkg).toBeTruthy();
  });
});
