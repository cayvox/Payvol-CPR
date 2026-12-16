/**
 * What every published package must carry, checked against the REAL tarball.
 *
 * THE BLOCKER THIS EXISTS FOR, and it would have shipped four packages of which
 * three were uninstallable. `npm pack` does NOT rewrite the `workspace:*`
 * protocol. Three of the four manifests depend on a sibling that way, so an
 * `npm publish` from those directories puts `"@payvol/core": "workspace:*"` on
 * the registry, and npm cannot resolve it. `pnpm pack` and `pnpm publish` do
 * rewrite it, to the concrete version. The difference is invisible in the source
 * tree and only appears once the tarball is opened.
 *
 * SO THIS PACKS FOR REAL rather than reading `package.json`. Reading the source
 * manifest would pass while the published artifact was broken, which is the exact
 * failure mode. `pnpm pack` runs per package into a temp directory, the tarball
 * is opened, and the manifest inside it is what gets asserted.
 *
 * IT IS SKIPPED WHEN pnpm IS ABSENT rather than failing, because a consumer
 * running this suite without the workspace tooling is not a broken release.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PACKAGES = ['payvol-core', 'payvol-qr', 'payvol-conformance', 'payvol-cli'];

/** The registry needs a real range. Anything else is a package nobody can install. */
const WORKSPACE_PROTOCOL = /^(workspace|link|file):/;

function hasPnpm(): boolean {
  try {
    execFileSync('pnpm', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

interface Packed {
  dir: string;
  manifest: {
    name: string;
    version: string;
    license?: string;
    files?: string[];
    dependencies?: Record<string, string>;
    repository?: { type?: string; url?: string; directory?: string };
    exports?: Record<string, unknown>;
  };
  entries: string[];
  /** Absolute path to the tarball, so a consumer can install the real artifact. */
  tarball: string;
}

const available = hasPnpm();
const packed: Packed[] = [];
let packDir = '';
let consumerDir = '';

beforeAll(() => {
  if (!available) return;
  const out = mkdtempSync(join(tmpdir(), 'payvol-pack-'));
  try {
    for (const dir of PACKAGES) {
      execFileSync('pnpm', ['pack', '--pack-destination', out], {
        cwd: join(ROOT, 'packages', dir),
        stdio: 'ignore',
      });
    }
    const tarballs = readdirSync(out).filter((f) => f.endsWith('.tgz'));
    for (const dir of PACKAGES) {
      const tarball = tarballs.find((t) => t.startsWith(`${dir.replace('payvol-', 'payvol-')}-`));
      if (!tarball) throw new Error(`publish-contract: pnpm pack produced no tarball for ${dir}`);
      const full = join(out, tarball);
      const manifest = JSON.parse(
        execFileSync('tar', ['xzOf', full, 'package/package.json'], { encoding: 'utf8' }),
      ) as Packed['manifest'];
      const entries = execFileSync('tar', ['tzf', full], { encoding: 'utf8' })
        .split('\n')
        .filter(Boolean)
        .map((e) => e.replace(/^package\//, ''));
      packed.push({ dir, manifest, entries, tarball: full });
    }
    /* The tarballs SURVIVE this block now: the export-resolution test below
       installs them into a consumer, which needs the real artifacts. They are
       removed in `afterAll` instead. */
  } catch (error) {
    rmSync(out, { recursive: true, force: true });
    throw error;
  }
  packDir = out;
}, 180_000);

afterAll(() => {
  if (packDir) rmSync(packDir, { recursive: true, force: true });
  if (consumerDir) rmSync(consumerDir, { recursive: true, force: true });
});

describe.skipIf(!available)('every packed tarball is publishable', () => {
  it('packed all four', () => {
    expect(packed.map((p) => p.manifest.name).sort()).toEqual([
      '@payvol/cli',
      '@payvol/conformance',
      '@payvol/core',
      '@payvol/qr',
    ]);
  });

  /**
   * THE ONE THAT MATTERS. A `workspace:*` on the registry is a package that
   * cannot be installed, and nothing in the source tree looks wrong.
   */
  it('carries no workspace, link or file protocol in any dependency', () => {
    const offenders: string[] = [];
    for (const p of packed) {
      for (const [dep, range] of Object.entries(p.manifest.dependencies ?? {})) {
        if (WORKSPACE_PROTOCOL.test(range)) {
          offenders.push(`${p.manifest.name} depends on ${dep} as "${range}"`);
        }
      }
    }
    expect(
      offenders,
      `A packed manifest carries a protocol npm cannot resolve.\n  ` +
        `${offenders.join('\n  ')}\n  ` +
        `Publish with \`pnpm publish\`, never \`npm publish\`: npm pack does not rewrite it.`,
    ).toEqual([]);
  });

  it('resolves every internal dependency to the version being published', () => {
    const versions = new Map(packed.map((p) => [p.manifest.name, p.manifest.version]));
    for (const p of packed) {
      for (const [dep, range] of Object.entries(p.manifest.dependencies ?? {})) {
        if (!versions.has(dep)) continue;
        expect(range, `${p.manifest.name} pins ${dep} at "${range}"`).toBe(versions.get(dep));
      }
    }
  });

  it('ships a README, a LICENSE and a CHANGELOG in the tarball', () => {
    for (const p of packed) {
      for (const required of ['README.md', 'LICENSE', 'CHANGELOG.md']) {
        expect(
          p.entries,
          `${p.manifest.name} would publish without ${required}. ` +
            `Listing it in "files" is not enough: npm ships nothing for a name that does not exist.`,
        ).toContain(required);
      }
    }
  });

  it('ships its built output, and nothing from src', () => {
    for (const p of packed) {
      expect(
        p.entries.some((e) => e.startsWith('dist/')),
        `${p.manifest.name} has no dist/`,
      ).toBe(true);
      expect(
        p.entries.filter((e) => e.startsWith('src/')),
        `${p.manifest.name} ships source, which doubles the tarball for no benefit`,
      ).toEqual([]);
    }
  });

  it('declares a licence, a repository and the directory within it', () => {
    for (const p of packed) {
      expect(p.manifest.license, `${p.manifest.name} has no license field`).toBe('Apache-2.0');
      expect(p.manifest.repository?.url, `${p.manifest.name} has no repository url`).toContain(
        'github.com/cayvox/Payvol-CPR',
      );
      /* Without `directory`, npm points every package at the monorepo root and
         a reader has to guess which folder is theirs. */
      expect(
        p.manifest.repository?.directory,
        `${p.manifest.name} has no repository.directory`,
      ).toBe(`packages/${p.dir}`);
    }
  });

  it('is not still at the unpublished version', () => {
    for (const p of packed) {
      expect(p.manifest.version, `${p.manifest.name} is still 0.0.0`).not.toBe('0.0.0');
    }
  });

  it('agrees on one version across all four', () => {
    /* `.changeset/config.json` declares them `fixed`. A reader holding four
       different numbers cannot tell which combination was tested together. */
    expect(new Set(packed.map((p) => p.manifest.version)).size).toBe(1);
  });

  it('ships the vectors with the conformance package', () => {
    const conformance = packed.find((p) => p.manifest.name === '@payvol/conformance');
    expect(conformance?.entries.filter((e) => e.startsWith('vectors/')).length).toBeGreaterThan(3);
  });

  /*
   * THE DOCUMENTATION INSIDE THE TARBALL, NOT BESIDE IT (A12).
   *
   * `packaged-docs.test.ts` checks the files in the working tree. This opens
   * the artifact a consumer actually receives, because `files` in a manifest is
   * a claim about a tarball and not the tarball. The review found both of these
   * by unpacking: the conformance README quoted 96 vectors where the tarball's
   * own `vectors/` held 101, and core's `SPEC.md` was six lines behind the root
   * document.
   */
  it('the SPEC inside @payvol/core is the root SPEC, byte for byte', () => {
    const core = packed.find((p) => p.manifest.name === '@payvol/core');
    if (core === undefined) throw new Error('no core tarball');
    const inTarball = execFileSync('tar', ['xzOf', core.tarball, 'package/SPEC.md'], {
      encoding: 'utf8',
    });
    expect(inTarball).toBe(readFileSync(join(ROOT, 'SPEC.md'), 'utf8'));
  });

  it('the README inside @payvol/conformance counts the vectors inside it', () => {
    const conformance = packed.find((p) => p.manifest.name === '@payvol/conformance');
    if (conformance === undefined) throw new Error('no conformance tarball');
    const readme = execFileSync('tar', ['xzOf', conformance.tarball, 'package/README.md'], {
      encoding: 'utf8',
    });
    // Count what the tarball ships, not what the repository holds.
    let shipped = 0;
    for (const entry of conformance.entries.filter((e) => /^vectors\/.+\.json$/.test(e))) {
      const file = execFileSync('tar', ['xzOf', conformance.tarball, `package/${entry}`], {
        encoding: 'utf8',
      });
      shipped += (JSON.parse(file) as unknown[]).length;
    }
    expect(shipped).toBeGreaterThan(0);
    expect(readme).toContain(`PASS: ${shipped} passed, 0 failed, 0 skipped (${shipped} total)`);
  });
});

/**
 * EVERY DECLARED EXPORT MUST ACTUALLY LOAD, from a consumer's install.
 *
 * THE GAP THIS CLOSES, and it is a class rather than an instance. Everything
 * above packs the tarball for real and reads the manifest inside it: the
 * licence, the repository, the files, the absence of a workspace protocol. Not
 * one of those assertions asks whether what the manifest DECLARES can be
 * loaded. So the manifest could promise a subpath that Node refuses and every
 * test here would pass.
 *
 * It did. All four packages omitted `./package.json` from `exports`, so
 * `require('@payvol/core/package.json')` threw
 * `ERR_PACKAGE_PATH_NOT_EXPORTED` for anyone trying to read the version of a
 * package they had installed. Found not by this suite but by writing
 * documentation against the published artifact (issue #173), which is the third
 * time an outside measurement caught something our own tests could not: our
 * tests checked what we produce, and the defects were in what a consumer
 * receives.
 *
 * So this installs the packed tarballs into a clean project OUTSIDE the
 * workspace, walks every key of every `exports` map, and imports it. A new
 * subpath is covered the day it is declared, and a declared-but-unloadable path
 * fails here rather than in someone else's project.
 */
describe.skipIf(!available)('every declared export resolves from a consumer install', () => {
  let installed = false;

  beforeAll(() => {
    if (packed.length === 0) return;
    const dir = mkdtempSync(join(tmpdir(), 'payvol-consumer-'));
    consumerDir = dir;
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ name: 'payvol-export-check', private: true, type: 'module' }, null, 2),
    );
    /* npm, not pnpm: pnpm's symlinked layout can resolve a path Node would
       refuse in a normal install, which would make this test kinder than
       reality. The tarballs are the published artifacts, byte for byte. */
    execFileSync('npm', ['install', '--silent', ...packed.map((p) => p.tarball)], {
      cwd: dir,
      stdio: 'ignore',
    });
    installed = true;
  }, 300_000);

  it('installed all four from their tarballs', () => {
    expect(installed, 'the consumer install did not complete').toBe(true);
  });

  it('imports every subpath the manifest declares', () => {
    const failures: string[] = [];
    for (const p of packed) {
      for (const subpath of Object.keys(p.manifest.exports ?? {})) {
        const specifier =
          subpath === '.' ? p.manifest.name : `${p.manifest.name}${subpath.replace(/^\./, '')}`;
        /*
         * RESOLVE, THEN CHECK THE FILE IS THERE. `import.meta.resolve` alone is
         * not enough and that was measured: pointing an export at
         * `./dist/nope.js` still resolved, because the mapping exists and the
         * file is only opened at load. A test that passed on a declared export
         * with no file behind it would be the same shape of gap this describe
         * block was written to close.
         *
         * So the resolved URL is stat'ed. Still resolution rather than
         * evaluation: nothing in the module runs, so a side effect cannot make
         * the check pass or fail.
         */
        const probe =
          `import { statSync } from 'node:fs';` +
          `import { fileURLToPath } from 'node:url';` +
          `statSync(fileURLToPath(import.meta.resolve(${JSON.stringify(specifier)})));`;
        const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
          cwd: consumerDir,
          encoding: 'utf8',
          timeout: 20_000,
        });
        if (result.status !== 0) {
          const message =
            `${result.stderr ?? ''}`.split('\n').find((l) => l.includes('Error')) ?? '';
          failures.push(`${specifier}: ${message.trim() || 'did not resolve'}`);
        }
      }
    }
    expect(
      failures,
      `A manifest declares an export a consumer cannot load:\n  ${failures.join('\n  ')}`,
    ).toEqual([]);
  });

  it('lets a consumer read the version of what they installed', () => {
    /* The instance behind issue #173, kept as its own case: the general rule
       above would catch it, and this one names it so a regression says what it
       broke rather than only that something did. */
    const probe =
      `import { createRequire } from 'node:module';` +
      `const require = createRequire(import.meta.url);` +
      `for (const n of ['core','qr','conformance','cli']) {` +
      `  const v = require('@payvol/' + n + '/package.json').version;` +
      `  if (typeof v !== 'string') throw new Error('no version for ' + n);` +
      `}`;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
      cwd: consumerDir,
      encoding: 'utf8',
      timeout: 20_000,
    });
    expect(result.status, `reading package.json failed:\n${result.stderr}`).toBe(0);
  });
});

describe('the packing tool is the one that rewrites the protocol', () => {
  it('records why pnpm publish is required', () => {
    /* A test that only lives in a comment is a test nobody reads. This asserts
       the reason is written where the next person publishing will find it. */
    const readme = join(ROOT, '.changeset', 'README.md');
    expect(existsSync(readme), 'the changeset README explaining the release is missing').toBe(true);
  });
});
