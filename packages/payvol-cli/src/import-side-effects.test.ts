/**
 * Importing the package must not run the CLI (audit F14).
 *
 * IN A SUBPROCESS, because that is the only place the bug was visible. The
 * defect was `void main()` at module top level calling `process.exit(1)`, so an
 * importing program died before its next statement. A test running inside
 * vitest cannot observe that: it would take the whole test process with it.
 *
 * Runs against `dist/`, not `src/`, because the shipped entry point is what a
 * consumer imports and the manifest's `bin` and `exports` both point at it.
 * Skipped rather than failed when `dist/` is absent, so a source checkout
 * without a build is not a red suite.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js');
const built = existsSync(DIST);

describe.skipIf(!built)('importing @payvol/cli', () => {
  it('does not end the importing process', () => {
    const out = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { run } from ${JSON.stringify(DIST)};
         console.log('AFTER_IMPORT', run(['--version']).stdout.trim());`,
      ],
      { encoding: 'utf8', timeout: 10_000 },
    );
    expect(out).toContain('AFTER_IMPORT');
    expect(out).toContain('payvol ');
  });

  it('still runs as a command when executed directly', () => {
    const out = execFileSync(process.execPath, [DIST, '--version'], {
      encoding: 'utf8',
      timeout: 10_000,
    });
    // The direct-execution guard must not have disabled the executable, which
    // is the failure mode of fixing F14 by simply deleting the call.
    expect(out.trim()).toMatch(/^payvol \d+\.\d+\.\d+$/);
  });
});
