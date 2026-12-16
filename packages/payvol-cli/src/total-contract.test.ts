/**
 * `run()` returns a result. It does not throw (A06).
 *
 * `run(['inspect', json])` handed a payload whose `message` was a lone
 * surrogate: `validate()` said valid, and the next line, `toCanonical()`,
 * threw `PayvolError/MALFORMED` straight out of `run()`. The declared return
 * type is `CommandResult`, so anything embedding this — a script, a server, the
 * `payvol` binary itself — had no failure to report, only a stack.
 *
 * The particular input is fixed at the validator (A06). The CONTRACT is fixed
 * here: whatever a command hands the library, and whatever the library decides
 * about it, the caller gets a `CommandResult`. This is tested over every
 * command rather than over `inspect`, because `inspect` is where the review
 * happened to look.
 */
import { describe, expect, it } from 'vitest';

import { run } from './commands';

/** Inputs chosen to be accepted far enough to reach a library call. */
const HOSTILE: [string, string[]][] = [
  [
    'inspect, lone high surrogate in message',
    [
      'inspect',
      '{"version":"0.1","type":"transfer","recipient":"payee::1220aabbcc","instrument":"coin-xyz","amount":"125.00","message":"\ud800"}',
    ],
  ],
  [
    'inspect, lone low surrogate in message',
    [
      'inspect',
      '{"version":"0.1","type":"transfer","recipient":"payee::1220aabbcc","instrument":"coin-xyz","amount":"125.00","message":"\udc00"}',
    ],
  ],
  [
    'inspect, surrogate in a transaction url',
    ['inspect', '{"version":"0.1","type":"transaction","url":"https://pay.example.com/\ud800"}'],
  ],
  [
    'inspect, DEL in a transaction url',
    ['inspect', '{"version":"0.1","type":"transaction","url":"https://pay.example.com/a\u007fb"}'],
  ],
  [
    'inspect, a bare canton URI with a surrogate',
    ['inspect', 'canton:payee%3A%3A1220aabbcc?instrument=x&amount=1&message=\ud800'],
  ],
  [
    'decode, a surrogate in the URI',
    ['decode', 'canton:payee%3A%3A1220aabbcc?instrument=x&amount=1&message=\ud800'],
  ],
  [
    'encode, a surrogate in a flag',
    [
      'encode',
      '--recipient',
      'payee::1220aabbcc',
      '--instrument',
      'x',
      '--amount',
      '1',
      '--message',
      '\ud800',
    ],
  ],
  ['inspect, JSON null', ['inspect', 'null']],
  ['inspect, JSON array', ['inspect', '[]']],
  ['inspect, JSON number', ['inspect', '42']],
  ['inspect, empty object', ['inspect', '{}']],
  ['decode, not a URI at all', ['decode', 'nonsense']],
  ['encode, no flags', ['encode']],
];

describe('every command returns a CommandResult', () => {
  it.each(HOSTILE)('%s', (_label, argv) => {
    let result: ReturnType<typeof run> | undefined;
    expect(() => {
      result = run(argv);
    }).not.toThrow();
    expect(result).toMatchObject({ stdout: expect.any(String), exitCode: expect.any(Number) });
    expect(result!.stdout.length).toBeGreaterThan(0);
    // Every input above is one the library must refuse, so a zero exit here
    // would mean the CLI reported success for something it could not handle.
    expect(result!.exitCode).toBe(1);
  });

  it('a forward-compatible unknown key is still accepted, not swept up by this', () => {
    // SPEC.md §5.1: unknown keys are ignored. The rule under test is "returns a
    // result", not "refuses more".
    const result = run([
      'inspect',
      '{"version":"0.1","type":"transfer","recipient":"payee::1220aabbcc",' +
        '"instrument":"coin-xyz","amount":"125.00","somethingFromLater":{"a":[1,2]}}',
    ]);
    expect(result.exitCode).toBe(0);
  });
});

describe('the refusal says what was wrong', () => {
  it('a lone surrogate is named, not merely rejected', () => {
    const result = run([
      'inspect',
      '{"version":"0.1","type":"transfer","recipient":"payee::1220aabbcc","instrument":"coin-xyz","amount":"125.00","message":"\ud800"}',
    ]);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toMatch(/surrogate/i);
  });

  it('the failure is machine-readable JSON, like every other inspect failure', () => {
    const result = run([
      'inspect',
      '{"version":"0.1","type":"transfer","recipient":"payee::1220aabbcc","instrument":"coin-xyz","amount":"125.00","message":"\ud800"}',
    ]);
    const parsed = JSON.parse(result.stdout) as { valid: boolean; code: string; message: string };
    expect(parsed.valid).toBe(false);
    expect(parsed.code).toBe('MALFORMED');
    expect(parsed.message).toMatch(/surrogate/i);
  });
});

describe('valid input is unaffected', () => {
  it('inspect still reports a well-formed request', () => {
    const result = run([
      'inspect',
      '{"version":"0.1","type":"transfer","recipient":"payee::1220aabbcc","instrument":"coin-xyz","amount":"125.00","message":"İstanbul 😀"}',
    ]);
    expect(result.exitCode).toBe(0);
    const parsed = JSON.parse(result.stdout) as { valid: boolean; signatureVerified: string };
    expect(parsed.valid).toBe(true);
    expect(parsed.signatureVerified).toBe('absent');
  });
});
