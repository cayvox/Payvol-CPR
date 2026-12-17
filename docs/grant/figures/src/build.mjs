// Builds the grant proposal figures.
//
//   node docs/grant/figures/src/build.mjs [--out <dir>] [--preview <dir>] [--only <file-stem>]
//
// For each figure in figures.mjs: write the HTML, load it in headless Chrome over the DevTools
// protocol, check the layout (no clipped or overflowing text, no label on top of a card, nothing
// off the canvas, no text below 15 px), print it to a one-page PDF, convert that page to SVG with
// pdftocairo (which outlines the text), then add <title> and <desc>. With --preview, each SVG is
// also rendered back to PNG at 900 px and 1800 px, and a contact sheet of all figures is written.
//
// Needs Google Chrome and pdftocairo (poppler) on the machine; no npm dependencies.

/* global process, URL, WebSocket, Buffer, console */

import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { figures, variants } from './figures.mjs';
import { W } from './kit.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const OUT = resolve(opt('--out', fileURLToPath(new URL('..', import.meta.url))));
const PREVIEW = opt('--preview', null);
const ONLY = opt('--only', null);

const CHROME =
  process.env.CHROME_BIN ??
  [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find(existsSync);
if (!CHROME) throw new Error('Chrome not found; set CHROME_BIN');

const work = mkdtempSync(join(tmpdir(), 'payvol-figs-'));

// ---- minimal DevTools protocol client -------------------------------------------------------
async function launch() {
  const profile = join(work, 'profile');
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--allow-file-access-from-files',
      '--font-render-hinting=none',
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const wsUrl = await new Promise((res, rej) => {
    let buf = '';
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) res(m[1]);
    });
    proc.on('exit', (c) => rej(new Error(`chrome exited ${c}`)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
    } else for (const l of listeners) l(msg);
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((res, rej) => {
      const id = ++seq;
      pending.set(id, { res, rej });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s('Page.enable');
  const loaded = () =>
    new Promise((r) => {
      const l = (m) => {
        if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') {
          listeners.delete(l);
          r();
        }
      };
      listeners.add(l);
    });
  return {
    async open(url, width, height = 800, scale = 1) {
      await s('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: scale,
        mobile: false,
      });
      const done = loaded();
      await s('Page.navigate', { url });
      await done;
      await s('Runtime.evaluate', {
        expression: 'document.fonts.ready.then(() => true)',
        awaitPromise: true,
      });
    },
    async eval(expression) {
      const r = await s('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    },
    async pdf(widthPx, heightPx) {
      const r = await s('Page.printToPDF', {
        paperWidth: widthPx / 96,
        paperHeight: heightPx / 96,
        marginTop: 0,
        marginBottom: 0,
        marginLeft: 0,
        marginRight: 0,
        printBackground: true,
        preferCSSPageSize: false,
        pageRanges: '1',
      });
      return Buffer.from(r.data, 'base64');
    },
    async png(clip) {
      const r = await s('Page.captureScreenshot', {
        format: 'png',
        clip: { ...clip, scale: 1 },
        captureBeyondViewport: true,
      });
      return Buffer.from(r.data, 'base64');
    },
    close() {
      ws.close();
      const exited = new Promise((r) => proc.once('exit', r));
      proc.kill();
      return exited;
    },
  };
}

// ---- layout checks, run inside the page ------------------------------------------------------
const CHECK = `(() => {
  const issues = [];
  const fig = document.getElementById('fig').getBoundingClientRect();
  const R = (el) => el.getBoundingClientRect();
  const name = (el) => (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 48);
  const inter = (a, b, pad = 0) => a.left < b.right - pad && b.left < a.right - pad && a.top < b.bottom - pad && b.top < a.bottom - pad;
  const all = [...document.querySelectorAll('[data-check]')];
  for (const el of all) {
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
      issues.push('overflow: ' + name(el) + ' (' + el.scrollWidth + 'x' + el.scrollHeight + ' in ' + el.clientWidth + 'x' + el.clientHeight + ')');
    const r = R(el);
    if (r.left < fig.left || r.right > fig.right + 0.5 || r.top < fig.top || r.bottom > fig.bottom + 0.5)
      issues.push('off canvas: ' + name(el));
  }
  // every text run in a card must sit inside the card's padding box
  for (const b of document.querySelectorAll('[data-check=box]')) {
    const br = R(b);
    for (const c of b.querySelectorAll('.t,.b,.tag,li')) {
      const cr = R(c);
      if (cr.bottom > br.bottom - 4 || cr.top < br.top + 4) issues.push('tight: ' + name(c) + ' in ' + name(b));
    }
  }
  const boxes = all.filter((e) => e.dataset.check === 'box');
  const lbls = all.filter((e) => e.dataset.check === 'lbl');
  const texts = all.filter((e) => e.dataset.check === 'text');
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if (inter(R(boxes[i]), R(boxes[j]))) issues.push('box overlap: ' + name(boxes[i]) + ' / ' + name(boxes[j]));
  for (const l of lbls) {
    for (const b of boxes) if (inter(R(l), R(b), 1)) issues.push('label on card: ' + name(l) + ' / ' + name(b));
    for (const t of texts) if (inter(R(l), R(t), 1)) issues.push('label on text: ' + name(l) + ' / ' + name(t));
  }
  for (let i = 0; i < lbls.length; i++)
    for (let j = i + 1; j < lbls.length; j++)
      if (inter(R(lbls[i]), R(lbls[j]))) issues.push('label overlap: ' + name(lbls[i]) + ' / ' + name(lbls[j]));
  for (const t of texts) for (const b of boxes) if (inter(R(t), R(b), 1)) issues.push('text on card: ' + name(t) + ' / ' + name(b));
  // smallest rendered font size
  let min = 99, where = '';
  const walk = document.createTreeWalker(document.getElementById('fig'), NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode;
    if (!n.textContent.trim()) continue;
    const fs = parseFloat(getComputedStyle(n.parentElement).fontSize);
    if (fs < min) { min = fs; where = n.textContent.trim().slice(0, 30); }
  }
  if (min < 15) issues.push('text below 15px: ' + min + 'px "' + where + '"');
  return { issues, height: Math.ceil(fig.height), minFont: min };
})()`;

// ---- SVG post-processing ---------------------------------------------------------------------
const xml = (s) =>
  s.replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]);
function finishSvg(svg, { title, desc }) {
  const open = svg.match(/<svg\b[^>]*>/);
  if (!open) throw new Error('no <svg> element');
  // pdftocairo sizes the page in pt; publish it unitless so the intrinsic size is 900 x h.
  const tag = open[0]
    .replace(/\b(width|height)="([\d.]+)pt"/g, '$1="$2"')
    .replace(/^<svg\b/, '<svg role="img" aria-labelledby="fig-title fig-desc"');
  const meta = `\n<title id="fig-title">${xml(title)}</title>\n<desc id="fig-desc">${xml(desc)}</desc>`;
  return roundPaths(svg.replace(open[0], tag + meta));
}

// pdftocairo writes path coordinates with six decimals, most of the file's weight once the text is
// outlined. Two decimals is a hundredth of a unit on a 900-unit-wide figure, below what any
// display resolves, and keeps every figure under 1 MB.
function roundPaths(svg) {
  const round = (n) => {
    const s = Number(n)
      .toFixed(2)
      .replace(/\.?0+$/, '');
    return s === '-0' || s === '' ? '0' : s;
  };
  return svg.replace(
    /(\sd=")([^"]*)"/g,
    (_, pre, d) => `${pre}${d.replace(/-?\d+\.\d+/g, round)}"`,
  );
}

// ---- main --------------------------------------------------------------------------------------
const browser = await launch();
const results = [];
let failed = false;
try {
  mkdirSync(OUT, { recursive: true });
  if (PREVIEW) mkdirSync(PREVIEW, { recursive: true });
  const jobs = [
    ...figures.map((f) => ({ f, dir: OUT })),
    ...(PREVIEW ? variants.map((f) => ({ f, dir: PREVIEW })) : []),
  ];
  for (const { f, dir } of jobs) {
    if (ONLY && !f.file.includes(ONLY)) continue;
    const html = join(work, `${f.file}.html`);
    writeFileSync(html, f.html());
    await browser.open(`file://${html}`, W, 800);
    const { issues, height, minFont } = await browser.eval(CHECK);
    if (issues.length) failed = true;
    const pdf = join(work, `${f.file}.pdf`);
    writeFileSync(pdf, await browser.pdf(W, height));
    const svgPath = join(work, `${f.file}.svg`);
    execFileSync('pdftocairo', ['-svg', '-f', '1', '-l', '1', pdf, svgPath]);
    const svg = finishSvg(readFileSync(svgPath, 'utf8'), f);
    writeFileSync(join(dir, `${f.file}.svg`), svg);
    results.push({ file: f.file, dir, height, minFont, issues, bytes: Buffer.byteLength(svg) });
    console.log(
      `${issues.length ? 'FAIL' : 'ok  '} ${f.file}  ${W}x${height}  min ${minFont}px  ${(Buffer.byteLength(svg) / 1024).toFixed(0)} KB`,
    );
    for (const i of issues) console.log('       ' + i);
  }

  if (PREVIEW) {
    // Render each published SVG back to PNG: at 900 px (how GitHub shows it) and at 2x.
    for (const r of results) {
      const svgUrl = `file://${join(r.dir, r.file + '.svg')}`;
      const h900 = Math.round((r.height * 900) / W);
      for (const [w, h, sfx, scale] of [
        [900, h900, '', 1],
        [900, h900, '@2x', 2],
      ]) {
        const page = join(work, `prev-${r.file}${sfx}.html`);
        writeFileSync(
          page,
          `<html><body style="margin:0;background:#fff"><img src="${svgUrl}" style="display:block;width:${w}px;height:${h}px"></body></html>`,
        );
        await browser.open(`file://${page}`, w, h, scale);
        writeFileSync(
          join(PREVIEW, `${r.file}${sfx}.png`),
          await browser.png({ x: 0, y: 0, width: w, height: h }),
        );
      }
    }
    // Contact sheet: every figure at the same width, in proposal order, with its figure number.
    const order = figures.filter((f) => results.some((r) => r.file === f.file));
    const cell = 560;
    const items = order
      .map((f) => {
        const r = results.find((x) => x.file === f.file);
        return `<figure><img src="file://${join(OUT, f.file + '.svg')}" style="width:${cell}px;height:${Math.round((r.height * cell) / W)}px"><figcaption>Figure ${f.n} · ${f.file.replace('2026-09-Cayvox-', '')}.svg</figcaption></figure>`;
      })
      .join('');
    const sheet = join(work, 'sheet.html');
    writeFileSync(
      sheet,
      `<html><head><style>body{margin:0;padding:24px;background:#E3E6F0;font:14px -apple-system,sans-serif;color:#343A54;width:${cell * 3 + 24 * 4}px}
      .g{columns:3;column-gap:24px}figure{break-inside:avoid;margin:0 0 24px;background:#fff;box-shadow:0 0 0 1px #C9CEDE}img{display:block}figcaption{padding:6px 10px}</style></head>
      <body><div class="g">${items}</div></body></html>`,
    );
    await browser.open(`file://${sheet}`, cell * 3 + 24 * 4, 1000);
    const sh = await browser.eval('Math.ceil(document.body.getBoundingClientRect().height)');
    writeFileSync(
      join(PREVIEW, 'contact-sheet.png'),
      await browser.png({ x: 0, y: 0, width: cell * 3 + 24 * 4, height: sh }),
    );
    writeFileSync(join(PREVIEW, 'layout-report.json'), JSON.stringify(results, null, 2));
  }
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) {
  console.error('layout checks failed');
  process.exitCode = 1;
}
