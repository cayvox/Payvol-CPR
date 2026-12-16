/**
 * NO APP SCREEN OPENS SHOWING FIXTURE DATA AS IF IT WERE THE VISITOR'S.
 *
 * WHAT WENT WRONG. Request opened with all six fields filled from the
 * 2026-08-01 capture, so a stranger's first view was a complete request payable
 * to `payvol-demo-recipient` -- a party on this project's own devnet validator
 * that nobody else should pay. Match showed "1.50 matched, 1 payment" from the
 * same capture beside a live panel, which a disconnected visitor reads as their
 * own money.
 *
 * WHY THIS TEST IS IN A BROWSER, AND THE FIRST ATTEMPT WAS NOT. A first version
 * scanned the built HTML for `value="..."` attributes on inputs. It passed
 * while the defect was present, and kept passing when the defect was
 * deliberately re-added -- because the seeding happens in an island at run time
 * and the served HTML carries no `value` attributes at all. **The party id was
 * in the served HTML the whole time, in `data-seed`, just not where the
 * assertion looked.** An absence assertion pointed at the wrong place is worse
 * than none: it reports success on the exact thing it exists to catch.
 *
 * So this drives a real browser, waits for hydration, and reads what the
 * INPUTS ACTUALLY CONTAIN -- `.value`, the property, which is what a person
 * sees. And it proves it can fail, on every route, before trusting a pass.
 *
 * @vitest-environment node
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/* `@types/selenium-webdriver` supplies the real shapes, so no cast is needed and
   a future misuse of the package is still checked. Imported as a type only: the
   driver itself is loaded dynamically inside `beforeAll`, so nothing pulls
   selenium into a run that does not use it. */
import type { WebDriver } from 'selenium-webdriver';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '../../..');
/**
 * Every app route, and whether it has fields for a visitor to fill.
 *
 * `match` legitimately has none when disconnected: its only input lives inside
 * the live panel a wallet brings. Requiring inputs everywhere made it fail for
 * being correct. What every route MUST do is render the app shell, because an
 * error page has no inputs either and would pass every absence assertion below.
 *
 * Proof was the other such route and is deleted (ADR-0097), so it is not listed
 * rather than listed and skipped.
 */
const ROUTES = [
  { route: 'request', hasFields: true },
  { route: 'pay', hasFields: true },
  { route: 'verify', hasFields: true },
  { route: 'match', hasFields: false },
] as const;

/** Values from the committed captures that must never greet a visitor. */
/**
 * The instrument field is exempt, and the exemption is narrow on purpose.
 *
 * An instrument is `admin/id`, and the admin IS a party id -- devnet's DSO. So a
 * prefilled instrument trips a bare party-id matcher. It is not what this suite
 * guards against: **nobody can pay an instrument admin by mistake.** The danger
 * is a prefilled RECIPIENT, because value sent to the wrong party is the one
 * error a ledger cannot undo.
 *
 * Exempting one field by id, rather than loosening the pattern, keeps every
 * other input held to the original rule -- including the recipient this exists
 * for, which has its own assertion below.
 */
const NOT_A_PAYEE = new Set(['c-instrument']);

const FIXTURE_STRINGS = [
  'payvol-demo-recipient',
  'PAYVOL-DEMO-2026-08-01',
  '1.5000000000',
  '122097838979b331f7dd0ec33c940fe0c61dcde275b76e26b1ad6b3d36ff06a0162d',
];

/** `name::fingerprint` — any party id at all, not only ours. */
const PARTY = /[A-Za-z0-9_-]+::[0-9a-f]{8,}/;

let driver: WebDriver | null = null;
let started = false;

/**
 * THE SUITE SERVES THE BUILD ITSELF, RATHER THAN ASSUMING A DEV SERVER.
 *
 * It first pointed at `localhost:4321` and expected someone to have started
 * Astro. That fails in CI, where nobody has -- and it fails SILENTLY in the
 * worst way: with no server every route returns an error page with no inputs,
 * so every absence assertion passes. It also flaked locally, when a run raced
 * the dev server's own startup.
 *
 * So it serves `dist` on an ephemeral port. Deterministic, no external state,
 * and it is the artifact a visitor actually receives rather than a dev build
 * with different behaviour.
 */
let server: Server | null = null;
let origin = '';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

beforeAll(async () => {
  const dist = join(SITE, 'dist/app/request/index.html');
  const sources = [join(SITE, 'src/pages/app/request.astro'), join(SITE, 'src/lib/app/create.ts')];
  const newest = Math.max(...sources.map((f) => statSync(f).mtimeMs));
  if (!existsSync(dist) || statSync(dist).mtimeMs < newest) {
    /* `build:dev`, not `build`: the full script ends in a release-readiness
       gate that fails by design until the flags are set, and this test must not
       depend on it. */
    execFileSync('pnpm', ['--filter', 'payvol-site', 'build:dev'], {
      cwd: join(SITE, '..'),
      stdio: 'ignore',
    });
  }
  /* Astro emits `/app/request/index.html`, so a bare route maps to its
     directory index. Anything missing is a 404 rather than a silent empty
     body, because a blank page would pass every absence assertion. */
  const root = join(SITE, 'dist');
  server = createServer((req, res) => {
    const url = (req.url ?? '/').split('?')[0] ?? '/';
    const candidate = extname(url) === '' ? join(root, url, 'index.html') : join(root, url);
    if (!existsSync(candidate)) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(candidate)] ?? 'application/octet-stream' });
    createReadStream(candidate).pipe(res);
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  origin =
    typeof address === 'object' && address !== null ? `http://127.0.0.1:${address.port}` : '';

  const { Builder } = await import('selenium-webdriver');
  const chrome = (await import('selenium-webdriver/chrome.js')).default;
  const chromedriver = (await import('chromedriver')).default;
  const options = new chrome.Options();
  options.addArguments('--headless=new', '--window-size=1440,1200', '--no-sandbox');
  /* CI installs a Chrome whose major matches the pinned chromedriver and names it
     here; without it, the system Chrome is used, which is what a local run wants. */
  const binary = process.env['PAYVOL_CHROME_BIN'];
  if (binary !== undefined && binary !== '') options.setChromeBinaryPath(binary);
  driver = await new Builder()
    .forBrowser('chrome')
    .setChromeOptions(options)
    .setChromeService(new chrome.ServiceBuilder(chromedriver.path))
    .build();
  started = true;
}, 300_000);

afterAll(async () => {
  if (driver !== null) await driver.quit();
  await new Promise<void>((resolve) => {
    if (server === null) resolve();
    else server.close(() => resolve());
  });
});

/**
 * What every input on the page actually contains after hydration.
 *
 * IT PROVES THE PAGE LOADED FIRST. Without a dev server every route returns an
 * error page with no inputs at all, and every absence assertion below passes --
 * vacuously, on nothing. That is not hypothetical: this suite was run once
 * without the server and the five route tests all went green while the inverse
 * test failed. The inverse test was the only thing that noticed.
 *
 * So the page is required to carry the app shell and at least one input before
 * anything is asserted about their contents.
 */
async function inputValues(route: string): Promise<string[]> {
  if (driver === null) throw new Error('no driver');
  await driver.get(`${origin}/app/${route}`);
  /* Long enough for the island to hydrate and run its init, which is when the
     old defect appeared. A shorter wait would pass on an unhydrated page. */
  await new Promise((r) => setTimeout(r, 3500));
  const shell = await driver.executeScript<boolean>("return !!document.querySelector('.pva');");
  if (!shell) {
    throw new Error(
      `/app/${route} did not render the app shell. Is the dev server running on 4321? Every ` +
        `assertion here is about absence, so an error page would pass all of them.`,
    );
  }
  const pairs = await driver.executeScript<{ id: string; value: string }[]>(
    "return [].slice.call(document.querySelectorAll('input,textarea')).map(function(e){return {id:e.id||'',value:e.value||''}});",
  );
  return pairs.filter((f) => !NOT_A_PAYEE.has(f.id)).map((f) => f.value);
}

/**
 * The budget for a test that drives a real browser.
 *
 * VITEST'S DEFAULT IS 5000ms, AND THAT IS FOR PURE FUNCTIONS. Every test below
 * loads a route in Chrome, waits deliberately for the island to hydrate, and
 * then evaluates two scripts. The waits alone are 3500ms in `inputValues` and
 * 2500-3000ms in the others, so the default left roughly a second for the page
 * load and the round trips -- on a laptop that fits, and on a CI runner it does
 * not. It failed exactly that way on 2026-09-05: the identical file passed on
 * one commit and timed out at `no-fixture-prefill.test.ts:202` on the next,
 * which is the signature of a budget rather than a bug.
 *
 * THE WAITS ARE DELIBERATELY LONG AND ARE NOT TOUCHED HERE. They exist because
 * a shorter one would let an absence assertion pass on an unhydrated page,
 * which is the vacuous pass this whole file was written to stop. Replacing them
 * with `driver.wait` on a hydration condition is the better fix and a riskier
 * one -- waiting on a marker that appears BEFORE the island's init would
 * reintroduce exactly that failure quietly. Recorded as the real remedy rather
 * than done as a drive-by.
 *
 * 30s is a ceiling that still fails fast on a genuine hang. `beforeAll` already
 * carries 300s because it may run a full site build.
 */
const BROWSER_TEST_MS = 30_000;

/**
 * Pasting a party id into the recipient field produces exactly that party id.
 *
 * THE BROWSER HALF OF THE payvol.xyz DEFECT. `recipient-paste.test.ts` asserts
 * the field carries no value and that Pay reads the warnings. Neither would have
 * caught the original symptom, which is what a paste DOES: the field held text,
 * the caret landed inside it, and the pasted id was spliced into the middle of a
 * sentence.
 *
 * So this pastes for real, into the real page, and asserts the encoded artifact
 * carries the party id and nothing around it.
 */
describe('a pasted recipient is the recipient that gets encoded', () => {
  const PARTY = 'walley-anil::1220c054793a22f7fea2cdda635e3aa13391d429932d62f53d8d824d28dc7107ea87';

  it(
    'the field starts empty, so a paste cannot land inside anything',
    async () => {
      if (driver === null) throw new Error('no driver');
      await driver.get(`${origin}/app/request`);
      await new Promise((r) => setTimeout(r, 3500));
      const state = await driver.executeScript<{ value: string; placeholder: string | null }>(
        `const r = document.querySelector('[data-field][name="recipient"]');
       return { value: r.value, placeholder: r.getAttribute('placeholder') };`,
      );
      expect(state.value, 'the recipient field opens with a value in it').toBe('');
      expect(state.placeholder, 'the instruction is not a placeholder attribute').toBeTruthy();
    },
    BROWSER_TEST_MS,
  );

  it(
    'a paste into it encodes exactly what was pasted',
    async () => {
      if (driver === null) throw new Error('no driver');
      await driver.get(`${origin}/app/request`);
      await new Promise((r) => setTimeout(r, 3500));

      /* A real paste: focus, then insert at the caret, which is where the original
       defect happened. `execCommand('insertText')` is what a browser does on
       Cmd-V; assigning `.value` would hide exactly the bug this exists for. */
      await driver.executeScript(
        `const r = document.querySelector('[data-field][name="recipient"]');
       r.focus();
       document.execCommand('insertText', false, arguments[0]);
       r.dispatchEvent(new Event('input', { bubbles: true }));`,
        PARTY,
      );
      await new Promise((r) => setTimeout(r, 2000));

      const out = await driver.executeScript<{ field: string; uri: string }>(
        `const r = document.querySelector('[data-field][name="recipient"]');
       const u = document.querySelector('[data-create="uri"]');
       return { field: r.value, uri: (u && u.textContent) ? u.textContent.trim() : '' };`,
      );

      expect(out.field, 'the field holds something other than the paste').toBe(PARTY);

      /*
       * READ THE ARTIFACT, AND FAIL IF IT IS NOT THERE.
       *
       * The first version of this looked for `[data-qr]`, which does not exist on
       * this page — the encoded URI is the text of `[data-create="uri"]` — and
       * guarded the comparison with `if (uri !== null)`. So it found nothing,
       * skipped the only assertion that matters, and reported a pass. That is the
       * vacuous pass `site/README` records twice; a presence check is what stops
       * it.
       */
      expect(out.uri, 'no encoded artifact on the page to check').toMatch(/^canton:/);

      /* The URI percent-encodes `::`, so compare the decoded recipient rather than
       the raw string. */
      const recipient = decodeURIComponent(out.uri.replace(/^canton:/, '').split('?')[0] ?? '');
      expect(recipient, 'the encoded recipient is not the pasted party id').toBe(PARTY);
      expect(out.uri, 'the instruction leaked into the artifact').not.toContain(
        'paste%20the%20party',
      );
    },
    BROWSER_TEST_MS,
  );
});

describe('no app route greets a visitor with fixture data', () => {
  it('the browser started, so the assertions below mean something', () => {
    expect(started).toBe(true);
  });

  for (const { route, hasFields } of ROUTES) {
    it(
      `/app/${route} has no fixture value in any input`,
      async () => {
        const values = await inputValues(route);
        /* A route that should have fields and has none is a broken page, and its
         absence assertion would pass on nothing. */
        if (hasFields) expect(values.length, `/app/${route} rendered no fields`).toBeGreaterThan(0);
        const offenders = values.filter(
          (v) => FIXTURE_STRINGS.some((f) => v.includes(f)) || PARTY.test(v),
        );
        expect(
          offenders,
          `/app/${route} opens with committed capture data in an input. A visitor reads it as ` +
            `their own. The example belongs behind an explicit action.`,
        ).toEqual([]);
      },
      BROWSER_TEST_MS,
    );
  }

  it(
    'Request still offers the example, so empty does not mean gone',
    async () => {
      if (driver === null) throw new Error('no driver');
      await driver.get(`${origin}/app/request`);
      await new Promise((r) => setTimeout(r, 2500));
      const has = await driver.executeScript<boolean>(
        'return !!document.querySelector(\'[data-create="example"]\');',
      );
      expect(has).toBe(true);
    },
    BROWSER_TEST_MS,
  );

  it(
    'the recipient is never a real party the visitor did not choose',
    async () => {
      if (driver === null) throw new Error('no driver');
      await driver.get(`${origin}/app/request`);
      await new Promise((r) => setTimeout(r, 3000));
      const f = await driver.executeScript<{ value: string; placeholder: string }>(
        `const r = document.getElementById('c-recipient');
         return { value: r.value, placeholder: r.getAttribute('placeholder') ?? '' };`,
      );
      /*
       * THE REQUIREMENT IS UNCHANGED AND THE MECHANISM IS NOT.
       *
       * This used to assert `value.length > 0` -- that the field said what to do
       * by HOLDING an instruction. That assertion pinned the defect: text in the
       * value is text a paste lands inside, and on payvol.xyz it produced
       * `paste the party ywalley-anil::1220c054...ou are asking to pay you` as a
       * recipient.
       *
       * The field must still say what to do, and must still never carry a party
       * the visitor did not choose. It says it in the `placeholder` now, which is
       * never submitted and cannot be pasted into.
       */
      expect(f.value).not.toMatch(/[A-Za-z0-9_-]+::[0-9a-f]{8,}/);
      expect(f.value).not.toContain('payvol-demo-recipient');
      expect(f.value, 'the field must open empty, or a paste lands inside it').toBe('');
      expect(
        f.placeholder.length,
        'the field should say what to do, in its placeholder',
      ).toBeGreaterThan(0);
    },
    BROWSER_TEST_MS,
  );

  it(
    'the amount and reference ARE prefilled, because empty teaches nothing',
    async () => {
      if (driver === null) throw new Error('no driver');
      await driver.get(`${origin}/app/request`);
      await new Promise((r) => setTimeout(r, 3000));
      const filled = await driver.executeScript<Record<string, string>>(
        "return {amount:document.getElementById('c-amount').value, reference:document.getElementById('c-reference').value, expiry:document.getElementById('c-expiry').value};",
      );
      /* The inverse of the assertions above: this suite must not be satisfiable
       by a screen that simply shows nothing. */
      for (const [field, value] of Object.entries(filled)) {
        expect(value, `${field} should carry an example`).not.toBe('');
      }
    },
    BROWSER_TEST_MS,
  );

  it(
    'pressing the example DOES fill it, so the action is real',
    async () => {
      if (driver === null) throw new Error('no driver');
      await driver.get(`${origin}/app/request`);
      await new Promise((r) => setTimeout(r, 3000));
      await driver.executeScript('document.querySelector(\'[data-create="example"]\').click();');
      await new Promise((r) => setTimeout(r, 800));
      const values = await driver.executeScript<string[]>(
        "return [].slice.call(document.querySelectorAll('input')).map(function(e){return e.value||''});",
      );
      /* This is the same check the route assertions make, inverted: after the
       explicit action the fixture data SHOULD be there. If this ever passes
       vacuously the assertions above are meaningless. */
      expect(values.some((v) => v.includes('payvol-demo-recipient'))).toBe(true);
    },
    BROWSER_TEST_MS,
  );
});

/*
 * THE SAME DEFECT IN THE FIELDS THAT DO NOT COMPLAIN.
 *
 * The recipient carried an instruction as its value, so a paste landed inside a
 * sentence and a wallet refused the result. Every other prefilled field on this
 * screen takes a caret insert the same way, and there nothing refuses anything:
 * `1.5000000000` with `100` pasted at a caret is `1.5001000000000`, which is a
 * VALID amount, and the payee is asked for the wrong money against a reference
 * that will never reconcile.
 *
 * The fix keeps the example values -- their shape is what teaches a stranger
 * what a request looks like -- and selects a field that still holds ours when it
 * is focused, so the next paste replaces it.
 *
 * Clicking is what a person does, so these click. `.focus()` alone leaves the
 * caret at position 0 and a broken build would still read `100...` and could be
 * mistaken for a pass.
 */
describe('a paste into a prefilled field replaces it rather than splicing into it', () => {
  const paste = async (name: string, text: string): Promise<string> => {
    if (driver === null) throw new Error('no driver');
    await driver.get(`${origin}/app/request`);
    await new Promise((r) => setTimeout(r, 3500));
    await driver.executeScript(
      `const f = document.querySelector('[data-field][name="' + arguments[0] + '"]');
       const box = f.getBoundingClientRect();
       f.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: box.x + box.width / 2 }));
       f.focus();
       f.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));`,
      name,
    );
    /* Two frames: the handler selects inside a rAF, and the assertion has to
       read the state after it, not the one the click left behind. */
    await new Promise((r) => setTimeout(r, 400));
    await driver.executeScript(
      `const f = document.querySelector('[data-field][name="' + arguments[0] + '"]');
       document.execCommand('insertText', false, arguments[1]);
       f.dispatchEvent(new Event('input', { bubbles: true }));`,
      name,
      text,
    );
    await new Promise((r) => setTimeout(r, 1200));
    return await driver.executeScript<string>(
      `return document.querySelector('[data-field][name="' + arguments[0] + '"]').value;`,
      name,
    );
  };

  it(
    'amount: 100 pasted into the focused field is exactly 100',
    async () => {
      const value = await paste('amount', '100');
      expect(value, 'the paste was spliced into the example amount').toBe('100');
      expect(value).not.toBe('1.5001000000000');
    },
    BROWSER_TEST_MS,
  );

  it(
    'reference: a pasted reference is exactly the pasted reference',
    async () => {
      const value = await paste('reference', 'INV-9');
      expect(value, 'the paste was spliced into the example reference').toBe('INV-9');
    },
    BROWSER_TEST_MS,
  );

  it(
    'expiry: the same, since a spliced timestamp is a different deadline',
    async () => {
      const value = await paste('expiry', '2027-01-01T00:00:00Z');
      expect(value).toBe('2027-01-01T00:00:00Z');
    },
    BROWSER_TEST_MS,
  );

  it(
    'and a field the reader has already made theirs is left alone',
    async () => {
      if (driver === null) throw new Error('no driver');
      await driver.get(`${origin}/app/request`);
      await new Promise((r) => setTimeout(r, 3500));
      /* Type over it once, so the value is no longer the one this screen wrote,
         then focus again and paste. Selecting here would delete work the reader
         did, which is the cure being worse than the disease. */
      const value = await driver.executeScript<string>(
        `const f = document.querySelector('[data-field][name="amount"]');
         f.focus(); f.select();
         document.execCommand('insertText', false, '42');
         f.dispatchEvent(new Event('input', { bubbles: true }));
         f.blur();
         return f.value;`,
      );
      expect(value).toBe('42');
      await driver.executeScript(
        `const f = document.querySelector('[data-field][name="amount"]');
         f.focus(); f.setSelectionRange(1, 1);`,
      );
      await new Promise((r) => setTimeout(r, 400));
      const after = await driver.executeScript<string>(
        `const f = document.querySelector('[data-field][name="amount"]');
         document.execCommand('insertText', false, '7');
         return f.value;`,
      );
      expect(after, "the reader's own value was selected and replaced").toBe('472');
    },
    BROWSER_TEST_MS,
  );
});
