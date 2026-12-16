/**
 * The wallet survives a refresh, and this is what stops that silently reverting.
 *
 * WHAT WAS WRONG. We use `@partylayer/session` — not directly; it is a dependency
 * of `@partylayer/react@3.0.0` and the kit builds a session store from it. What we
 * never did was give it anywhere to write. Its own default, in its own words, is
 * "in-memory storage (no DOM access). Inject a `localStorage`-backed adapter from
 * the browser framework layer." We injected nothing, so the store lived in a
 * JavaScript object and every reload discarded it.
 *
 * HOW IT WAS PROVED, and it is not this file. A probe injected into the page head
 * before any app script ran, wrapping `Storage.prototype`, showed the difference
 * end to end:
 *
 *   without `sessionOptions`   no session key is ever read — NONE
 *   with it                    `get:partylayer.session.connected` on boot
 *
 * That is the real evidence and it lives in ADR-0103, because a browser probe is
 * not something a unit suite should pay for on every run.
 *
 * WHAT THIS FILE IS FOR. A source assertion is weaker, and it is the right weight
 * for the failure it guards: not "does persistence work" — that was measured —
 * but "did somebody delete the two lines that turn it on". Those are different
 * questions, and only the second can regress quietly.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const source = readFileSync(join(SRC, 'components', 'app', 'AppConnect.tsx'), 'utf8');

/* Comments explain the wiring at length; a mention is not a wiring. */
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the session is given somewhere to persist', () => {
  it('passes sessionOptions to the kit at all', () => {
    expect(
      code,
      'PartyLayerKit was mounted without sessionOptions, so `@partylayer/session` falls back to ' +
        'in-memory storage and the wallet drops on every refresh.',
    ).toContain('sessionOptions');
  });

  it('gives it a localStorage-backed adapter, not the in-memory default', () => {
    expect(code).toContain('createLocalStorage()');
    expect(code, 'the adapter must come from the kit, not be hand-rolled').toMatch(
      /import\s*\{[^}]*createLocalStorage[^}]*\}\s*from\s*'@partylayer\/react'/s,
    );
  });

  it('persists the full snapshot, not the legacy marker', () => {
    /* `persistSnapshot: false` is the package default and writes a bare `'1'`.
       That records THAT somebody connected and not WHO, so a restore has no
       party to come back to. */
    expect(code).toMatch(/persistSnapshot:\s*true/);
  });

  it('the source still mounts exactly one kit, so there is one session to persist', () => {
    /* Two providers would mean two stores writing the same key, which is the
       defect the single-root portal arrangement exists to prevent. */
    expect((code.match(/<PartyLayerKit/g) ?? []).length).toBe(1);
  });
});
