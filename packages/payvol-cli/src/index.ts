#!/usr/bin/env node
/**
 * `@payvol/cli`: the `payvol` command-line entry point, and the programmatic
 * `run` the manifest advertises. A thin wrapper over `@payvol/core`
 * (encode/decode/inspect) and `@payvol/conformance` (the conformance runner).
 * Command logic lives in `commands.ts`; this file only does process glue
 * (argv, stdin, exit codes).
 *
 * IMPORTING THIS RUNS NOTHING (audit F14). `void main()` used to be called
 * unconditionally, so `import { run } from '@payvol/cli'` printed the help text
 * and killed the importing process at `process.exit(1)` before its next line.
 * The programmatic API the manifest and the `.d.ts` advertise could not be used.
 *
 * The guard at the bottom is a direct-execution check rather than a separate
 * bin file. Both were available; this one keeps `dist/index.js` runnable as the
 * executable, which is what the `bin` entry, every published install and any
 * script invoking it by path already depend on.
 *
 * @packageDocumentation
 */

import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { run } from './commands';

export { run, HELP, type CommandResult } from './commands';

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const command = argv[0];
  const rest = argv.slice(1);
  const hasPositional = rest.some((arg) => !arg.startsWith('--'));
  const hasJsonFlag = rest.some((arg) => arg === '--json' || arg.startsWith('--json='));

  // Read stdin only when a command expects input that wasn't supplied as an
  // argument/flag, and only when stdin is actually piped — never block a TTY.
  let stdin = '';
  if (!process.stdin.isTTY) {
    const wantsStdin =
      ((command === 'decode' || command === 'inspect') && !hasPositional) ||
      (command === 'encode' && !hasJsonFlag && rest.length === 0);
    if (wantsStdin) stdin = await readStdin();
  }

  const result = run(argv, stdin);
  process.stdout.write(result.stdout.endsWith('\n') ? result.stdout : `${result.stdout}\n`);
  process.exit(result.exitCode);
}

/**
 * Was this file executed, or imported?
 *
 * `realpathSync` matters: the `bin` install is a symlink at
 * `node_modules/.bin/payvol`, so the raw `argv[1]` is the link and never equals
 * this module's own URL. Resolving it is what makes the installed executable
 * still run.
 */
function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isDirectRun()) void main();
