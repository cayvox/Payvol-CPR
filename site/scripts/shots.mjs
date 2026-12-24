/**
 * Screenshot every route, for review by eye.
 *
 * WHY SELENIUM AND NOT PLAYWRIGHT. Playwright would give full page capture and a
 * JavaScript-disabled context in one line each, which is genuinely nicer. It
 * would also download its own Chromium. `@axe-core/cli` already brings
 * chromedriver 152 and selenium-webdriver, the machine already has Chrome 152,
 * and the two major versions match, so nothing needs downloading and nothing new
 * can drift out of step with the accessibility tooling that shares them. The
 * cost is that full page capture is done by resizing to the document height
 * rather than by a flag, which is a few lines here and no new dependency.
 *
 * Both were transitive-only before this script. They are now declared in
 * `site/package.json`, because depending on something pnpm happens to have
 * hoisted is exactly the fragility D-20 recorded about lighthouse.
 *
 * FOUR PASSES PER ROUTE:
 *   desktop 1440      JavaScript on
 *   mobile   390      JavaScript on
 *   desktop 1440      JavaScript OFF
 *   mobile   390      JavaScript OFF
 *
 * The no-JS passes are the point of the exercise, not a bonus. The design
 * contract says pages are meaningful without JavaScript, and this is where that
 * gets checked by eye rather than by claim.
 *
 * Plus the states a static shot misses: the products menu open, and any
 * interactive component moved off its default.
 *
 *   pnpm --filter payvol-site build
 *   pnpm --filter payvol-site preview &
 *   pnpm --filter payvol-site shots
 *
 * Output goes to `review/shots/`, which is gitignored. The audit already found
 * 26 MB of tracked screenshots; this does not repeat that.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Builder, By } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import chromedriver from 'chromedriver';

const SITE = dirname(fileURLToPath(new URL('.', import.meta.url)));
const REPO = join(SITE, '..');
const DIST = join(SITE, 'dist');
const OUT = join(REPO, 'review', 'shots');
const BASE = process.env.SHOTS_BASE ?? 'http://localhost:4321';

/**
 * Capture only the routes that changed, when only some did.
 *
 *   SHOTS_ONLY=/app/pay pnpm --filter payvol-site shots
 *
 * A full sweep is 112 shots and several minutes, and re-capturing 27 unchanged
 * routes to refresh one invites the operator to re-review pages that did not
 * move. Comma separated; a prefix match, so `/products` takes all of them.
 */
/** The manifest as it stands, so a filtered run can merge into it. */
const PREVIOUS_MANIFEST = join(REPO, 'review', 'shots', 'manifest.json');

const ONLY = (process.env.SHOTS_ONLY ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** Viewports, named the way the output directories are named. */
const VIEWPORTS = [
  { name: 'desktop', width: 1440 },
  { name: 'mobile', width: 390 },
];

/**
 * Every route the build emitted, derived from `dist` rather than listed.
 *
 * A hand written list is a list that goes stale the next time a page lands, and
 * the whole point of this kit is that the operator sees everything that ships.
 */
function routesFromDist() {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry === 'index.html') {
        const rel = relative(DIST, dirname(full));
        out.push(rel === '' ? '/' : `/${rel}`);
      }
    }
  };
  walk(DIST);
  return out.sort();
}

/** `/products/request` becomes `products-request`; `/` becomes `home`. */
const slug = (route) => (route === '/' ? 'home' : route.replace(/^\//, '').replace(/\//g, '-'));

/**
 * Build a driver whose viewport is ACTUALLY the width asked for.
 *
 * `--window-size=390,900` does not give a 390px viewport. Chrome enforces a
 * minimum window width and silently hands back 500x701, so every "mobile"
 * capture this script has ever produced was a 500px layout, clipped by
 * `fullPageShot` to the leftmost 390px of it. The review kit's mobile column was
 * not a narrow rendering of the site, it was a crop of a wider one.
 *
 * `Emulation.setDeviceMetricsOverride` is not subject to the window minimum, and
 * it is CDP, so it works on the JavaScript OFF pass where nothing can be
 * injected. The width is then ASSERTED through `Page.getLayoutMetrics`, which is
 * also out of band, so this cannot go wrong quietly a second time.
 */
async function driverFor({ width, javascript }) {
  const options = new chrome.Options();
  options.addArguments(
    '--headless=new',
    `--window-size=${Math.max(width, 600)},900`,
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--force-color-profile=srgb',
    // Motion is a review distraction and makes two runs differ for no reason.
    '--force-prefers-reduced-motion',
  );
  if (!javascript) {
    // Chrome's own content setting, so the page is served and rendered exactly
    // as it ships and only script execution is withheld.
    options.setUserPreferences({
      'profile.managed_default_content_settings.javascript': 2,
      'profile.default_content_setting_values.javascript': 2,
    });
  }
  const service = new chrome.ServiceBuilder(chromedriver.path);
  const driver = await new Builder()
    .forBrowser('chrome')
    .setChromeOptions(options)
    .setChromeService(service)
    .build();

  await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
    width,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const metrics = await driver.sendAndGetDevToolsCommand('Page.getLayoutMetrics', {});
  const actual = Math.round(
    metrics.cssLayoutViewport?.clientWidth ?? metrics.layoutViewport?.clientWidth ?? 0,
  );
  if (actual !== width) {
    await driver.quit();
    throw new Error(
      `shots: asked for a ${width}px viewport and the layout viewport is ${actual}px. ` +
        'Every capture would be of a page the site does not target, so this stops.',
    );
  }
  return driver;
}

/**
 * Capture the WHOLE page, not the fold, via CDP.
 *
 * THIS IS WHY IT IS CDP AND NOT executeScript. The first version measured the
 * document height with injected script, which works fine until the JavaScript
 * OFF pass, where Chrome refuses to run injected script too and every no-JS
 * shot fails with a script timeout. CDP is out of band: `Page.getLayoutMetrics`
 * and `Page.captureScreenshot` answer whether or not the page may run script,
 * so both passes use the same path and the no-JS pass is not a special case.
 *
 * `captureBeyondViewport` is what makes it full page rather than the fold. The
 * height is capped so a runaway page cannot ask for a 60000px capture.
 */
async function fullPageShot(driver, width) {
  const metrics = await driver.sendAndGetDevToolsCommand('Page.getLayoutMetrics', {});
  const content = metrics.cssContentSize ?? metrics.contentSize ?? {};
  const height = Math.min(Math.max(Math.ceil(Number(content.height) || 900), 600), 20000);
  const result = await driver.sendAndGetDevToolsCommand('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width, height, scale: 1 },
  });
  return result.data;
}

/**
 * Wait for the page to be worth photographing.
 *
 * `driver.get` already returns on load with the default page load strategy, so
 * this only adds the part that changes layout height afterwards: web fonts. It
 * is a fixed pause rather than `document.fonts.ready`, for the same reason the
 * capture uses CDP: on the no-JS pass there is no way to ask the page anything.
 */
async function settle(driver) {
  await driver.sleep(450);
}

/**
 * Write a CDP screenshot straight to disk.
 *
 * `writeFileSync` takes an encoding, so the base64 CDP returns needs no Buffer.
 * That matters for a small reason: `site/scripts/**` already gets its Node
 * globals from the shared eslint config, which does not list `Buffer`, and
 * adding it there would be a second source change this pass is not allowed.
 */
function save(dir, name, base64) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.png`), base64, 'base64');
}

/**
 * The states a static shot misses.
 *
 * Each returns a label and a function that puts the page into the state. A
 * state that cannot be reached on a given route is skipped rather than faked,
 * and the run reports which were skipped so the contact sheet does not silently
 * omit one.
 */
const STATES = [
  {
    label: 'products-menu-open',
    routes: ['/'],
    width: 1440,
    apply: async (driver) => {
      const trigger = await driver.findElements(
        By.css('[data-nav-button][aria-controls="nav-panel-products"]'),
      );
      if (trigger.length === 0) return false;
      await driver.actions({ bridge: true }).move({ origin: trigger[0] }).perform();
      await driver.executeScript('arguments[0].click();', trigger[0]);
      return true;
    },
  },
  {
    label: 'mobile-nav-sheet-open',
    routes: ['/'],
    // The sheet toggle is md:hidden, so at 1440 it is not there to click. This
    // is the one state that has to be captured at the mobile width.
    width: 390,
    apply: async (driver) => {
      const toggle = await driver.findElements(By.css('[data-sheet-toggle]'));
      if (toggle.length === 0) return false;
      await driver.executeScript('arguments[0].click();', toggle[0]);
      return true;
    },
  },
  {
    label: 'verify-example-loaded',
    routes: ['/app/verify'],
    width: 1440,
    apply: async (driver) => {
      const btn = await driver.findElements(By.css('[data-verify="example"]'));
      if (btn.length === 0) return false;
      await driver.executeScript('arguments[0].click();', btn[0]);
      return true;
    },
  },
  {
    label: 'request-filled',
    routes: ['/app/request'],
    width: 1440,
    apply: async (driver) => {
      /* The captured payee of the draft profile's LocalNet run, not a made-up party. */
      const field = await driver.findElements(By.css('#c-recipient'));
      if (field.length === 0) return false;
      await field[0].sendKeys(
        'payvol-e2e-payee::122033278ba73730cef099d0747b74bc40ccb223bf8e003ea70edf793b56da3b9fd4',
      );
      return true;
    },
  },
];

async function main() {
  if (!existsSync(DIST)) {
    console.error('shots: no site/dist. Run `pnpm --filter payvol-site build` first.');
    process.exit(2);
  }
  const previous = existsSync(PREVIOUS_MANIFEST)
    ? JSON.parse(readFileSync(PREVIOUS_MANIFEST, 'utf8'))
    : { routes: [], states: [], skipped: [] };
  const all = routesFromDist();
  const routes = ONLY.length
    ? all.filter((r) => ONLY.some((prefix) => r === prefix || r.startsWith(`${prefix}/`)))
    : all;
  if (ONLY.length && routes.length === 0) {
    console.error(`shots: SHOTS_ONLY matched no route. Asked for: ${ONLY.join(', ')}`);
    process.exit(1);
  }
  if (ONLY.length) {
    console.log(`shots: SHOTS_ONLY, ${routes.length} of ${all.length} routes`);
  }
  if (routes.length === 0) {
    console.error('shots: dist has no pages, so this would silently produce nothing.');
    process.exit(2);
  }
  console.log(`shots: ${routes.length} routes, ${VIEWPORTS.length} viewports, JS on and off`);

  const manifest = {
    base: BASE,
    capturedUtc: new Date().toISOString(),
    routes: [],
    states: [],
    skipped: [],
  };

  for (const javascript of [true, false]) {
    for (const vp of VIEWPORTS) {
      const dir = join(OUT, javascript ? vp.name : `${vp.name}-nojs`);
      const driver = await driverFor({ width: vp.width, javascript });
      try {
        for (const route of routes) {
          await driver.get(`${BASE}${route}`);
          await settle(driver);
          save(dir, slug(route), await fullPageShot(driver, vp.width));
        }
        console.log(
          `  ${javascript ? 'js  ' : 'nojs'} ${vp.name.padEnd(8)} ${routes.length} shots`,
        );
      } finally {
        await driver.quit();
      }
    }
  }

  // State shots, with JavaScript on: a state a click produces cannot exist
  // without script. Each state names the width it has to be captured at,
  // because a control hidden at one breakpoint is not there to click.
  for (const state of STATES) {
    for (const route of state.routes) {
      if (!routes.includes(route)) {
        manifest.skipped.push({ state: state.label, route, why: 'route not in build' });
        continue;
      }
      const driver = await driverFor({ width: state.width, javascript: true });
      try {
        await driver.get(`${BASE}${route}`);
        await settle(driver);
        const applied = await state.apply(driver).catch(() => false);
        if (!applied) {
          manifest.skipped.push({
            state: state.label,
            route,
            why: 'control not found on the page',
          });
          continue;
        }
        await driver.sleep(350);
        const name = `${slug(route)}--${state.label}`;
        save(join(OUT, 'states'), name, await fullPageShot(driver, state.width));
        manifest.states.push({
          state: state.label,
          route,
          width: state.width,
          file: `states/${name}.png`,
        });
      } finally {
        await driver.quit();
      }
    }
  }

  /*
   * A PARTIAL RUN MERGES, IT DOES NOT REPLACE.
   *
   * Writing `routes` straight over the manifest after a SHOTS_ONLY run left it
   * listing ONE route, and the contact sheet would then have shown one page and
   * silently dropped twenty seven whose screenshots were still on disk. A
   * targeted re-capture must not make the kit smaller.
   *
   * States and skips from a filtered run merge the same way: a state skipped
   * because its route was filtered out is not news, and must not erase the
   * record of one that was genuinely captured.
   */
  mkdirSync(OUT, { recursive: true });
  const merged = ONLY.length ? previous : { routes: [], states: [], skipped: [] };
  const byRoute = new Map((merged.routes ?? []).map((r) => [r.route, r]));
  for (const r of routes) byRoute.set(r, { route: r, slug: slug(r) });
  manifest.routes = [...byRoute.values()].sort((a, b) => a.route.localeCompare(b.route));

  if (ONLY.length) {
    const captured = new Set(manifest.states.map((s) => `${s.route}:${s.state}`));
    manifest.states = [
      ...(merged.states ?? []).filter((s) => !routes.includes(s.route)),
      ...manifest.states,
    ];
    manifest.skipped = [
      ...(merged.skipped ?? []).filter((s) => !routes.includes(s.route)),
      ...manifest.skipped.filter(
        (s) => routes.includes(s.route) && !captured.has(`${s.route}:${s.state}`),
      ),
    ];
  }

  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log(`  states  ${manifest.states.length} captured, ${manifest.skipped.length} skipped`);
  for (const s of manifest.skipped) console.log(`    skipped ${s.state} on ${s.route}: ${s.why}`);
  console.log(`shots: written to ${relative(REPO, OUT)}`);
}

main().catch((error) => {
  console.error('shots failed:', error.message);
  process.exit(1);
});
