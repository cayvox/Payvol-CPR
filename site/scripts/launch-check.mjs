/**
 * The pre-flight: open every route in a real browser and prove three things.
 *
 *   1  the console is clean          zero severe errors, at both viewports
 *   2  every island hydrated         an `<astro-island>` that never mounted is
 *                                    a 200 with a dead component inside it
 *   3  every internal link resolves  no href that 404s once it is published
 *
 * WHY THIS EXISTS, and it is a real morning rather than a hypothetical one.
 * `scripts/dev-guard.mjs` records 2026-09-06: the app rendered "needs
 * JavaScript" in its top bar and an unencoded artifact, because the island had
 * not hydrated. The page returned 200 and looked plausible. Nothing in this
 * repository would have caught it, because every check either read the built
 * HTML, which was correct, or measured a score, which was fine.
 *
 * A DEAD ISLAND IS INVISIBLE TO HTML. Astro ships `<astro-island>` in the
 * markup whether or not the component ever mounts, so its presence proves
 * nothing. What proves hydration is the element having been UPGRADED: the
 * custom element defines itself, runs, and removes its own `ssr` attribute.
 * That is the signal this checks, and it is checked after the load event rather
 * than on a timer, because a timer either flakes or is slower than it needs to
 * be.
 *
 * SEVERITY, NOT VOLUME. Only `SEVERE` console entries fail. A warning about a
 * missing favicon variant on a preview server is not a launch blocker and
 * treating it as one is how a gate gets switched off.
 */
import { Builder, logging } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import { readdirSync, statSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(SITE, 'dist');
const OUT = join(SITE, '..', 'review', 'gates');
/*
 * A PRIVATE PORT BY DEFAULT, and that is the whole lesson of the run that
 * produced this file. The first pass pointed at 4321 and reported fifteen
 * severe console errors about `/node_modules/.vite/deps/cobe.js` returning 504.
 * None was real: 4321 was a stale `astro dev` server, so the check was reading
 * a dev bundle while believing it was reading `dist`. Anything but the built
 * output is the wrong thing to check before a launch.
 */
const BASE = process.env.LAUNCH_BASE ?? 'http://localhost:4457';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
];

/**
 * Console noise that is the preview server rather than the site.
 *
 * Kept SHORT and each entry justified. A long ignore list is a gate that has
 * been argued down rather than fixed.
 */
const BENIGN = [
  /favicon\.ico.*404/i, // no favicon.ico by design; the svg and png set are declared
];

if (!existsSync(DIST)) {
  console.error('launch-check: no dist/. Run the build first.');
  process.exit(1);
}

function routes(dir = DIST, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) routes(full, out);
    else if (entry === 'index.html') {
      const rel = relative(DIST, dirname(full)).replaceAll('\\', '/');
      out.push(rel === '' ? '/' : `/${rel}`);
    }
  }
  return out.sort();
}

/** Does this internal href correspond to something dist actually serves. */
function resolves(href) {
  const path = href.split('#')[0].split('?')[0];
  if (path === '' || path === '/') return true;
  const clean = path.replace(/^\//, '').replace(/\/$/, '');
  return (
    existsSync(join(DIST, clean)) ||
    existsSync(join(DIST, `${clean}/index.html`)) ||
    existsSync(join(DIST, `${clean}.html`))
  );
}

const all = routes();
const findings = [];
const summary = [];

const driver = await new Builder()
  .forBrowser('chrome')
  .setChromeOptions(
    new chrome.Options()
      .addArguments('--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1')
      .setLoggingPrefs({ browser: 'ALL' }),
  )
  .build();

try {
  for (const vp of VIEWPORTS) {
    await driver.manage().window().setRect({ width: vp.width, height: vp.height, x: 0, y: 0 });
    /* The outer window is not the viewport; compensate once per viewport so
       390 means 390. Same lesson as the OG card generator. */
    await driver.get(`${BASE}/`);
    const [iw, ih] = await driver.executeScript('return [innerWidth, innerHeight];');
    const rect = await driver.manage().window().getRect();
    await driver
      .manage()
      .window()
      .setRect({
        width: rect.width + (vp.width - iw),
        height: rect.height + (vp.height - ih),
        x: rect.x,
        y: rect.y,
      });

    for (const route of all) {
      await driver.get(`${BASE}${route}`);

      /* Wait for the document, then for every island to have upgraded. An
         island that never mounts keeps its `ssr` attribute forever, so this
         resolves false rather than hanging on a page with a dead component. */
      const hydration = await driver.executeAsyncScript(`
        const done = arguments[arguments.length - 1];
        const check = () => {
          const islands = [...document.querySelectorAll('astro-island')];
          const pending = islands.filter((el) => el.hasAttribute('ssr'));
          return { total: islands.length, pending: pending.length };
        };
        const deadline = Date.now() + 8000;
        const tick = () => {
          const state = check();
          if (state.total === 0 || state.pending === 0 || Date.now() > deadline) return done(state);
          setTimeout(tick, 100);
        };
        if (document.readyState === 'complete') tick();
        else window.addEventListener('load', tick, { once: true });
      `);

      const links = await driver.executeScript(`
        return [...document.querySelectorAll('a[href]')]
          .map((a) => a.getAttribute('href'))
          .filter((h) => h && !/^(https?:|mailto:|tel:|canton:|web\\+canton:|#)/.test(h));
      `);

      const entries = await driver.manage().logs().get(logging.Type.BROWSER);
      const severe = entries
        .filter((e) => e.level.name === 'SEVERE')
        .map((e) => e.message)
        .filter((m) => !BENIGN.some((re) => re.test(m)));

      const broken = [...new Set(links)].filter((h) => !resolves(h));

      if (severe.length > 0) {
        findings.push({ route, viewport: vp.name, kind: 'console', detail: severe });
      }
      if (hydration.total > 0 && hydration.pending > 0) {
        findings.push({
          route,
          viewport: vp.name,
          kind: 'hydration',
          detail: [`${hydration.pending} of ${hydration.total} island(s) never mounted`],
        });
      }
      if (broken.length > 0) {
        findings.push({ route, viewport: vp.name, kind: 'link', detail: broken });
      }

      summary.push({
        route,
        viewport: vp.name,
        islands: hydration.total,
        pending: hydration.pending,
        links: links.length,
        severe: severe.length,
      });
    }
  }
} finally {
  await driver.quit();
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'launch-check.json'), JSON.stringify({ summary, findings }, null, 2));

const islandRoutes = summary.filter((s) => s.islands > 0);
console.log(`launch-check: ${all.length} routes x ${VIEWPORTS.length} viewports`);
console.log(`  islands seen        : ${islandRoutes.length} page loads carrying one`);
console.log(`  all hydrated        : ${islandRoutes.every((s) => s.pending === 0) ? 'yes' : 'NO'}`);
console.log(`  internal links      : ${summary.reduce((n, s) => n + s.links, 0)} checked`);
console.log(`  severe console rows : ${summary.reduce((n, s) => n + s.severe, 0)}`);

if (findings.length > 0) {
  console.error(`\nLAUNCH CHECK FAILED. ${findings.length} finding(s):\n`);
  for (const f of findings) {
    console.error(`  ${f.kind.toUpperCase()}  ${f.route} [${f.viewport}]`);
    for (const d of f.detail.slice(0, 4)) console.error(`      ${String(d).slice(0, 200)}`);
  }
  process.exit(1);
}

console.log('\n  clean: no severe console errors, every island hydrated, every link resolves.');
