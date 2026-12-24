/**
 * The release gate is wired so that the DEFAULT is safe.
 *
 * THE BYPASS THIS CLOSES. `build:release` refused correctly and a deploy running
 * plain `astro build` walked straight past it. A gate that depends on remembering
 * which command to run is not a gate. Proved before the fix: plain `astro build`
 * exited 0 and produced a deployable `dist` carrying two unbacked claims.
 *
 * The danger is now inverted. `build` is safe and `build:dev` is the explicit
 * opt-out, so skipping the check requires naming it rather than forgetting it.
 *
 * WHY THIS TEST EXISTS AT ALL. CI's build step points at `build:dev`, because CI
 * verifies that the tree compiles rather than producing a release. That means
 * nothing in CI would exercise the release check any more, so this does.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODULES } from './modules';
import { versionOf } from './publication';
import { RELEASE, GATED_CLAIMS } from './release';
import { shippedIn } from './release-record';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const SITE = join(ROOT, 'site');
const scripts = (file: string) =>
  (JSON.parse(readFileSync(file, 'utf8')) as { scripts: Record<string, string> }).scripts;

describe('the default build is the safe one', () => {
  const site = scripts(join(SITE, 'package.json'));
  const root = scripts(join(ROOT, 'package.json'));

  it('site build runs the release check', () => {
    expect(site.build).toContain('assert-release-ready');
  });

  it('site build:dev exists and is the explicit opt-out', () => {
    expect(site['build:dev']).toBeDefined();
    expect(site['build:dev']).not.toContain('assert-release-ready');
    /* It must still produce the same output, or "dev" would mean "different" */
    expect(site['build:dev']).toContain('astro build');
    expect(site['build:dev']).toContain('markdown-affordance');
  });

  it('the safe build is the one that reaches the unsafe one, not a parallel path', () => {
    /* build calls build:dev then checks, so the two cannot drift apart. */
    expect(site.build).toContain('build:dev');
  });

  it('the root default is recursive and therefore safe', () => {
    expect(root.build).toContain('-r run build');
    expect(root['build:dev']).toContain('build:dev');
  });

  it('CI uses the dev path, and says why', () => {
    const ci = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(ci).toContain('pnpm build:dev');
    expect(ci).not.toMatch(/^\s*run: pnpm build$/m);
    expect(ci).toContain('release-gate.test.ts');
  });

  it('the script does not claim a command that has never existed', () => {
    /* Its header said "runs on build:release only" for a refactor's worth of
       time. There is no such script, and a comment naming one sends the next
       reader looking for it. The wiring above is what is true. */
    const script = readFileSync(join(SITE, 'scripts', 'assert-release-ready.mjs'), 'utf8');
    const site = scripts(join(SITE, 'package.json'));
    expect(site['build:release']).toBeUndefined();
    expect(script).not.toMatch(/runs on `build:release` only/);
  });
});

/**
 * THE LAUNCH-AHEAD EXCEPTION, and what it is not allowed to do.
 *
 * ADR-0105 ships the site minutes ahead of the packages and the repository, so
 * the content checks are waived for one release. The danger of any waiver is
 * that it quietly grows into a way of switching the gate off, so these pin the
 * two properties that stop it: the checks still RUN and still report, and the
 * operator check is beyond its reach.
 */
describe('PAYVOL_LAUNCH_AHEAD_OF_REPO waives content, never a mistake', () => {
  const dist = join(SITE, 'dist');

  /** Runs the real script, so a test cannot pass while the check is broken. */
  function gate(env: NodeJS.ProcessEnv = {}) {
    try {
      const stdout = execFileSync('node', ['scripts/assert-release-ready.mjs'], {
        cwd: SITE,
        encoding: 'utf8',
        stdio: 'pipe',
        env: { ...process.env, ...env },
      });
      return { failed: false, output: stdout };
    } catch (error) {
      const e = error as { stdout?: string; stderr?: string };
      return { failed: true, output: `${e.stdout ?? ''}${e.stderr ?? ''}` };
    }
  }

  it.skipIf(!existsSync(dist))('the flag is off by default, so the gate still refuses', () => {
    const { failed, output } = gate();
    if (RELEASE.packagesPublished && RELEASE.repositoryPublic) return;
    expect(failed, 'the gate passed with no flag set and an unbacked claim shipping').toBe(true);
    expect(output).toContain('RELEASE REFUSED');
  });

  it.skipIf(!existsSync(dist))(
    'with the flag, the same checks run and report rather than vanish',
    () => {
      const { failed, output } = gate({ PAYVOL_LAUNCH_AHEAD_OF_REPO: '1' });
      if (RELEASE.packagesPublished && RELEASE.repositoryPublic) return;
      expect(failed).toBe(false);
      /* The point of the design: waived is loud, not silent. */
      expect(output).toContain('PAYVOL_LAUNCH_AHEAD_OF_REPO=1 is set');
      expect(output).toContain('ADR-0105');
      expect(output).toContain('WAIVED');
      /* Every waived claim is named, so the record is in the build log. */
      if (!RELEASE.packagesPublished) expect(output).toContain('modules-available');
      if (!RELEASE.repositoryPublic) expect(output).toContain('open-source-claim');
    },
  );

  it('every check declares whether it is waivable, and one of them is not', () => {
    const script = readFileSync(join(SITE, 'scripts', 'assert-release-ready.mjs'), 'utf8');
    const waivable = [...script.matchAll(/waivable:\s*(true|false)/g)].map((m) => m[1]);
    expect(waivable.length, 'no checks declare waivability').toBeGreaterThan(3);
    expect(
      waivable,
      'every check is waivable, so the flag is an off switch rather than an exception',
    ).toContain('false');
  });

  it('the operator check is the one that is not waivable', () => {
    const script = readFileSync(join(SITE, 'scripts', 'assert-release-ready.mjs'), 'utf8');
    const block = /id: 'flag-contradicts-workspace',\s*\n\s*waivable: (true|false)/.exec(script);
    expect(block, 'the flag-vs-workspace check is gone or renamed').not.toBeNull();
    expect(block?.[1]).toBe('false');
  });
});

describe('the release check itself still refuses', () => {
  const dist = join(SITE, 'dist');

  it('every gated claim names a flag that exists', () => {
    expect(GATED_CLAIMS.length).toBeGreaterThan(0);
    for (const c of GATED_CLAIMS) expect(RELEASE).toHaveProperty(c.requires);
  });

  it.skipIf(!existsSync(dist))('refuses today, and names both reasons', () => {
    /* Runs the real script rather than reimplementing its logic, because a test
       that reimplements a check can pass while the check is broken. */
    let output = '';
    let failed = false;
    try {
      execFileSync('node', ['scripts/assert-release-ready.mjs'], {
        cwd: SITE,
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (error) {
      failed = true;
      const e = error as { stdout?: string; stderr?: string };
      output = `${e.stdout ?? ''}${e.stderr ?? ''}`;
    }

    if (RELEASE.packagesPublished && RELEASE.repositoryPublic) {
      /* Both flags are set, so only a module whose code is not released yet can
         stop it. The assertion adapts rather than pinning today's answer. */
      const ahead = MODULES.some((m) => {
        const [since, has] = [m.carrier?.since, versionOf(shippedIn(m)!.pkg)];
        return since !== undefined && since.localeCompare(has, 'en', { numeric: true }) > 0;
      });
      expect(failed).toBe(ahead);
      if (ahead) expect(output).toContain('module-ahead-of-package');
      return;
    }

    expect(failed, 'the release check did not refuse an unbacked claim').toBe(true);
    if (!RELEASE.packagesPublished) expect(output).toContain('packagesPublished is false');
    if (!RELEASE.repositoryPublic) expect(output).toContain('repositoryPublic is false');
  });
});
