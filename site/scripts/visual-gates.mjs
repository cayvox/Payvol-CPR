/**
 * Three gates that make the rendering provable, run in a real browser.
 *
 * WHY IN A BROWSER. Every one of these is a fact about layout after the browser
 * has resolved a viewBox, a gradient and a font. None can be established from
 * source, and the defects that prompted them were all invisible to every check
 * this repository already had.
 *
 *   A  nothing overflows   an SVG inside its container, and every text node
 *                          inside its own viewBox
 *   B  nothing collides    no two text nodes in one figure overlap
 *   C  nothing unreadable   contrast measured against the SAMPLED background
 *
 * GATE C SAMPLES RATHER THAN ASSUMES, and that is the point of it. The defect it
 * exists for is text sitting inside a hero's fade to white: the token is fine,
 * the painted pixel is not, and a token level check passes the page. So the
 * background is read from an actual screenshot taken with the text hidden, which
 * gives the true painted colour under each glyph, gradient and all.
 *
 * The PNG is decoded by the browser rather than in node: the screenshot is handed
 * back as a data URL, drawn to a canvas, and sampled with getImageData. That
 * avoids adding an image library for one measurement.
 *
 * Runs at both viewports and with JavaScript off, because the figure reveal has
 * already been inverted once and only the no-JS pass would have shown it.
 */
import { Builder } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import chromedriver from 'chromedriver';
import { writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const BASE = process.env.GATES_BASE ?? 'http://localhost:4321';
const SITE = process.cwd();
const DIST = join(SITE, 'dist');
const OUT = join(SITE, '..', 'review', 'gates');
const ONLY = (process.env.GATES_ONLY ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** Tolerance for a text overlap, in CSS pixels.
 *  Descenders and antialiasing make two adjacent lines share a pixel or two of
 *  box without touching visually, so a strict test would report every stacked
 *  label. Anything past this is a real collision. */
const OVERLAP_TOLERANCE = 2;
/** Tolerance for an overflow, in user units or pixels. Sub-pixel rounding only. */
const OVERFLOW_TOLERANCE = 1;

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 390, height: 844 },
];

function routes() {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir)) {
      const full = join(dir, e);
      if (statSync(full).isDirectory()) walk(full);
      else if (e === 'index.html') {
        const rel = relative(DIST, dirname(full)).replaceAll('\\', '/');
        out.push(rel === '' ? '/' : `/${rel}`);
      }
    }
  };
  walk(DIST);
  const all = out.sort();
  return ONLY.length ? all.filter((r) => ONLY.some((p) => r === p || r.startsWith(`${p}/`))) : all;
}

/* ── measurement, run inside the page ────────────────────────────────────── */

/** Gate A and B: figure geometry, in one pass so the DOM is walked once. */
const MEASURE_FIGURES = `
const out = [];
for (const [i, fig] of [...document.querySelectorAll('.pv-schematic')].entries()) {
  const svg = fig.querySelector('svg');
  if (!svg) { out.push({ index: i, error: 'figure contains no svg' }); continue; }

  const cs = getComputedStyle(fig);
  const box = fig.getBoundingClientRect();
  const inner = {
    left: box.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth),
    right: box.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth),
    top: box.top + parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth),
    bottom: box.bottom - parseFloat(cs.paddingBottom) - parseFloat(cs.borderBottomWidth),
  };
  const svgBox = svg.getBoundingClientRect();

  const vb = svg.viewBox.baseVal;
  const texts = [];
  for (const t of svg.querySelectorAll('text')) {
    let bb = null;
    try { bb = t.getBBox(); } catch (e) { bb = null; }
    if (!bb) continue;
    texts.push({
      content: (t.textContent || '').trim().slice(0, 48),
      x: bb.x, y: bb.y, w: bb.width, h: bb.height,
    });
  }
  out.push({
    index: i,
    label: (fig.closest('[data-figure]') || {}).dataset ? fig.closest('[data-figure]').dataset.figure : null,
    viewBox: [vb.x, vb.y, vb.width, vb.height],
    container: inner,
    svgBox: { left: svgBox.left, right: svgBox.right, top: svgBox.top, bottom: svgBox.bottom },
    texts,
  });
}
return out;
`;

/** Every text node on the page with its rect, colour and size. */
const MEASURE_TEXT = `
const out = [];
const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
let n;
while ((n = walker.nextNode())) {
  const s = (n.textContent || '').trim();
  if (s.length < 2) continue;
  const el = n.parentElement;
  if (!el) continue;
  const cs = getComputedStyle(el);
  if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.05) continue;
  if (el.closest('svg')) continue;               // figure labels are gate B's job
  if (el.closest('script,style,noscript')) continue;
  /* Text marked decorative is not read by anyone, by design. The footer wordmark
     is an aria-hidden watermark whose accessible name is the lockup above it;
     holding it to a reading contrast would be holding a texture to it. */
  if (el.closest('[aria-hidden="true"]')) continue;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) continue;
  if (r.bottom < 0 || r.top > document.documentElement.scrollHeight) continue;

  /*
   * SKIP TEXT CLIPPED OUT OF VIEW BY AN ANCESTOR.
   *
   * /products/request carries a scroll driven sequence where only one step is on
   * stage and the rest are clipped away by an overflow:hidden ancestor. Their
   * rects still measure, so the sampler read the page behind them and reported
   * white on white at 1.00:1. That is not a contrast failure, it is a
   * measurement of something that is not on screen.
   */
  let clipped = false;
  for (let a = el.parentElement; a && !clipped; a = a.parentElement) {
    const as = getComputedStyle(a);
    /*
     * The LEGACY clip property, which is how the screen-reader-only idiom hides
     * text: position:absolute with clip:rect(0,0,0,0). The box keeps a non-zero
     * rect, so the overflow test below happily measures glyphs that are painted
     * nowhere. Found because the landing's receipt is hidden this way and the
     * gate reported its labels at 1.84:1 against footage no reader can see them
     * over. No backticks and doubled backslashes: this is inside a template
     * literal, where a lone backslash-s collapses to the letter s.
     */
    if (as.clip && /rect\\(\\s*0(px)?[,\\s]+0(px)?[,\\s]+0(px)?[,\\s]+0(px)?\\s*\\)/.test(as.clip)) {
      clipped = true;
      break;
    }
    if (as.overflow === 'visible' && as.overflowX === 'visible' && as.overflowY === 'visible') continue;
    const ar = a.getBoundingClientRect();
    if (ar.width === 0 || ar.height === 0) { clipped = true; break; }
    const ox = Math.min(r.right, ar.right) - Math.max(r.left, ar.left);
    const oy = Math.min(r.bottom, ar.bottom) - Math.max(r.top, ar.top);
    /* Less than half the glyph box survives the clip: not on screen. */
    if (ox < r.width / 2 || oy < r.height / 2) clipped = true;
  }
  if (clipped) continue;

  /*
   * SKIP THE SCROLL DRIVEN STAGE, and say why rather than quietly excluding it.
   *
   * A full page capture resizes the viewport to the document height, which
   * relayouts anything positioned by scroll. /products/request pins a sequence
   * that way, so its beats land somewhere else in the image than in the
   * measurement, and the sampler read the page behind them: white on white at
   * 1.00:1 for text that is actually white on brand blue at about 5.4:1.
   *
   * This is a LIMIT OF THE METHOD, not a pass. Contrast inside a scroll driven
   * stage needs a per scroll position sweep, which is a different and much
   * slower gate. It is recorded in the build log rather than left implicit.
   */
  if (el.closest('[data-hiw-mode]')) continue;
  /* DOCUMENT coordinates, not viewport. The screenshot is full page, and a
     viewport relative y sampled everything below the fold at the bottom row of
     pixels, which produced 490 false findings on two routes. */
  out.push({
    text: s.slice(0, 60),
    rect: { x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height },
    color: cs.color,
    /* Gradient clipped text paints its glyphs from a background image and
       reports color as transparent, so its foreground has to be sampled. */
    paintedFill: cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text',
    fontSize: parseFloat(cs.fontSize),
    fontWeight: cs.fontWeight,
    tag: el.tagName.toLowerCase(),
    /* The class list makes a finding actionable: it names the rule to change,
       so a fix can be made by cause rather than by page. */
    cls: (el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className || '')
      .toString().split(' ').filter(Boolean).slice(0, 4).join('.'),
  });
}
return out;
`;

/**
 * Put every reveal at its finished state before anything is measured.
 *
 * WHY THIS IS NOT CHEATING. The design contract's rule is that the FINISHED state
 * is the default and motion removes from it, so this is the state a no-JS visitor
 * and a reduced-motion visitor both see. Measuring it is measuring the page.
 *
 * WHY IT IS NECESSARY. A full page capture does not fire the IntersectionObserver
 * for everything below the fold, so those elements sit at opacity 0 in the image
 * while their rects measure normally. Gate C then sampled the white page THROUGH
 * an unrevealed dark card and reported white text on white: a false failure on
 * every dark cell on the page, and the reason its first run returned 106
 * findings on two routes.
 */
const SETTLE = `
const style = document.createElement('style');
style.id = 'pv-gate-settle';
style.textContent = [
  '.pv-reveal{opacity:1 !important;transform:none !important;transition:none !important}',
  '.pv-schematic .draw{stroke-dasharray:none !important;stroke-dashoffset:0 !important;animation:none !important}',
  '.pv-schematic .fadein{opacity:1 !important;animation:none !important}',
  '.pv-ds-vrow{opacity:1 !important;transform:none !important;animation:none !important}',
  '*{animation-duration:0s !important;transition-duration:0s !important}',
].join('');
document.head.append(style);
return true;
`;

/** Hide every glyph so a screenshot shows only what is painted behind them. */
/*
 * Hiding text is a COLOUR CHANGE, and colour changes are animated.
 *
 * The header's links carry `transition: color 0.25s ease-out`. Setting them
 * transparent therefore starts a quarter second fade, and a screenshot taken
 * straight afterwards catches the glyphs half painted. The sampler then reads
 * the ghost of the text as though it were the background behind it.
 *
 * It hid here for a while because this gate takes the MODE of its grid, and a
 * few surviving glyph pixels lose to the background they sit on. The frame
 * contrast gate takes the worst pixel instead, which is what surfaced it: white
 * navigation over a correctly scrimmed sky reported 2.16:1, and 27 of its 28
 * samples were the true background at about 9.6:1.
 *
 * So transitions and animations are killed in the same rule that sets the
 * colour, and the colour is set on `::before` and `::after` too.
 */
const HIDE_TEXT = `
const style = document.createElement('style');
style.id = 'pv-gate-hide-text';
style.textContent = '*,*::before,*::after{color:transparent !important;text-shadow:none !important;transition:none !important;animation:none !important} svg text{fill:transparent !important}';
document.head.append(style);
return true;
`;
const SHOW_TEXT = `document.getElementById('pv-gate-hide-text')?.remove(); return true;`;

/** Sample the background screenshot at each point, decoding in the browser. */
/**
 * Sample a grid inside each rect, decoding the PNG in the browser.
 *
 * A GRID RATHER THAN A POINT. One pixel can land between two lines of a
 * paragraph, or on an antialiased glyph edge. The grid gives the caller enough
 * to pick the background (most common value with the text hidden) and, where the
 * foreground must be sampled too, the glyph pixel furthest from it.
 */
const SAMPLE = `
const [dataUrl, rects, dpr] = arguments;
const done = arguments[arguments.length - 1];
const img = new Image();
img.onload = () => {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const out = rects.map((r) => {
    const pts = [];
    const cols = 7, rows = 4;
    /* Inset from the edges. A chip is a 20px box with a 1px border, and a grid
       that reaches its edge samples the border and the antialiased corner rather
       than the ground the glyphs sit on. That reported a 5.08:1 chip as 3.98:1. */
    const inset = Math.min(3, r.w / 6, r.h / 6);
    const ix = r.x + inset, iy = r.y + inset;
    const iw = Math.max(1, r.w - inset * 2), ih = Math.max(1, r.h - inset * 2);
    for (let i = 0; i < cols; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const x = ix + (iw * (i + 0.5)) / cols;
        const y = iy + (ih * (j + 0.5)) / rows;
        const px = Math.round(x * dpr), py = Math.round(y * dpr);
        if (px < 0 || py < 0 || px >= img.width || py >= img.height) continue;
        const d = ctx.getImageData(px, py, 1, 1).data;
        pts.push([d[0], d[1], d[2]]);
      }
    }
    return pts;
  });
  done(out);
};
img.onerror = () => done(null);
img.src = dataUrl;
`;

/**
 * Scale the full page capture down before it crosses the wire.
 *
 * A full page PNG at scale 1 is megabytes, and it crosses the WebDriver protocol
 * twice: once out as base64, once back in as a script argument. Two of them per
 * route took the smoke run past ten minutes for TWO routes, which would have been
 * hours for twenty eight.
 *
 * Colour sampling survives downscaling because the thing being sampled is a
 * large flat or gradient area, not a glyph edge. Coordinates are scaled to match.
 */
const SHOT_SCALE = 0.5;

/** A full page screenshot as a data URL, via CDP so it is not viewport bound. */
async function fullPageShot(driver) {
  const metrics = await driver.sendAndGetDevToolsCommand('Page.getLayoutMetrics', {});
  const size = metrics.cssContentSize ?? metrics.contentSize;
  const result = await driver.sendAndGetDevToolsCommand('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: size.width, height: size.height, scale: SHOT_SCALE },
  });
  return `data:image/png;base64,${result.data}`;
}

/* ── contrast ────────────────────────────────────────────────────────────── */

const srgb = (v) => {
  const x = v / 255;
  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
const lum = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const parseRgb = (s) => {
  const m = /rgba?\(([^)]+)\)/.exec(s);
  if (!m) return null;
  const p = m[1].split(',').map((v) => parseFloat(v));
  return [p[0], p[1], p[2]];
};
/** AA: 4.5:1, or 3:1 for large text (18.66px bold, or 24px). */
const required = (size, weight) =>
  size >= 24 || (size >= 18.66 && Number(weight) >= 700) ? 3 : 4.5;

/* ── the run ─────────────────────────────────────────────────────────────── */

async function measure(driver, route, viewport, js) {
  await driver.get(`${BASE}${route}`);
  await driver.sleep(js ? 500 : 200);
  await driver.executeScript(SETTLE);
  await driver.sleep(150);

  const figures = await driver.executeScript(MEASURE_FIGURES);
  const texts = await driver.executeScript(MEASURE_TEXT);

  /*
   * FULL PAGE CAPTURES, TAKEN TWICE.
   *
   * `takeScreenshot()` is the viewport only, and the rects above are document
   * relative, so everything below the fold sampled the bottom row of pixels: 490
   * false findings on two routes. The capture goes through CDP with
   * captureBeyondViewport so the coordinates and the image agree.
   *
   * Two of them: one with glyphs painted, one without. The second gives the true
   * painted background under each label, gradient and all, which is the whole
   * reason this gate samples rather than reading a token.
   */
  /*
   * ONE CAPTURE, not two. The background needs sampling because it can be a
   * gradient; the foreground is the computed colour and does not, except for
   * glyphs painted from a background image, which are handled below by their own
   * small capture. Halving the captures halved the run.
   */
  await driver.executeScript(HIDE_TEXT);
  await driver.sleep(150);
  const withoutText = await fullPageShot(driver);
  await driver.executeScript(SHOW_TEXT);

  const dpr = (await driver.executeScript('return window.devicePixelRatio || 1;')) * SHOT_SCALE;
  const rects = texts.map((t) => t.rect);
  let bgGrid = [];
  let fgGrid = [];
  if (rects.length) {
    bgGrid = (await driver.executeAsyncScript(SAMPLE, withoutText, rects, dpr)) ?? [];
  }

  /* Gradient clipped headings report a transparent colour, so their glyphs are
     sampled from one further capture. There are a handful per page at most. */
  const painted = texts.map((t, i) => ({ t, i })).filter((x) => x.t.paintedFill);
  if (painted.length) {
    const withText = await fullPageShot(driver);
    const got =
      (await driver.executeAsyncScript(
        SAMPLE,
        withText,
        painted.map((x) => x.t.rect),
        dpr,
      )) ?? [];
    fgGrid = texts.map(() => []);
    for (const [k, x] of painted.entries()) fgGrid[x.i] = got[k] ?? [];
  }

  return { figures, texts, bgGrid, fgGrid };
}

function evaluate(route, viewport, js, m) {
  const A = [],
    B = [],
    C = [];

  for (const f of m.figures) {
    const where = `${route} [${viewport}${js ? '' : ', no JS'}] figure ${f.index}`;
    if (f.error) {
      A.push({ where, why: f.error, px: 0 });
      continue;
    }

    /* A1: the svg inside its container's content box. */
    const overLeft = f.container.left - f.svgBox.left;
    const overRight = f.svgBox.right - f.container.right;
    for (const [side, px] of [
      ['left', overLeft],
      ['right', overRight],
    ]) {
      if (px > OVERFLOW_TOLERANCE) {
        A.push({
          where,
          why: `svg overflows its container on the ${side}`,
          px: Math.round(px * 10) / 10,
        });
      }
    }

    /* A2: every text node inside the svg's own viewBox. */
    const [vx, vy, vw, vh] = f.viewBox;
    for (const t of f.texts) {
      const outR = t.x + t.w - (vx + vw);
      const outL = vx - t.x;
      const outB = t.y + t.h - (vy + vh);
      if (outR > OVERFLOW_TOLERANCE)
        A.push({
          where,
          why: `label "${t.content}" runs past the right edge of the viewBox`,
          px: Math.round(outR * 10) / 10,
        });
      if (outL > OVERFLOW_TOLERANCE)
        A.push({
          where,
          why: `label "${t.content}" starts left of the viewBox`,
          px: Math.round(outL * 10) / 10,
        });
      if (outB > OVERFLOW_TOLERANCE)
        A.push({
          where,
          why: `label "${t.content}" runs past the bottom of the viewBox`,
          px: Math.round(outB * 10) / 10,
        });
    }

    /* B: no two text nodes overlap. */
    for (let i = 0; i < f.texts.length; i += 1) {
      for (let j = i + 1; j < f.texts.length; j += 1) {
        const a = f.texts[i],
          b = f.texts[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > OVERLAP_TOLERANCE && oy > OVERLAP_TOLERANCE) {
          B.push({
            where,
            why: `"${a.content}" and "${b.content}" overlap`,
            px: Math.round(Math.min(ox, oy) * 10) / 10,
          });
        }
      }
    }
  }
  /* C: contrast against the SAMPLED background. */
  for (const [i, t] of m.texts.entries()) {
    const bgPts = m.bgGrid[i] ?? [];
    const fgPts = m.fgGrid[i] ?? [];
    if (bgPts.length === 0) continue;

    /* The background is the most common colour with the glyphs hidden. A mode
       rather than a mean, because a mean of two flat colours is a third colour
       that appears nowhere on the page. */
    const counts = new Map();
    for (const p of bgPts) {
      const k = p.join(',');
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const bg = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])[0][0]
      .split(',')
      .map(Number);

    /* The foreground is the computed colour when it is opaque. When the glyphs
       are painted from a background image, which is how the gradient headings
       work, the colour reports transparent and has to be sampled: the pixel
       furthest in luminance from the background is a glyph. */
    /* Painted at all? If the two captures agree everywhere in this rect, no
       glyph was drawn here and there is nothing to measure. */
    if (fgPts.length === bgPts.length && fgPts.length > 0) {
      const identical = fgPts.every(
        (p, k) => p[0] === bgPts[k][0] && p[1] === bgPts[k][1] && p[2] === bgPts[k][2],
      );
      if (identical) continue;
    }

    let fg = parseRgb(t.color);
    const alpha = /rgba\(/.test(t.color) ? parseFloat(t.color.split(',')[3]) : 1;
    if (t.paintedFill || alpha < 0.9) {
      if (fgPts.length === 0) continue;
      const bl = lum(bg);
      fg = fgPts.reduce(
        (best, p) => (Math.abs(lum(p) - bl) > Math.abs(lum(best) - bl) ? p : best),
        fgPts[0],
      );
    }
    if (!fg) continue;

    const ratio = contrast(fg, bg);
    const need = required(t.fontSize, t.fontWeight);
    if (ratio < need) {
      C.push({
        where: `${route} [${viewport}${js ? '' : ', no JS'}]`,
        why: `"${t.text}" is ${ratio.toFixed(2)}:1 against the painted background, needs ${need}:1`,
        px: Math.round((need - ratio) * 100) / 100,
        fg: `rgb(${fg.join(',')})`,
        bg: `rgb(${bg.join(',')})`,
        cls: t.cls,
        size: t.fontSize,
      });
    }
  }

  return { A, B, C };
}

async function main() {
  if (!existsSync(DIST)) {
    console.error('visual-gates: no dist. Build first.');
    process.exit(1);
  }
  mkdirSync(OUT, { recursive: true });
  const all = routes();
  if (all.length === 0) {
    console.error('visual-gates: no routes matched.');
    process.exit(1);
  }

  const found = { A: [], B: [], C: [] };

  for (const js of [true, false]) {
    for (const vp of VIEWPORTS) {
      const options = new chrome.Options().addArguments(
        '--headless=new',
        `--window-size=${vp.width},${vp.height}`,
        '--force-device-scale-factor=1',
        '--hide-scrollbars',
      );
      const driver = await new Builder()
        .forBrowser('chrome')
        .setChromeService(new chrome.ServiceBuilder(chromedriver.path))
        .setChromeOptions(options)
        .build();
      try {
        /*
         * THE VIEWPORT IS SET OVER CDP, NOT BY `--window-size`.
         *
         * `--window-size=390,844` does not produce a 390px viewport. Chrome
         * enforces a minimum window width and silently gives you 500x701, which
         * is what every "mobile" run of this gate measured until now: the
         * narrowest layout the site supports had never been tested, and the
         * gate reported passing at a viewport nobody uses. Measured both ways
         * side by side before changing it.
         *
         * `setDeviceMetricsOverride` is not subject to the window minimum, so
         * the numbers below are the viewport asked for. The flag stays because
         * it sizes the window the override then re-frames, and `mobile` is left
         * false so this remains a narrow desktop rather than a touch emulation:
         * the site has no touch-only behaviour and the gates measure layout.
         */
        await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        const actual = await driver.executeScript('return innerWidth');
        if (actual !== vp.width) {
          throw new Error(
            `visual-gates: asked for a ${vp.width}px viewport and got ${actual}px. ` +
              'Every finding below would be measured at the wrong width, so this stops ' +
              'rather than reporting them.',
          );
        }

        /*
         * THE NO-JS PASS BLOCKS THE SITE'S BUNDLES rather than disabling script.
         *
         * `--blink-settings=scriptEnabled=false` turns off script for the page
         * AND for the driver, so nothing can be measured: the first run of this
         * timed out on its first injected script. Blocking the site's own
         * modules puts the page in exactly its no-JS state while leaving the
         * driver able to read the DOM, which is the measurement we need.
         */
        if (!js) {
          await driver.sendDevToolsCommand('Network.enable', {});
          await driver.sendDevToolsCommand('Network.setBlockedURLs', {
            urls: ['*/_astro/*.js', '*.js'],
          });
        }
        for (const route of all) {
          const m = await measure(driver, route, vp.name, js);
          const r = evaluate(route, vp.name, js, m);
          found.A.push(...r.A);
          found.B.push(...r.B);
          found.C.push(...r.C);
        }
        console.log(`  swept ${all.length} routes  ${vp.name}${js ? '' : ', no JS'}`);
      } finally {
        await driver.quit();
      }
    }
  }

  writeFileSync(join(OUT, 'gates.json'), JSON.stringify(found, null, 2));

  const report = (name, title, rows) => {
    console.log(`\nGATE ${name}: ${title}`);
    console.log(`  ${rows.length} finding(s)`);
    const byWhy = new Map();
    for (const r of rows) {
      const key = r.why.replace(/"[^"]*"/g, '"…"').replace(/[\d.]+/g, 'N');
      byWhy.set(key, (byWhy.get(key) ?? 0) + 1);
    }
    for (const [why, n] of [...byWhy.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`    ${String(n).padStart(4)}  ${why}`);
    }
    for (const r of rows.slice(0, 6)) console.log(`      e.g. ${r.where}: ${r.why} (${r.px})`);
  };
  report('A', 'nothing overflows', found.A);
  report('B', 'nothing collides', found.B);
  report('C', 'nothing unreadable', found.C);

  const total = found.A.length + found.B.length + found.C.length;
  console.log(`\n${total} finding(s) total. Detail in review/gates/gates.json`);
  process.exit(total > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('visual-gates failed:', e.message);
  process.exit(2);
});
