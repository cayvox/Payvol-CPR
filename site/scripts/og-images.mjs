/**
 * One 1200x630 social card per route, drawn from the brand and screenshotted.
 *
 * WHY PER ROUTE. Every page shared the same `og-template.png`, so every link to
 * this site previewed identically, which is the same as previewing nothing. A
 * card that names the page is the difference between a link somebody clicks and
 * a link somebody scrolls past, and it is one of the few ranking-adjacent
 * surfaces entirely within our control.
 *
 * WHY A BROWSER RATHER THAN AN IMAGE LIBRARY. This repository already runs
 * headless Chrome for the visual gates and the screenshot set, and it already
 * ships the brand's woff2 faces. Adding sharp, satori or resvg to draw twenty
 * three rectangles would be a dependency, a font-loading problem and a second
 * rendering model, for output we can get from the renderer we already trust.
 * `visual-gates.mjs` established the pattern.
 *
 * WHY A TEMP FILE IN `public/`. The card uses the real woff2 faces and the real
 * wordmark. Loading a `data:` URL gives the page an opaque origin and no way to
 * resolve either. A file written beside them resolves both with relative paths,
 * and it is removed in a `finally` so a crashed run cannot leave it to be
 * published.
 *
 * NO EM DASHES AND NO EN DASHES in any card text: these are rendered from the
 * SEO registry, which forbids them, and `seo.test.ts` enforces it there.
 */
import { writeFileSync, mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Builder } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(SITE, 'public');
const OUT = join(PUBLIC, 'social', 'og');
const TEMP = join(PUBLIC, '__og-card.html');

const WIDTH = 1200;
const HEIGHT = 630;

/*
 * The registry is TypeScript and this is a node script, so the entries are read
 * out of the source rather than imported. A regex over a hand-written literal
 * would be fragile; this pulls the four fields it needs from each object and
 * fails loudly if the count changes shape.
 */
function routes() {
  const src = readFileSync(join(SITE, 'src', 'lib', 'seo', 'routes.ts'), 'utf8');
  const body = src.slice(src.indexOf('export const ROUTE_SEO'), src.indexOf('/** Look up by'));
  const out = [];
  for (const block of body.split(/\n {2}\{\n/).slice(1)) {
    const pick = (key) => {
      const m = new RegExp(`${key}:\\s*\\n?\\s*((?:'[^']*'\\s*\\+?\\s*)+)`).exec(block);
      return m ? [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]).join('') : null;
    };
    const route = pick('route');
    const title = pick('title');
    const og = pick('og');
    if (route && title && og) out.push({ route, title, og });
  }
  if (out.length < 20) {
    throw new Error(`og-images: parsed only ${out.length} routes from the registry, expected 23.`);
  }
  return out;
}

/** The section a route belongs to, used as the card's eyebrow. */
function eyebrow(route) {
  if (route === '/') return 'Payvol';
  if (route.startsWith('/products')) return 'Modules';
  if (route.startsWith('/solutions')) return 'Solutions';
  if (route.startsWith('/docs')) return 'Documentation';
  if (route.startsWith('/app')) return 'Launch app';
  return 'Payvol';
}

/**
 * The card.
 *
 * Ink ground rather than paper, because a social timeline is mostly white
 * cards and the one that is not is the one that gets read. The blue rule and
 * the corner mesh are the landing's own two devices at card scale; nothing here
 * invents a visual language the site does not already use.
 */
function card({ title, route }) {
  const long = title.length > 42;
  return `<!doctype html>
<html><head><meta charset="utf-8" />
<style>
  @font-face { font-family: 'Bricolage'; src: url('fonts/BricolageGrotesque-Bold.woff2') format('woff2'); font-weight: 700; font-display: block; }
  @font-face { font-family: 'Inter'; src: url('fonts/Inter-Regular.woff2') format('woff2'); font-weight: 400; font-display: block; }
  @font-face { font-family: 'Inter'; src: url('fonts/Inter-SemiBold.woff2') format('woff2'); font-weight: 600; font-display: block; }
  @font-face { font-family: 'JetBrains'; src: url('fonts/JetBrainsMono-Medium.woff2') format('woff2'); font-weight: 500; font-display: block; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${WIDTH}px; height: ${HEIGHT}px; }
  body {
    background: #111322;
    color: #FFFFFF;
    font-family: Inter, system-ui, sans-serif;
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 72px 80px;
  }
  .glow {
    position: absolute; inset: auto -160px -260px auto;
    width: 720px; height: 720px; border-radius: 50%;
    background: radial-gradient(circle, rgba(47,81,237,0.55) 0%, rgba(47,81,237,0.12) 45%, transparent 70%);
  }
  .grid {
    position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px);
    background-size: 60px 60px;
    mask-image: linear-gradient(to bottom right, black, transparent 65%);
  }
  .row { position: relative; display: flex; align-items: center; gap: 20px; }
  .mark { height: 34px; }
  .eyebrow {
    font-family: JetBrains, monospace; font-weight: 500;
    font-size: 17px; letter-spacing: 0.14em; text-transform: uppercase;
    color: #9DB0FB;
  }
  .rule { flex: 1; height: 1px; background: rgba(255,255,255,0.14); }
  h1 {
    position: relative;
    font-family: Bricolage, system-ui, sans-serif; font-weight: 700;
    font-size: ${long ? 62 : 74}px; line-height: 1.06;
    letter-spacing: -0.022em;
    max-width: 950px;
  }
  .foot { position: relative; display: flex; align-items: baseline; justify-content: space-between; }
  .url { font-family: JetBrains, monospace; font-size: 20px; color: #C3D0FD; }
  .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 8px; background: #2F51ED; }
</style></head>
<body>
  <span class="glow"></span><span class="grid"></span>
  <div class="row">
    <img class="mark" src="logo/payvol-lockup-horizontal-dark.svg" alt="" />
    <span class="rule"></span>
    <span class="eyebrow">${eyebrow(route)}</span>
  </div>
  <h1>${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</h1>
  <div class="foot">
    <span class="url">payvol.xyz${route === '/' ? '' : route}</span>
  </div>
  <span class="bar"></span>
</body></html>`;
}

const driver = await new Builder()
  .forBrowser('chrome')
  .setChromeOptions(
    new chrome.Options()
      .addArguments('--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1')
      .windowSize({ width: WIDTH, height: HEIGHT }),
  )
  .build();

let written = 0;
try {
  mkdirSync(OUT, { recursive: true });

  /*
   * `windowSize` sets the OUTER window, and the viewport is whatever is left
   * after the browser's own chrome. The first run of this script produced
   * 1200x487 cards, which is a perfectly valid screenshot of the wrong thing,
   * and an og:image whose declared height disagrees with the file is a broken
   * card on every platform that trusts the tag.
   *
   * So the delta is MEASURED once and added back, rather than guessed at or
   * hard-coded for one Chrome version.
   */
  writeFileSync(TEMP, card({ route: '/', title: 'measure' }), 'utf8');
  await driver.get(pathToFileURL(TEMP).href);
  const [innerW, innerH] = await driver.executeScript(
    'return [window.innerWidth, window.innerHeight];',
  );
  const rect = await driver.manage().window().getRect();
  await driver
    .manage()
    .window()
    .setRect({
      width: rect.width + (WIDTH - innerW),
      height: rect.height + (HEIGHT - innerH),
      x: rect.x,
      y: rect.y,
    });
  const [checkW, checkH] = await driver.executeScript(
    'return [window.innerWidth, window.innerHeight];',
  );
  if (checkW !== WIDTH || checkH !== HEIGHT) {
    throw new Error(
      `og-images: viewport is ${checkW}x${checkH} after compensating, wanted ${WIDTH}x${HEIGHT}.`,
    );
  }

  for (const entry of routes()) {
    writeFileSync(TEMP, card(entry), 'utf8');
    await driver.get(pathToFileURL(TEMP).href);
    /* Fonts are `display: block`, so wait for them rather than for a timer: a
       card screenshotted mid-swap ships with a fallback face and nobody
       notices until it is on a timeline. */
    await driver.executeAsyncScript(
      'const done = arguments[0]; document.fonts.ready.then(() => requestAnimationFrame(() => done(true)));',
    );
    const png = await driver.takeScreenshot();
    writeFileSync(join(OUT, `${entry.og}.png`), Buffer.from(png, 'base64'));
    written += 1;
  }
} finally {
  await driver.quit();
  if (existsSync(TEMP)) rmSync(TEMP);
}

console.log(`og-images: wrote ${written} cards at ${WIDTH}x${HEIGHT} to public/social/og/`);
