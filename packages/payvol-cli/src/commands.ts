/**
 * `payvol` CLI commands: thin wrappers over `@payvol/core` and the
 * `@payvol/conformance` runner. Each command is a pure function of its
 * arguments + stdin and returns a {@link CommandResult}; all process/stdin/exit
 * glue lives in `index.ts` so the commands stay unit-testable.
 *
 * @packageDocumentation
 */

import { createRequire } from 'node:module';

import { formatSummary } from '@payvol/conformance';
import { runBundledVectors } from '@payvol/conformance/node';
import { PayvolError, decode, encode, sha256, toCanonical, validate } from '@payvol/core';

/** Result of a CLI command: text to print plus a process exit code. */
export interface CommandResult {
  stdout: string;
  exitCode: number;
}

export const HELP = `payvol: build, read and check Canton payment requests

Usage:
  payvol encode [--json '<payvol-json>'] [--recipient R --instrument I --amount A ...]
  payvol decode <canton-uri>
  payvol inspect <canton-uri | payvol-json>
  payvol conformance [--level L1|L2|L3]
  payvol --help | --version

Commands:
  encode       Build a canton: URI from a Payvol JSON object (--json/stdin) or from
               --field flags (--type, --recipient, --instrument, --amount,
               --reason, --reference, --expiry, --dueDate, --label, --message,
               --url, --domains, --signer, --signature).
  decode       Parse a canton: URI to its Payvol JSON object.
  inspect      Validate a Payvol (URI or JSON) and print validity + canonical JSON
               + sha256. Exit code is non-zero when the Payvol is invalid.
  conformance  Run the bundled conformance vectors.

A party id is name::fingerprint, where the fingerprint is 68 hex characters
beginning 1220. An instrument is admin/id, where admin is the party id of the
registry that issues it: on Canton DevNet, Canton Coin is
DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a/Amulet.
A request that validates is well formed; it is settleable only when the party
and the registry admin are real ids on the network you are paying on.

Input may also be piped on stdin where an argument is omitted.`;

const FLAG_FIELDS = [
  'recipient',
  'instrument',
  'amount',
  'reason',
  'reference',
  'expiry',
  'dueDate',
  'label',
  'message',
  'url',
  'signer',
  'signature',
] as const;

interface ParsedArgs {
  positionals: string[];
  flags: Map<string, string>;
}

function parseArgs(args: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === undefined) continue;
    if (arg.startsWith('--')) {
      const body = arg.slice(2);
      const eq = body.indexOf('=');
      if (eq !== -1) {
        flags.set(body.slice(0, eq), body.slice(eq + 1));
        continue;
      }
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags.set(body, next);
        i++;
      } else {
        flags.set(body, '');
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

const ok = (stdout: string): CommandResult => ({ stdout, exitCode: 0 });
const fail = (message: string): CommandResult => ({ stdout: `error: ${message}`, exitCode: 1 });

function failFromError(error: unknown): CommandResult {
  if (error instanceof PayvolError) return fail(`${error.code}: ${error.message}`);
  return fail(error instanceof Error ? error.message : String(error));
}

/**
 * The flags each command accepts. Anything else is a mistake, not an extra.
 *
 * WHY THIS EXISTS (F15). `parseArgs` collected every `--flag` it saw and
 * `buildFromFlags` read only the ones it recognised, so `--ammount 100` was
 * parsed, ignored, and the command exited 0 having built a request with no
 * amount at all. Every field here is optional in the profile, so a typo does not
 * fail validation: it silently produces a valid request for the wrong thing,
 * which is the worst available outcome for a payment tool.
 */
const ALLOWED_FLAGS: Record<string, readonly string[]> = {
  encode: [...FLAG_FIELDS, 'type', 'domains', 'json'],
  decode: [],
  inspect: [],
  conformance: ['level'],
};

/** Levenshtein distance, used only to suggest a near miss. */
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, () =>
    Array<number>(b.length + 1).fill(0),
  );
  for (let i = 0; i <= a.length; i++) d[i]![0] = i;
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
    }
  }
  return d[a.length]![b.length]!;
}

/**
 * Refuse a flag the command does not define, naming the closest one it does.
 *
 * Returns a failing {@link CommandResult}, or `undefined` when every flag is
 * recognised.
 */
function rejectUnknownFlags(
  command: string,
  flags: Map<string, string>,
): CommandResult | undefined {
  const allowed = ALLOWED_FLAGS[command] ?? [];
  for (const name of flags.keys()) {
    if (allowed.includes(name)) continue;
    const near = allowed
      .map((candidate) => ({ candidate, distance: editDistance(name, candidate) }))
      .filter((x) => x.distance <= Math.max(2, Math.floor(name.length / 3)))
      .sort((a, b) => a.distance - b.distance)[0];
    const hint = near === undefined ? '' : `. Did you mean --${near.candidate}?`;
    return fail(`${command}: unknown flag --${name}${hint}`);
  }
  return undefined;
}

function buildFromFlags(flags: Map<string, string>): Record<string, unknown> {
  const type = flags.get('type') ?? (flags.has('url') ? 'transaction' : 'transfer');
  const object: Record<string, unknown> = { version: '0.1', type };
  for (const field of FLAG_FIELDS) {
    const value = flags.get(field);
    if (value !== undefined) object[field] = value;
  }
  const domains = flags.get('domains');
  if (domains !== undefined) object.domains = domains.split(',');
  return object;
}

function cmdEncode(args: string[], stdin: string): CommandResult {
  const { flags } = parseArgs(args);
  const unknown = rejectUnknownFlags('encode', flags);
  if (unknown !== undefined) return unknown;
  const trimmedStdin = stdin.trim();
  const jsonText = flags.get('json') ?? (trimmedStdin.startsWith('{') ? trimmedStdin : undefined);

  let raw: unknown;
  if (jsonText !== undefined) {
    try {
      raw = JSON.parse(jsonText);
    } catch {
      return fail('encode: input is not valid JSON');
    }
  } else {
    raw = buildFromFlags(flags);
  }

  const result = validate(raw);
  if (!result.valid) {
    return fail(`encode: invalid Payvol: ${result.code} (${result.message})`);
  }
  try {
    return ok(encode(result.payvol));
  } catch (error) {
    return failFromError(error);
  }
}

function cmdDecode(args: string[], stdin: string): CommandResult {
  const { positionals, flags } = parseArgs(args);
  const unknown = rejectUnknownFlags('decode', flags);
  if (unknown !== undefined) return unknown;
  const uri = (positionals[0] ?? stdin).trim();
  if (uri === '') return fail('decode: expected a canton: URI argument or stdin');
  try {
    return ok(JSON.stringify(decode(uri), null, 2));
  } catch (error) {
    return failFromError(error);
  }
}

function cmdInspect(args: string[], stdin: string): CommandResult {
  const { positionals, flags } = parseArgs(args);
  const unknown = rejectUnknownFlags('inspect', flags);
  if (unknown !== undefined) return unknown;
  const raw = (positionals[0] ?? stdin).trim();
  if (raw === '') return fail('inspect: expected a Payvol URI or JSON argument or stdin');

  let subject: unknown;
  if (/^(canton:|web\+canton:)/i.test(raw)) {
    subject = raw;
  } else {
    try {
      subject = JSON.parse(raw);
    } catch {
      return {
        stdout: JSON.stringify(
          { valid: false, code: 'MALFORMED', message: 'input is neither a canton: URI nor JSON' },
          null,
          2,
        ),
        exitCode: 1,
      };
    }
  }

  const result = validate(subject);
  if (!result.valid) {
    return {
      stdout: JSON.stringify({ valid: false, code: result.code, message: result.message }, null, 2),
      exitCode: 1,
    };
  }
  const canonical = toCanonical(result.payvol);
  /*
   * `warnings` AND `signatureVerified` CROSS (F13).
   *
   * This copied four fields and dropped the two that say what `valid: true`
   * does NOT mean. `validate()` distinguishes three things: structural validity,
   * payability, and whether a signature was checked. Printing only the first
   * told a CLI user that a request carrying two payability warnings and an
   * unverified signature was simply valid, which is the reading the core API
   * goes out of its way to prevent. `signatureVerified: 'not-checked'` in
   * particular is not a pass.
   *
   * Always present, never conditional: a field that disappears when it is empty
   * cannot be relied on by whatever is parsing this JSON.
   */
  return ok(
    JSON.stringify(
      {
        valid: true,
        payvol: result.payvol,
        canonical,
        sha256: sha256(canonical),
        signatureVerified: result.signatureVerified,
        warnings: result.warnings,
      },
      null,
      2,
    ),
  );
}

function cmdConformance(args: string[]): CommandResult {
  const { flags } = parseArgs(args);
  const unknown = rejectUnknownFlags('conformance', flags);
  if (unknown !== undefined) return unknown;
  const level = flags.get('level');
  if (level !== undefined && level !== 'L1' && level !== 'L2' && level !== 'L3') {
    return fail(`conformance: unknown level "${level}" (expected L1, L2, or L3)`);
  }
  const summary = runBundledVectors(level === undefined ? undefined : { level });
  return { stdout: formatSummary(summary), exitCode: summary.ok ? 0 : 1 };
}

/**
 * The published version, read from this package's own manifest.
 *
 * NOT A TYPED LITERAL. A version string in source is correct until the next
 * release and silently wrong afterwards, which is the shape this repository
 * removes wherever it finds it. `createRequire` rather than a JSON import so
 * the build needs no `resolveJsonModule`, and the CLI is Node-only anyway.
 */
function version(): string {
  try {
    const require = createRequire(import.meta.url);
    const manifest = require('../package.json') as { version?: string };
    return manifest.version ?? 'unknown';
  } catch {
    /* Packed layouts differ; a CLI that crashes on --version is worse than one
       that admits it cannot tell. */
    return 'unknown';
  }
}

/** Dispatch a parsed argv (without the node/script prefix) to a command. */
export function run(argv: string[], stdin = ''): CommandResult {
  /*
   * `run()` RETURNS A RESULT. IT DOES NOT THROW (A06).
   *
   * `run(['inspect', json])` on a payload whose `message` was a lone surrogate
   * threw straight out of this function: `validate()` said valid and the next
   * line, `toCanonical()`, refused. The declared return type is
   * `CommandResult`, so everything embedding this — the `payvol` binary, a
   * script, a server — had no failure to report, only a stack.
   *
   * That particular input is refused at the validator now, which is where it
   * belonged. This is the contract, and the contract is the wider fix: the
   * commands call a library whose job is to refuse things, and a refusal must
   * arrive as an exit code and a message, whichever call produced it. The same
   * reasoning as N05, one level up.
   */
  try {
    return dispatch(argv, stdin);
  } catch (error) {
    return failFromError(error);
  }
}

function dispatch(argv: string[], stdin: string): CommandResult {
  const [command, ...rest] = argv;
  switch (command) {
    case 'encode':
      return cmdEncode(rest, stdin);
    case 'decode':
      return cmdDecode(rest, stdin);
    case 'inspect':
      return cmdInspect(rest, stdin);
    case 'conformance':
      return cmdConformance(rest);
    case 'help':
    case '--help':
    case '-h':
      return ok(HELP);
    case 'version':
    case '--version':
    case '-v':
      return ok(`payvol ${version()}`);
    case undefined:
      return { stdout: HELP, exitCode: 1 };
    default:
      return { stdout: `error: unknown command "${command}"\n\n${HELP}`, exitCode: 1 };
  }
}
