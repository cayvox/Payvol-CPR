/**
 * One 1200 by 630 card per route, for the preview a link gets in a chat or a feed.
 *
 * A card is drawn from the built site itself: the picture is the one the menu, the
 * documentation or the situations page already shows for that route, on the same
 * ground, in the same faces. So run it after a build: `npm run build:dev`, then
 * `npm run og`. The words are the route's title in the SEO registry.
 *
 * WHY A BROWSER. It is the renderer that already draws these pictures, so there is
 * no second model of them to keep, and no image library to add.
 */
import { createServer } from 'node:http';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { Buffer } from 'node:buffer';
import { extname, join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Builder } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(SITE, 'dist');
const OUT = join(SITE, 'public', 'social', 'og');
const WIDTH = 1200;
const HEIGHT = 630;

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('og-images: no dist/. Run the build first.');
  process.exit(1);
}

/** Route and title, read out of the registry's source: this is a node script and that is TypeScript. */
function routes() {
  const src = readFileSync(join(SITE, 'src', 'lib', 'seo', 'routes.ts'), 'utf8');
  const body = src.slice(
    src.indexOf('export const ROUTE_SEO'),
    src.indexOf('export const NOT_FOUND'),
  );
  const out = [...body.matchAll(/\n {4}route: '([^']+)',[\s\S]*?\n {4}title:\s*'([^']+)'/g)].map(
    ([, route, title]) => ({ route, title }),
  );
  const listed = body.match(/\n {4}route: '/g).length;
  if (out.length !== listed) throw new Error(`og-images: read ${out.length} of ${listed} routes.`);
  return out;
}

/** The same name `ogName` gives. `seo.test.ts` holds every route to a card at that name. */
const nameOf = (route) => (route === '/' ? 'home' : route.slice(1).replaceAll('/', '-'));

/** Where a route's picture is, and how it is shown. */
function pictureOf(route) {
  const last = route.split('/').at(-1);
  const menu = {
    '/': 'request',
    '/app': 'request',
    '/app/request': 'request',
    '/app/pay': 'merchant-pos',
    '/app/verify': 'verify',
    '/app/match': 'reconcile',
  };
  if (route in menu) return { from: '/', kind: 'scene', of: menu[route] };
  if (/^\/(products|solutions)\//.test(route)) return { from: '/', kind: 'scene', of: last };
  if (route === '/products') return { from: '/', kind: 'thumbs', of: '/products/' };
  if (route === '/solutions') return { from: '/', kind: 'thumbs', of: '/solutions/' };
  if (route === '/docs') return { from: '/docs', kind: 'arts' };
  if (route.startsWith('/docs/')) return { from: route, kind: 'art' };
  return { from: '/', kind: route === '/brand' ? 'mark' : 'words' };
}

/* global document, getComputedStyle */
/** Runs in the page: replaces it with the card. */
function draw({ title, picture }) {
  const q = (selector) => {
    const found = document.querySelector(selector);
    if (!found) throw new Error(`nothing at ${selector}`);
    return found;
  };
  let inner = '';
  let ground = '#2f51ed';
  const kind = picture.kind;
  if (kind === 'scene') {
    const scene = [...document.querySelectorAll('.ld-scene')].find((a) =>
      a.getAttribute('href').endsWith(`/${picture.of}`),
    );
    if (!scene) throw new Error(`no scene for ${picture.of}`);
    ground = getComputedStyle(scene).backgroundColor;
    scene.querySelector('p').remove();
    scene.setAttribute('data-on', '');
    inner = `<div class="ld"><div class="ld-menu"><div class="ld-card"><div class="ld-scenes">${scene.outerHTML}</div></div></div></div>`;
  } else if (kind === 'thumbs') {
    ground = picture.of === '/products/' ? '#2f51ed' : '#0d5c4a';
    const seen = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      const thumb = a.querySelector('svg.ld-thumb');
      if (thumb && a.getAttribute('href').startsWith(picture.of))
        seen.set(a.getAttribute('href'), thumb.outerHTML);
    }
    if (seen.size !== 6) throw new Error(`${seen.size} thumbs for ${picture.of}`);
    inner = [...seen.values()].map((svg) => `<i>${svg}</i>`).join('');
  } else if (kind === 'arts') {
    ground = '#0b0f1a';
    inner = [...document.querySelectorAll('main svg.dx-art')]
      .slice(0, 6)
      .map((svg) => svg.outerHTML)
      .join('');
  } else if (kind === 'art') {
    const art = q('.dx-head svg.dx-art');
    ground = getComputedStyle(art).backgroundColor;
    inner = art.outerHTML;
  } else if (kind === 'mark') {
    inner = '<img src="/logo/payvol-mark-white.svg" alt="">';
  } else {
    ground = '#ffc53d';
    inner = '<b>CC0</b><b>Apache-2.0</b>';
  }
  const [r, g, b] = /^#/.test(ground)
    ? ground
        .slice(1)
        .match(/../g)
        .map((x) => parseInt(x, 16))
    : ground.match(/\d+/g).map(Number);
  const light = r * 0.299 + g * 0.587 + b * 0.114 > 150;
  const own = `
    html, body { width: 1200px; height: 630px; margin: 0; overflow: hidden; background: ${ground}; }
    #og { position: fixed; inset: 0; overflow: hidden; background: ${ground}; color: ${light ? '#0b0f1a' : '#fff'}; font-family: Inter, sans-serif; --sans: Inter, sans-serif; --mono: 'JetBrains Mono', monospace; }
    #og h1 span { white-space: nowrap; }
    #og > img { position: absolute; top: 56px; left: 60px; height: 44px; width: auto; }
    #og h1 { position: absolute; top: 156px; left: 60px; z-index: 1; width: ${kind === 'scene' ? 424 : kind === 'thumbs' || kind === 'arts' ? 500 : 450}px; margin: 0; font: 700 ${title.length > 44 ? 50 : 58}px/1.03 Inter, sans-serif; letter-spacing: -0.052em; text-wrap: balance; color: inherit; }
    #og .pic { position: absolute; }
    #og .is-scene { bottom: 0; left: 478px; width: 764px; height: 480px; transform: scale(0.91); transform-origin: 0 100%; }
    #og .is-scene .s-top { right: -400px; left: -900px; width: auto; }
    #og .is-scene .s-connect { right: -60px; width: auto; }
    #og .is-scene * { animation: none !important; transition: none !important; }
    #og .is-scene :is(.ld, .ld-menu, .ld-card) { display: contents; }
    #og .is-scene .ld-scenes { position: absolute; inset: 0; width: 764px; height: 480px; overflow: visible; background: none; }
    #og .is-scene .ld-scene { background: none; overflow: visible; visibility: visible; }
    #og .is-scene .ld-art-in { scale: 1; }
    #og .is-thumbs { top: 60px; right: 60px; display: grid; grid-template-columns: 250px 250px; gap: 18px; }
    #og .is-thumbs i { display: block; border-radius: 18px; background: #eef1f7; }
    #og .is-thumbs svg { display: block; width: 100%; height: 158px; }
    #og .is-arts { top: 60px; right: -120px; display: grid; grid-template-columns: 330px 330px; gap: 18px; }
    #og .is-arts svg { width: 330px; height: auto; }
    #og .is-art { right: 0; bottom: 0; width: 660px; }
    #og .is-art svg { width: 660px; height: auto; border-radius: 0; }
    #og .is-mark { top: 105px; right: 90px; }
    #og .is-mark img { height: 420px; }
    #og .is-words { top: 316px; right: 60px; text-align: right; }
    #og .is-words b { display: block; font: 700 118px/1.12 Inter, sans-serif; letter-spacing: -0.06em; }`;
  document.body.innerHTML = `<style>${own}</style><div id="og"><img src="/logo/payvol-lockup-horizontal${light ? '' : '-dark'}.svg" alt=""><h1></h1><div class="pic is-${kind}">${inner}</div></div>`;
  /* A name with a hyphen in it stays in one piece. */
  const h1 = document.querySelector('#og h1');
  for (const word of title.split(/(\s+)/)) {
    const span = document.createElement(/\w-\d/.test(word) ? 'span' : 'x');
    span.textContent = word;
    h1.append(...(span.localName === 'span' ? [span] : span.childNodes));
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const server = createServer((request, response) => {
  let file = join(DIST, normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file.startsWith(DIST) || !existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const at = `http://127.0.0.1:${server.address().port}`;

const driver = await new Builder()
  .forBrowser('chrome')
  .setChromeOptions(
    new chrome.Options().addArguments(
      '--headless=new',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
    ),
  )
  .build();

const only = process.argv.slice(2);
const all = routes();
const wanted = only.length ? all.filter((r) => only.includes(r.route)) : all;
try {
  /* The size of the page, not of the window around it. */
  await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await driver.sendDevToolsCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  mkdirSync(OUT, { recursive: true });
  for (const { route, title } of wanted) {
    const picture = pictureOf(route);
    await driver.get(at + picture.from);
    const says = title
      .replace(/ \| Payvol$/, '')
      .replace(/^Payvol: (.)/, (_, c) => c.toUpperCase());
    await driver.executeScript(`(${draw})(arguments[0])`, { title: says, picture });
    await driver.executeAsyncScript(
      'const done = arguments[0]; Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode().catch(() => {}))]).then(() => requestAnimationFrame(() => requestAnimationFrame(() => done())));',
    );
    writeFileSync(
      join(OUT, `${nameOf(route)}.png`),
      Buffer.from(await driver.takeScreenshot(), 'base64'),
    );
  }
} finally {
  await driver.quit();
  server.close();
}

/* A card no route has any more is not published. */
if (!only.length) {
  const kept = new Set(all.map((r) => `${nameOf(r.route)}.png`));
  for (const file of readdirSync(OUT)) if (!kept.has(file)) rmSync(join(OUT, file));
}
console.log(
  `og-images: ${wanted.length} cards in public/social/og/. If a picture changed, raise CARDS in src/lib/seo/routes.ts.`,
);
