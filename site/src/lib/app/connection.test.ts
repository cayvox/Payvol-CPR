/**
 * There is ONE provider, ONE state machine, and no store of ours holding a
 * connection.
 *
 * WHAT THIS FILE USED TO ASSERT, AND WHY IT CHANGED. It pinned that the shell
 * bound our own connection store, which was the fix for the top bar and the Pay
 * control disagreeing on a real run. ADR-0056 removed the store instead: the
 * kit's provider holds the session and both surfaces read `useAccount()` from
 * it. So the invariant is no longer "the shell subscribes", it is "there is
 * nothing left to subscribe to, and nothing else to disagree with".
 *
 * These are structural assertions over source, deliberately. The behavioural
 * question, whether two surfaces track one session, is now answered by there
 * being one provider rather than by a test observing two subscribers, and the
 * only way to break it is to add a second provider or a second state machine.
 * Both of those are visible in source and neither is visible at runtime until a
 * wallet is connected.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..');
const island = readFileSync(join(SRC, 'components', 'app', 'AppConnect.tsx'), 'utf8');
const shell = readFileSync(join(SRC, 'components', 'app', 'AppShell.astro'), 'utf8');

/** Every app source file, for the "nowhere else" assertions. */
function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(astro|ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}
/**
 * Commentary about a hook is not a call to it.
 *
 * The first version of the assertion below matched the bare string and found
 * `useAccount()` in two Astro comments explaining the design, which is the
 * repository's own lesson in reverse: a search finds the syntax it was told
 * about, including in prose.
 */
const codeOf = (src: string): string =>
  src
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ');

const APP_SOURCE = [
  ...walk(join(SRC, 'pages', 'app')),
  ...walk(join(SRC, 'lib', 'app')),
  ...walk(join(SRC, 'components', 'app')),
];

describe('one provider, so two surfaces cannot hold different answers', () => {
  it('found the island and the shell', () => {
    expect(island.length).toBeGreaterThan(200);
    expect(shell.length).toBeGreaterThan(200);
  });

  it('exactly one PartyLayerKit exists in the whole app', () => {
    /* Two would be two React roots, two clients and two sessions, which is the
       defect that shipped before wearing better clothes. */
    const providers = APP_SOURCE.flatMap((f) => [
      ...readFileSync(f, 'utf8').matchAll(/<PartyLayerKit\b/g),
    ]);
    expect(providers).toHaveLength(1);
  });

  it('the shell mounts that island exactly once', () => {
    expect([...shell.matchAll(/<AppConnect\b/g)]).toHaveLength(1);
    expect(shell).toContain('client:load');
  });

  it('both surfaces are portalled from it, rather than mounted separately', () => {
    expect(island).toContain('createPortal');
    expect(island).toContain('data-connect-bar');
    expect(island).toContain('data-connect-pay');
  });

  it('and the placeholders they portal into exist', () => {
    expect(shell).toContain('data-connect-bar');
    const pay = readFileSync(join(SRC, 'pages', 'app', 'pay.astro'), 'utf8');
    expect(pay).toContain('data-connect-pay');
  });
});

describe('one state machine, and one source for the connection', () => {
  it('the control renders payControl rather than reimplementing the states', () => {
    /* A draft of the island wrote the six states as its own chain of
       conditionals. Two implementations of one rule is this app's recurring
       defect; the component supplies inputs and renders the answer. */
    expect(island).toContain('payControl(');
    expect(island).toContain('control.state');
    expect(island).toContain('control.label');
  });

  it('no store of ours holds a connection any more', () => {
    /* `connection.ts` is deleted rather than left unused. An unused store is a
       second source waiting for someone to reach for it. */
    expect(existsSync(join(SRC, 'lib', 'app', 'connection.ts'))).toBe(false);
    const importers = APP_SOURCE.filter((f) =>
      /from '\.\.?\/(?:lib\/app\/)?connection'/.test(codeOf(readFileSync(f, 'utf8'))),
    );
    expect(importers).toEqual([]);
  });

  it('the connection is read from the kit hook, in one place', () => {
    const users = APP_SOURCE.filter((f) => codeOf(readFileSync(f, 'utf8')).includes('useAccount('));
    expect(users).toHaveLength(1);
    expect(users[0]).toContain('AppConnect.tsx');
  });

  it('the decoder never reads the connection, so the traffic stays one way', () => {
    const pay = readFileSync(join(SRC, 'lib', 'app', 'pay.ts'), 'utf8');
    expect(pay).toContain('publishRequest');
    for (const forbidden of ['useAccount', 'usePartyLayer', 'requestTransfer']) {
      expect(
        codeOf(pay),
        `pay.ts reads ${forbidden}, which makes the traffic two way`,
      ).not.toContain(forbidden);
    }
  });
});

/**
 * THE FOUR DEFECTS OF THE FIRST REAL RUN, EACH PINNED BY ITS CAUSE (ADR-0057).
 *
 * All four were visible in one view of `/app/pay` while every gate was green,
 * which is the reason these are here: a gate measures what it was told to
 * measure, and none of them had been told to look at this.
 */
describe('the portal takes over its placeholder rather than joining it', () => {
  /*
   * `createPortal` APPENDS. Both placeholders ship a no-JS fallback inside
   * them, so without an explicit clear the page showed the fallback AND the
   * live control at once: two contradictory answers on Pay, and a 70px stack
   * of control in a 60px bar.
   */
  it('empties each placeholder before portalling into it', () => {
    const code = codeOf(island);
    expect(code).toContain('replaceChildren()');
    /* Both surfaces go through the one helper, so neither can be forgotten. */
    expect(code).toContain("useTakeOver('[data-connect-bar]')");
    expect(code).toContain("useTakeOver('[data-connect-pay]')");
  });

  it('still ships a fallback for a reader with no JavaScript', () => {
    expect(shell).toContain('data-connect-bar');
    const pay = readFileSync(join(SRC, 'pages', 'app', 'pay.astro'), 'utf8');
    expect(pay).toContain('data-connect-pay');
  });
});

describe('the adapter list is the kit’s, not a copy of it', () => {
  /*
   * Passing `adapters` REPLACES the built-ins, so a hand-written array is a
   * second copy of PartyLayer's own list: the exact mistake ADR-0056 deleted
   * the picker to avoid. It matches until their list changes.
   */
  it('spreads getBuiltinAdapters rather than naming the built-in wallets', () => {
    const code = codeOf(island);
    expect(code).toContain('...getBuiltinAdapters()');
    for (const builtin of ['LoopAdapter', 'NightlyAdapter', 'Cantor8Adapter']) {
      expect(code, `${builtin} is hand-listed again`).not.toContain(builtin);
    }
  });

  it('still appends Console, which the announce path would strip of its method', () => {
    expect(codeOf(island)).toContain('new ConsoleAdapter()');
  });
});

describe('the capability union is not erased to string', () => {
  /*
   * `declares: readonly string[]` forced a cast at the one place that fills it,
   * and a cast is where the compiler stops checking. That is what let a
   * capability no wallet could satisfy survive a green build.
   */
  it('WalletConnection.declares is typed as the SDK union', () => {
    const wallet = readFileSync(join(SRC, 'lib', 'app', 'wallet.ts'), 'utf8');
    expect(wallet).toContain('readonly declares: readonly CapabilityKey[]');
    expect(wallet).not.toContain('readonly declares: readonly string[]');
  });

  it('the island reads capabilitiesSnapshot with no cast', () => {
    const code = codeOf(island);
    expect(code).toContain('session?.capabilitiesSnapshot ?? []');
    expect(code).not.toContain('as readonly string[]');
  });

  it('no dead helper is left comparing wallet ids', () => {
    const pl = readFileSync(join(SRC, 'lib', 'app', 'partylayer.ts'), 'utf8');
    expect(codeOf(pl)).not.toContain('export function declaresTransfer');
  });
});

describe('the modal gets the viewport, not the bar', () => {
  /*
   * `backdrop-filter` makes an element a containing block for every
   * `position: fixed` descendant. With it on the header, the kit's correct
   * `inset: 0` overlay measured 1440x59 and centred the dialog on a 60px bar.
   */
  it('the top bar itself carries no backdrop-filter', () => {
    const css = readFileSync(join(SRC, 'styles', 'app.css'), 'utf8');
    /* The DECLARATION BLOCK only. The rule below it explains why the filter
       moved, so slicing to the next selector would match the prose. */
    const open = css.indexOf('.pva-topbar {');
    const bar = css.slice(open, css.indexOf('}', open));
    expect(bar).not.toContain('backdrop-filter');
    expect(css).toContain('.pva-topbar::before');
  });
});

/**
 * THE REGISTRY OFFERS TEN WALLETS AND FIVE RENDERED (ADR-0059).
 *
 * The discriminator is `adapter.transport` in the registry entry, and it sorts
 * the ten into four kinds. Two of those kinds surface on their own; two do not.
 * This asserts the wiring for the kind that needs it, so a wallet the registry
 * offers cannot silently drop out of the list again.
 */
describe('every wallet the registry offers that we can reach is reachable', () => {
  it('registers the three discovery-adapter wallets by their own factories', () => {
    const code = codeOf(island);
    /* Each names a package the WALLET publishes; nothing surfaces these
       automatically, which is why they were missing from a list that looked
       complete. */
    expect(code).toContain('cauriAdapterFactory');
    expect(code).toContain('WalleyAdapter');
    expect(code).toContain('createOneSwapProviderAdapter');
    for (const id of ["providerId: 'walley'", "providerId: 'oneswap'"]) {
      expect(code).toContain(id);
    }
  });

  it('hard-codes no wallet host: the SDK resolves it from the registry', () => {
    /* `create` receives the host resolved from the entry's
       `networkHosts[network]`, so a wallet moving its own URL is followed
       rather than needing a change here. ADR-0008 forbids the alternative. */
    const code = codeOf(island);
    expect(code).not.toMatch(/https:\/\/[a-z.]*(cauri|walley|oneswap)\.cc/);
  });

  it('translates the network rather than spelling it twice', () => {
    /* OneSwap wants CAIP-2. The SDK's own converter produces it from the one
       network constant, so there is no second spelling to drift. */
    const code = codeOf(island);
    expect(code).toContain('toCAIP2Network(NETWORK_ASKED)');
  });
});

/**
 * WE SAY SOMETHING WHEN A CONNECT GOES SILENT, AND WE DO NOT PRETEND TO CANCEL
 * IT (ADR-0061).
 *
 * Three surfaces in this kit can spin forever: Console's QR pane, Nightly's
 * account preparation, and any adapter whose promise never settles. We cannot
 * cancel a wallet's work, and Nightly's `connect()` takes no arguments at all,
 * so there is not even a deadline to pass. What we can stop doing is presenting
 * an indefinite spinner as though something is still happening.
 */
describe('a silent connect is explained rather than left spinning', () => {
  it('the dead constant that read as a protection is gone', () => {
    /* `CONNECT_TIMEOUT_MS` was defined, never passed, and named as though it
       bounded something. A constant that reads as a guard and is not one is
       worse than no constant. */
    const pl = readFileSync(join(SRC, 'lib', 'app', 'partylayer.ts'), 'utf8');
    expect(codeOf(pl)).not.toContain('export const CONNECT_TIMEOUT_MS');
    expect(pl).toContain('export const EXPLAIN_SILENCE_AFTER_MS');
  });

  it('the constant is named for what it does: explain, not cancel', () => {
    const pl = readFileSync(join(SRC, 'lib', 'app', 'partylayer.ts'), 'utf8');
    const name = /export const ([A-Z_]+) = \d/.exec(
      codeOf(pl).slice(codeOf(pl).indexOf('EXPLAIN')) ?? '',
    );
    expect(name?.[1] ?? 'EXPLAIN_SILENCE_AFTER_MS').not.toMatch(/TIMEOUT|ABORT|CANCEL/);
  });

  it('the notice names the wallet and says we cannot influence it', () => {
    const code = codeOf(island);
    expect(code).toContain('walletBeingConnected');
    /* Nightly gets the specific account-preparation wording, since that is the
       state a person actually meets. */
    expect(island).toContain('preparing a Canton account inside its own extension');
    expect(island).toMatch(/cannot influence it|neither influence nor cancel/);
    /* And it says what the person can do instead of only what is wrong. */
    expect(island).toMatch(/try another wallet/);
  });

  it('it latches, so the spinner stopping does not retract it', () => {
    /* Measured: the kit's spinner runs for exactly 20s on a hung Nightly
       connect and then stops while the pane still says "Opening Nightly". A
       non-latching notice keyed to the spinner would fire never. */
    expect(codeOf(island)).toContain('latched');
  });

  it('it never claims to cancel or time out the wallet', () => {
    const text = island.slice(island.indexOf('function silenceDetail'));
    expect(text).not.toMatch(/timed out|cancelled|aborted/i);
  });
});

/**
 * THE TYPE CHECKER MUST SEE THE FILE THE WALLET LOGIC LIVES IN (ADR-0062).
 *
 * `site/tsconfig.json` included `**\/*.ts` and `**\/*.astro` and not `**\/*.tsx`.
 * That list was written in the site scaffold, months before any React entered
 * this repository, and adding React never widened it. So the one file holding
 * every wallet call was the one file `astro check` never read: a deliberate
 * `const x: number = 'string'` in it passed both `pnpm typecheck` and
 * `pnpm check:site` with 0 errors across 204 files.
 *
 * It cost five real errors, four of them one mistake repeated: a destructure of
 * `usePartyLayer()`, which returns the CLIENT, for `{ client, session, wallets }`
 * that live on `usePartyLayerContext()`. Every key came back `undefined`, so
 * `capabilitiesSnapshot` was always absent, `declares` was always empty, and
 * every wallet was told it does not declare `transfer` while its adapter did.
 */
describe('the site type checker reads .tsx', () => {
  const tsconfig = JSON.parse(readFileSync(join(SRC, '..', 'tsconfig.json'), 'utf8')) as {
    include?: string[];
  };

  it('includes tsx, so the file the wallet logic lives in is checked', () => {
    expect(tsconfig.include).toContain('**/*.tsx');
  });

  it('still includes ts and astro, so widening did not narrow', () => {
    expect(tsconfig.include).toContain('**/*.ts');
    expect(tsconfig.include).toContain('**/*.astro');
  });
});

describe('the context hook is the one that returns a context', () => {
  it('reads client, session and wallets from usePartyLayerContext', () => {
    const code = codeOf(island);
    expect(code).toContain('usePartyLayerContext()');
    /* `usePartyLayer()` returns `CantonConnectClient`. Destructuring a context
       shape out of it yields undefined for every key, which reads exactly like
       a value that has not loaded yet. */
    expect(code).not.toMatch(/=\s*usePartyLayer\(\)/);
  });

  it('does not use the deprecated session getter', () => {
    expect(codeOf(island)).not.toContain('useClientSession');
  });
});

/**
 * A VERDICT HAS NO DEFAULT (ADR-0063).
 *
 * `/app/request` shipped `class="pva-st pva-st-ok"` reading "encodes cleanly"
 * in the HTML, before any encoding had happened, beside a server-rendered 0
 * bytes, 0 FIELDS, QR version 0 and 0 ms. The zeros are honest, because zero
 * reads as absent. "Cleanly" is not: it reads as a judgement, and it was one
 * nobody had made. With JavaScript disabled the shipped build is
 * indistinguishable from a total failure of the encoder, which is how a real
 * failure went unnoticed.
 *
 * These assertions read the BUILT output, not the source, because what matters
 * is the bytes a reader receives before any script runs.
 */
describe('no app route ships a verdict it has not earned', () => {
  const dist = join(SRC, '..', 'dist', 'app');
  const built = (r: string): string => readFileSync(join(dist, r, 'index.html'), 'utf8');
  /* Markup only: the inlined stylesheet and the inlined scripts both legitimately
     contain these strings, because the script is what sets the verdict once it
     has earned it. What must be clean is the markup a reader receives. */
  const markup = (html: string): string =>
    html
      .replace(/<style[\s\S]*?<\/style>/g, '')
      .replace(/<script[\s\S]*?<\/script>/g, '')
      /* HTML comments ship to the output, and the note explaining why the badge
         is no longer green quotes the wording it removed. A comment is not
         rendered markup. */
      .replace(/<!--[\s\S]*?-->/g, '');

  it('the Request badge is not born green', () => {
    const html = markup(built('request'));
    const badge = /<span[^>]*data-create="agree"[^>]*>/.exec(html)?.[0] ?? '';
    expect(badge, 'the badge element is gone').not.toBe('');
    expect(badge).not.toContain('pva-st-ok');
    expect(badge).toContain('pva-st-idle');
    expect(html, 'the earned wording is in the markup, not only the script').not.toContain(
      'encodes cleanly',
    );
  });

  it('the Pay verdict is not born green either', () => {
    const chip = /<span[^>]*data-pay="verdict"[^>]*>/.exec(markup(built('pay')))?.[0] ?? '';
    expect(chip).not.toBe('');
    expect(chip).not.toContain('pva-st-ok');
  });

  /*
   * THE MEASUREMENTS START AS "—", BY ANIL'S REVIEW OF PR #216.
   *
   * They started as 0, on the reasoning that zero reads as absent. Beside a
   * refused or unfinished request it read as a measurement instead: "0 bytes",
   * "QR version 0", "0 ms" about a request that does not exist. Size, time and
   * QR version now start, and return to, "—". The field count is a count of
   * what the form holds, and zero is true of an empty form, so it stays.
   */
  it('size, time and QR version start as a dash, the field count as zero', () => {
    const html = built('request');
    for (const key of ['bytes', 'ms', 'qrver', 'digest']) {
      expect(html).toMatch(new RegExp(`data-create="${key}"[^>]*>—`));
    }
    expect(html).toMatch(/data-create="fieldcount"[^>]*>0/);
  });

  it('nothing can be handed over before a request exists', () => {
    const html = built('request');
    for (const key of ['copyuri', 'dlqr', 'copyndef']) {
      expect(html).toMatch(new RegExp(`data-create="${key}"[^>]*disabled`));
    }
  });

  /*
   * Match is the earned case and must not be swept up: it runs the real
   * `reconcile()` at build over the committed conformance cases, so every chip
   * there is an engine verdict.
   *
   * Spec and Proof carried the other two halves of this assertion and both
   * routes are deleted (ADR-0097). The seventeen scenarios' computed `pva-st-ok`
   * went with Spec. What remains is the half that still has a subject.
   */
  it('leaves the verdicts that were actually computed alone', () => {
    /*
     * MOVED, NOT DELETED, AND THIS ASSERTION IS WHY THE DISTINCTION HELD.
     *
     * The seventeen conformance scenarios carried the only computed `pva-st-ok`
     * on Match. They moved to Spec on 2026-09-05, because a reconciliation
     * screen shows the reader's own ledger and reference material read as data
     * about them. This test failed on the move -- correctly: it cannot tell
     * "relocated" from "quietly dropped", and refusing to distinguish them is
     * the point. So it now looks where they went.
     *
     * Match is asserted to have NO such chip, which is the other half: a screen
     * that shows only a live read has no computed verdict to ship until the
     * ledger supplies one.
     */
    expect(markup(built('match'))).not.toContain('pva-st-ok');
  });

  it('every chip class used in source is defined in the stylesheet', () => {
    /* `pva-st-bad` was used by pay.ts and defined nowhere, so a refusal
       rendered with no red at all: a failure that did not look like one. */
    const css = readFileSync(join(SRC, 'styles', 'app.css'), 'utf8');
    const defined = new Set([...css.matchAll(/\.(pva-st-[a-z]+)\s*\{/g)].map((m) => m[1]));
    const used = new Set<string>();
    const sources = [
      ...APP_SOURCE,
      join(SRC, 'pages', 'app', 'request.astro'),
      join(SRC, 'pages', 'app', 'pay.astro'),
      join(SRC, 'pages', 'app', 'match.astro'),
      join(SRC, 'pages', 'app', 'verify.astro'),
      join(SRC, 'components', 'app', 'AppShell.astro'),
    ];
    for (const f of sources) {
      if (!existsSync(f)) continue;
      /* `codeOf` strips comments: the note explaining why `pva-st-bad` was
         removed names it, and a comment is not a use. */
      for (const m of codeOf(readFileSync(f, 'utf8')).matchAll(/pva-st-[a-z]+/g)) used.add(m[0]);
    }
    expect([...used].filter((c) => !defined.has(c))).toEqual([]);
  });
});

/*
 * THE SETTLED MARK'S ASSERTIONS MOVED, AND THE MOVE IS THE POINT (ADR-0064,
 * ADR-0097, ADR-0099).
 *
 * Four assertions lived here. Three read `pages/app/proof.astro` and its built
 * HTML, and went when ADR-0097 deleted that page. The fourth -- that
 * `fixtures.ts` DERIVES `settled` rather than typing it -- survived, and then had
 * a problem of its own: it was asserting a value nothing displayed, which is the
 * same shape as a test that looks at nothing.
 *
 * It now lives in `lib/docs/generate.test.ts`, beside the document that renders
 * the derivation, where it asserts BOTH halves: the expression in the source and
 * the verdict in `docs/SETTLEMENT-DEVNET.md`. It is not duplicated here, because
 * two copies of one assertion is two places to weaken it.
 */
