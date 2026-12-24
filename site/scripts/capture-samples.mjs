/**
 * Run every documentation code sample against the PUBLISHED packages and
 * capture what they actually print.
 *
 * THE RULE THIS ENFORCES. A sample in a document is a claim about what the
 * software does, and the only honest way to make that claim is to run it. This
 * installs the four packages from the registry into a clean directory outside
 * the workspace, executes each sample there, and writes the real stdout into
 * `site/src/content/samples/*.json` beside the version it ran against and the
 * date it ran.
 *
 * WHY NOT THE WORKSPACE. A sample that runs against `packages/` proves what the
 * next release will do, not what a reader who typed `npm install @payvol/core`
 * gets today. Those differ exactly when it matters most, right after a release
 * and right before one. The registry is what the reader has.
 *
 * WHY CAPTURED RATHER THAN TYPED. Output written from what the code *should*
 * print is a second implementation of the library, maintained by hand, and it
 * drifts silently — which is how `52 conformance vectors` outlived the number
 * being true. `samples.test.ts` re-runs these and fails when reality moves.
 *
 *   node scripts/capture-samples.mjs          # capture into src/content/samples
 *   node scripts/capture-samples.mjs --check  # re-run and diff, change nothing
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SAMPLES = join(SITE, 'src', 'content', 'samples');
const SOURCES = join(SITE, 'scripts', 'doc-samples');
/** The files a reader downloads beside a sample, served by the site itself. */
const FILES = join(SITE, 'public', 'docs', 'files');
const PACKAGES = ['@payvol/core', '@payvol/qr', '@payvol/conformance', '@payvol/cli'];
const check = process.argv.includes('--check');

/** A clean project outside the workspace, holding only what npm resolves. */
function installRegistryPackages() {
  const dir = mkdtempSync(join(tmpdir(), 'payvol-samples-'));
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'payvol-doc-samples', private: true, type: 'module' }, null, 2),
  );
  execFileSync('npm', ['install', '--silent', ...PACKAGES], { cwd: dir, stdio: 'pipe' });
  const versions = {};
  for (const name of PACKAGES) {
    const manifest = JSON.parse(
      readFileSync(join(dir, 'node_modules', ...name.split('/'), 'package.json'), 'utf8'),
    );
    versions[name] = manifest.version;
  }
  return { dir, versions };
}

const { dir, versions } = installRegistryPackages();
const distinct = [...new Set(Object.values(versions))];
if (distinct.length !== 1) {
  // Samples cite one version. Four packages at three versions cannot be cited.
  rmSync(dir, { recursive: true, force: true });
  throw new Error(`registry versions disagree: ${JSON.stringify(versions)}`);
}
for (const file of readdirSync(FILES)) copyFileSync(join(FILES, file), join(dir, file));
const version = distinct[0];
const capturedAt = new Date().toISOString().slice(0, 10);

mkdirSync(SAMPLES, { recursive: true });
const drift = [];
let count = 0;

for (const file of readdirSync(SOURCES)
  .filter((f) => f.endsWith('.mjs'))
  .sort()) {
  const id = file.replace(/\.mjs$/, '');
  const source = readFileSync(join(SOURCES, file), 'utf8');
  writeFileSync(join(dir, file), source);

  let stdout;
  try {
    stdout = execFileSync(process.execPath, [file], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 120_000,
    });
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error(
      `sample ${id} failed against ${version}:\n${error.stdout ?? ''}${error.stderr ?? ''}`,
    );
  }

  const record = {
    id,
    /* The reader's question is "what did this print", so the code and the output
       are stored together and the page renders both from one file. */
    code: source.trimEnd(),
    output: stdout.trimEnd(),
    version,
    capturedAt,
    packages: versions,
  };

  const target = join(SAMPLES, `${id}.json`);
  const next = `${JSON.stringify(record, null, 2)}\n`;
  if (check) {
    let previous = '';
    try {
      previous = readFileSync(target, 'utf8');
    } catch {
      drift.push(`${id}: no captured output committed`);
      continue;
    }
    const before = JSON.parse(previous);
    if (before.output !== record.output) drift.push(`${id}: output changed against ${version}`);
    if (before.code !== record.code) drift.push(`${id}: sample source changed since capture`);
  } else {
    writeFileSync(target, next);
  }
  count += 1;
}

rmSync(dir, { recursive: true, force: true });

if (check) {
  console.log(`capture-samples --check: ${count} sample(s) re-run against ${version}`);
  if (drift.length > 0) {
    console.error(`\n  ${drift.length} sample(s) no longer match what is committed:`);
    for (const d of drift) console.error(`    ${d}`);
    console.error('\n  Re-run without --check to capture, and read the diff before committing.');
    process.exit(1);
  }
  console.log('  every committed output still matches a real run.');
} else {
  console.log(`capture-samples: captured ${count} sample(s) from ${version} on ${capturedAt}`);
}
