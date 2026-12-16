/**
 * Contrast over MOVING footage, measured on every frame rather than on one.
 *
 * WHY GATE C IS NOT ENOUGH. `visual-gates.mjs` screenshots a page and samples
 * the pixels behind each text node. Over a video that samples ONE frame out of
 * 252, and the frame it happens to catch is whichever one had decoded when the
 * screenshot was taken. A hero can pass that check at rest and be unreadable two
 * seconds later, which is the classic way a site with a background video becomes
 * illegible without anyone noticing: every screenshot anyone ever takes is fine.
 *
 * HOW IT COMPOSITES. It does not model the scrim. Modelling it would mean
 * re-implementing a CSS gradient, an alpha composite and a colour space in this
 * file and then trusting that the re-implementation matches the browser, which
 * is the same mistake as computing a contrast ratio from declared colours
 * instead of painted ones. Instead the page composites, exactly as it does for a
 * reader: the video is paused and seeked frame by frame, and the screenshot of
 * each seeked frame already has the scrim over it.
 *
 * THE TEXT IS HIDDEN ONCE, NOT PER FRAME. Glyph colour does not change what is
 * painted behind them, so the sweep hides every glyph once and then seeks. That
 * turns two screenshots per frame into one and is the only reason a 0.25s
 * interval over two viewports is affordable.
 *
 * THE INTERVAL IS JUSTIFIED BY THE FOOTAGE. 0.25s, so 43 samples across a
 * 10.51s loop. The clip was measured before it was cut: adjacent frames differ
 * by 0.113 to 0.308 mean absolute pixel difference, and a whole second of drift
 * is about 1.3. Sampling four times a second on footage that moves that slowly
 * is dense enough that a frame between two samples cannot be meaningfully
 * different from both.
 *
 * IT FAILS ON THE WORST FRAME. Not the average, not the median. A reader does
 * not experience an average of a hero.
 *
 *   node scripts/hero-frame-contrast.mjs        both viewports
 *   HFC_INTERVAL=0.5 node scripts/...           coarser sweep
 *
 * Exit 1 if any element fails on any frame.
 */
import { Builder } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import chromedriver from 'chromedriver';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.HFC_BASE ?? 'http://localhost:4321';
const ROUTE = process.env.HFC_ROUTE ?? '/';
const INTERVAL = Number(process.env.HFC_INTERVAL ?? '0.25');
/* Beside the other gate output, at the repository root, not in site/. */
const OUT = join(process.cwd(), '..', 'review', 'gates');

/**
 * THE FALSIFIABILITY RUN. `HFC_PROVE=1` deletes the scrim and requires this gate
 * to FAIL. A contrast gate that has never failed is indistinguishable from one
 * that samples the wrong pixels, and this one already reported a spurious 2.16:1
 * once, from the ghost of half faded text rather than from the sky. Removing the
 * scrim is the exact intervention the gate exists to catch, so if it still
 * passes, it is measuring something other than the hero.
 */
const PROVE = process.env.HFC_PROVE === '1';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 390, height: 844 },
];

/**
 * The elements the brief names, in its order. Each is a group rather than one
 * node, because "the navigation marks" is five links and a button and the worst
 * of them is the answer.
 */
const GROUPS = [
  { key: 'headline', sel: '#hero .pv-h1' },
  { key: 'sub line', sel: '#hero .pv-hero-sub' },
  { key: 'action, primary', sel: '#hero .pv-btn-primary' },
  { key: 'action, secondary', sel: '#hero .pv-underline' },
  { key: 'eyebrow', sel: '#hero .pv-eyebrow' },
  /* `.pv-bo-mark` is the Canton lockup. It is an `<img>`, so there is no text
     to read -- what is measured is its inherited `color`, which is `#fff`, and
     that IS the wordmark's tone because the reverse variant is derived by
     substituting exactly that value (asserted in `standards.test.ts`). The
     element is hidden for the background pass below, because sampling the logo
     as if it were the sky measures the logo against itself. */
  { key: 'built-on names or mark', sel: '#hero .pv-bo-name, #hero .pv-bo-mark' },
  { key: 'built-on label', sel: '#hero .pv-bo-label' },
  {
    key: 'navigation marks',
    sel: 'header [data-nav-button], header nav > a, header [data-sheet-toggle], header .pv-btn-primary',
  },
];

/* WCAG 2.1: 4.5:1, or 3:1 for large text, which is 24px, or 18.66px when bold. */
const isLarge = (px, weight) => px >= 24 || (px >= 18.66 && Number(weight) >= 700);

const srgb = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) =>
  0.2126 * srgb(r / 255) + 0.7152 * srgb(g / 255) + 0.0722 * srgb(b / 255);
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const parseRgb = (s) => {
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1]
    .split(/[,/\s]+/)
    .filter(Boolean)
    .map(Number);
  return [p[0], p[1], p[2]];
};

/** Rects and colours, measured with the glyphs still visible. */
const MEASURE = `
const groups = ${JSON.stringify(GROUPS)};
const out = [];
for (const g of groups) {
  for (const el of document.querySelectorAll(g.sel)) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.05) continue;
    out.push({
      group: g.key,
      text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40),
      x: r.x, y: r.y, w: r.width, h: r.height,
      color: cs.color, fontSize: parseFloat(cs.fontSize), fontWeight: cs.fontWeight,
    });
  }
}
return JSON.stringify(out);
`;

/**
 * Every glyph transparent, so a screenshot shows only what is painted behind.
 *
 * TRANSITIONS ARE KILLED IN THE SAME RULE. Hiding text is a colour change, and
 * the header's links animate colour over 0.25s, so without this the screenshot
 * catches the glyphs half faded and the sampler reads their ghost as the
 * background. That is exactly how this gate first reported white navigation at
 * 2.16:1 over a sky that was actually carrying it at 9.6:1.
 */
const HIDE = `
const s = document.createElement('style');
s.id = 'hfc-hide';
s.textContent = '*,*::before,*::after{color:transparent !important;text-shadow:none !important;transition:none !important;animation:none !important}svg text{fill:transparent !important}#hero .pv-bo-mark{visibility:hidden !important}';
document.head.appendChild(s);
return true;
`;

/**
 * Pause and seek. Returns the loop's duration so the caller can size the sweep
 * from the file rather than from a constant that can drift away from it.
 */
const PREPARE_VIDEO = `
const v = document.querySelector('.pv-hm-video');
if (!v) return JSON.stringify({ error: 'no .pv-hm-video on this page' });
v.pause();
v.loop = false;
if (!v.readyState) return JSON.stringify({ error: 'video has no data; is it blocked?' });
return JSON.stringify({ duration: v.duration, w: v.videoWidth, h: v.videoHeight });
`;

const seekTo = (t) => `
const v = document.querySelector('.pv-hm-video');
const done = arguments[arguments.length - 1];
if (Math.abs(v.currentTime - ${t}) < 0.001) { done(v.currentTime); return; }
v.addEventListener('seeked', function once() { v.removeEventListener('seeked', once); done(v.currentTime); });
v.currentTime = ${t};
`;

/**
 * Sample the composited frame at one rect.
 *
 * Inset by up to 3px so a 1px border is not read as the background: that error
 * turned a 5.08:1 chip into 3.98:1 in the previous pass. The value taken is the
 * BRIGHTEST of the grid for light text and the darkest for dark text, because
 * the worst pixel under a glyph is what decides whether the glyph is readable,
 * not the average of the box.
 */
function sampleWorst(png, rect, textIsLight, scale) {
  const inset = Math.min(3, rect.w / 6, rect.h / 6);
  let worst = null;
  let worstL = textIsLight ? -1 : 2;
  for (let i = 0; i < 7; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      const x = Math.round((rect.x + inset + ((rect.w - 2 * inset) * i) / 6) * scale);
      const y = Math.round((rect.y + inset + ((rect.h - 2 * inset) * j) / 3) * scale);
      const px = png.at(x, y);
      if (!px) continue;
      const L = luminance(px);
      if (textIsLight ? L > worstL : L < worstL) {
        worstL = L;
        worst = px;
      }
    }
  }
  return worst;
}

/** Minimal PNG reader: enough to index pixels out of a screenshot. */
async function decodePng(driver, b64) {
  const data = await driver.executeAsyncScript(
    `
    const done = arguments[arguments.length - 1];
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      done(JSON.stringify({ w: c.width, h: c.height, d: Array.from(d) }));
    };
    img.onerror = () => done(JSON.stringify({ error: 'decode failed' }));
    img.src = 'data:image/png;base64,' + arguments[0];
  `,
    b64,
  );
  const o = JSON.parse(data);
  if (o.error) throw new Error(o.error);
  return {
    w: o.w,
    h: o.h,
    at(x, y) {
      if (x < 0 || y < 0 || x >= o.w || y >= o.h) return null;
      const i = (y * o.w + x) * 4;
      return [o.d[i], o.d[i + 1], o.d[i + 2]];
    },
  };
}

const findings = [];
const report = [];

for (const vp of VIEWPORTS) {
  const options = new chrome.Options().addArguments(
    '--headless=new',
    `--window-size=${vp.width},${Math.max(vp.height, 700)}`,
    '--force-device-scale-factor=1',
    '--hide-scrollbars',
    '--autoplay-policy=no-user-gesture-required',
    '--no-sandbox',
  );
  const driver = await new Builder()
    .forBrowser('chrome')
    .setChromeService(new chrome.ServiceBuilder(chromedriver.path))
    .setChromeOptions(options)
    .build();
  try {
    await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
      width: vp.width,
      height: vp.height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await driver.manage().setTimeouts({ script: 30000 });
    await driver.get(`${BASE}${ROUTE}`);
    await driver.sleep(2500);

    const prepared = JSON.parse(await driver.executeScript(PREPARE_VIDEO));
    if (prepared.error) throw new Error(`${vp.name}: ${prepared.error}`);

    const nodes = JSON.parse(await driver.executeScript(MEASURE));
    if (!nodes.length) throw new Error(`${vp.name}: measured no text, so nothing below is a pass`);
    await driver.executeScript(HIDE);
    if (PROVE) {
      await driver.executeScript(
        "const s=document.createElement('style');s.textContent='.pv-hm-scrim{display:none !important}';document.head.appendChild(s);return true;",
      );
    }

    const times = [];
    for (let t = 0; t < prepared.duration; t += INTERVAL) times.push(Number(t.toFixed(3)));

    /* worst[group] = { ratio, frame, text, need } */
    const worst = new Map();

    for (const t of times) {
      await driver.executeAsyncScript(seekTo(t));
      const shot = await driver.takeScreenshot();
      const png = await decodePng(driver, shot);
      const scale = png.w / vp.width;

      for (const n of nodes) {
        const fg = parseRgb(n.color);
        if (!fg) continue;
        const light = luminance(fg) > 0.5;
        const bg = sampleWorst(png, n, light, scale);
        if (!bg) continue;
        const ratio = contrast(fg, bg);
        const need = isLarge(n.fontSize, n.fontWeight) ? 3 : 4.5;
        const prev = worst.get(n.group);
        if (!prev || ratio < prev.ratio) {
          worst.set(n.group, { ratio, frame: t, text: n.text, need, bg, fg });
        }
      }
    }

    for (const g of GROUPS) {
      const w = worst.get(g.key);
      if (!w) {
        /*
         * ABSENCE IS A FINDING, AND IT WAS NOT.
         *
         * This branch used to report "NOT PRESENT ON THE PAGE" and continue,
         * so the gate printed `0 failing element(s)` while measuring one fewer
         * element than it was configured to. It happened for real: replacing
         * the built-on names with a mark changed the class, the selector went
         * stale, and the run went green having stopped looking. An element
         * listed here is expected on this route -- if it is gone, either the
         * page changed or the selector rotted, and both need a person.
         */
        const row = { viewport: vp.name, group: g.key, missing: true, pass: false };
        report.push(row);
        findings.push(row);
        continue;
      }
      const row = {
        viewport: vp.name,
        group: g.key,
        worstRatio: Number(w.ratio.toFixed(2)),
        worstFrameSeconds: w.frame,
        needs: w.need,
        sample: w.text,
        textColor: `rgb(${w.fg.join(',')})`,
        backgroundAtWorstFrame: `rgb(${w.bg.join(',')})`,
        pass: w.ratio >= w.need,
      };
      report.push(row);
      if (!row.pass) findings.push(row);
    }

    process.stdout.write(`  ${vp.name}: ${times.length} frames across ${prepared.duration}s\n`);
  } finally {
    await driver.quit();
  }
}

mkdirSync(OUT, { recursive: true });
writeFileSync(
  join(OUT, 'hero-frame-contrast.json'),
  `${JSON.stringify({ route: ROUTE, intervalSeconds: INTERVAL, report }, null, 2)}\n`,
);

process.stdout.write('\nWORST FRAME PER ELEMENT\n');
process.stdout.write(
  `  ${'viewport'.padEnd(9)}${'element'.padEnd(20)}${'worst'.padStart(7)}${'needs'.padStart(7)}${'at'.padStart(8)}  sample\n`,
);
for (const r of report) {
  if (r.missing) {
    process.stdout.write(
      `  ${r.viewport.padEnd(9)}${r.group.padEnd(20)}   FAIL  NOT PRESENT ON THE PAGE\n`,
    );
    continue;
  }
  process.stdout.write(
    `  ${r.viewport.padEnd(9)}${r.group.padEnd(20)}${`${r.worstRatio}:1`.padStart(7)}${`${r.needs}:1`.padStart(7)}${`${r.worstFrameSeconds}s`.padStart(8)}  ${r.pass ? '' : 'FAIL  '}${r.sample}\n`,
  );
}

process.stdout.write(
  `\n${findings.length} failing element(s). Detail in review/gates/hero-frame-contrast.json\n`,
);

if (PROVE) {
  const canFail = findings.length > 0;
  process.stdout.write(
    canFail
      ? `PROVE: scrim removed, ${findings.length} element(s) failed. The gate can fail.\n`
      : 'PROVE: scrim removed and NOTHING failed. This gate is not measuring the hero.\n',
  );
  process.exit(canFail ? 0 : 1);
}

process.exit(findings.length ? 1 : 0);
