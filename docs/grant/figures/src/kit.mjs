// Shared design system for the grant figures: one canvas, one grid, one type scale.
//
// Every figure is HTML laid out on a 1200 px canvas, printed to PDF by Chrome and converted to SVG
// by pdftocairo, so the text in the published SVG is outlined and renders the same everywhere.
// Coordinates passed to the helpers are canvas pixels inside a figure's content area.

/* global URL */

import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export const FONT_DIR = here('../../../../brand/type/fonts/');
export const LOGO_DIR = here('../../../../brand/logo/svg/');
export const THIRD_PARTY_DIR = here('./logos/');

/** Canvas width in CSS px; the SVG is published at 0.75 of it (900 units), its intended size. */
export const W = 1200;
/** Outer margin, and the left edge of every content coordinate. */
export const M = 48;
/** Usable content width. */
export const CW = W - 2 * M;

/** Brand tokens (brand/color/payvol.tokens.css). Blue is the only accent; ink is neutral. */
export const C = {
  paper: '#FBFCFE',
  white: '#FFFFFF',
  blue: '#2F51ED',
  blue50: '#EEF2FF',
  ink50: '#F6F7FB',
  ink100: '#EEF0F6',
  ink200: '#E3E6F0',
  ink300: '#C9CEDE',
  ink400: '#9AA1B8',
  ink500: '#6B7390',
  ink600: '#4A5170',
  ink700: '#343A54',
  ink900: '#1B1E2E',
};

const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x],
  );

/**
 * Inline markup used in figure copy: `code` sets JetBrains Mono, **strong** sets SemiBold.
 * Everything else is escaped.
 */
export const md = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');

export const css = () => `
@font-face { font-family: Inter; font-weight: 400; src: url('file://${FONT_DIR}Inter-Regular.woff2'); }
@font-face { font-family: Inter; font-weight: 500; src: url('file://${FONT_DIR}Inter-Medium.woff2'); }
@font-face { font-family: Inter; font-weight: 600; src: url('file://${FONT_DIR}Inter-SemiBold.woff2'); }
@font-face { font-family: Inter; font-weight: 700; src: url('file://${FONT_DIR}Inter-Bold.woff2'); }
@font-face { font-family: Bricolage; font-weight: 700; src: url('file://${FONT_DIR}BricolageGrotesque-Bold.woff2'); }
@font-face { font-family: Bricolage; font-weight: 600; src: url('file://${FONT_DIR}BricolageGrotesque-SemiBold.woff2'); }
@font-face { font-family: JBMono; font-weight: 400; src: url('file://${FONT_DIR}JetBrainsMono-Regular.woff2'); }
@font-face { font-family: JBMono; font-weight: 500; src: url('file://${FONT_DIR}JetBrainsMono-Medium.woff2'); }
@page { margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: ${C.paper}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { width: ${W}px; font-family: Inter; color: ${C.ink900}; font-size: 17px; line-height: 1.35;
  font-feature-settings: 'tnum' 1; -webkit-font-smoothing: antialiased; }
code { font-family: JBMono; font-weight: 400; font-size: 1em; letter-spacing: 0; }
strong { font-weight: 600; }
#fig { position: relative; width: ${W}px; padding: 44px ${M}px 40px; background: ${C.paper}; }

/* Header: eyebrow, title, one-line message, Payvol lockup. */
.head { position: relative; padding-right: 170px; margin-bottom: 30px; }
.eyebrow { font-size: 15px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: ${C.ink500}; margin-bottom: 10px; }
h1 { font-family: Bricolage; font-weight: 700; font-size: 38px; line-height: 1.12; letter-spacing: -0.015em; color: ${C.ink900}; text-wrap: balance; }
.sub { margin-top: 10px; font-size: 19px; line-height: 1.4; color: ${C.ink600}; max-width: 930px; text-wrap: pretty; }
.lockup { position: absolute; right: 0; top: 2px; width: 124px; }

/* Content area: everything inside is absolutely positioned on canvas coordinates. */
.stage { position: relative; width: ${CW}px; margin-left: 0; }
.wires { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }

.panel { position: absolute; border-radius: 12px; background: ${C.ink50}; border: 1px solid ${C.ink200}; }
.panel.blue { background: ${C.blue50}; border-color: #DEE6FE; }
.panel.plain { background: transparent; border: 1px solid ${C.ink200}; }
.plabel { position: absolute; font-size: 15px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: ${C.ink500}; white-space: nowrap; }
.plabel.blue { color: ${C.blue}; }

.box { position: absolute; border-radius: 8px; padding: 11px 15px; display: flex; flex-direction: column;
  justify-content: center; overflow: hidden; background: ${C.white}; border: 1.5px solid ${C.ink300}; }
.box.payvol { border: 2px solid ${C.blue}; }
.box.canton { background: ${C.ink900}; border-color: ${C.ink900}; color: ${C.white}; }
.box.canton .b { color: ${C.ink300}; }
.box.state { background: transparent; border: 1.5px dashed ${C.ink400}; }
.box.soft { background: ${C.ink100}; border-color: ${C.ink100}; }
.box.center { align-items: center; text-align: center; }
.box.top { justify-content: flex-start; }
.box .tag { font-family: JBMono; font-size: 15px; font-weight: 500; color: ${C.ink500}; margin-bottom: 3px; }
.box.payvol .tag { color: ${C.blue}; }
.box.canton .tag { color: ${C.ink300}; }
.box .t { font-size: 18px; font-weight: 600; line-height: 1.25; }
.box .b { margin-top: 4px; font-size: 16px; line-height: 1.35; color: ${C.ink600}; }
.box ul { list-style: none; }
.box li { position: relative; padding-left: 14px; margin-top: 4px; font-size: 16px; line-height: 1.35; color: ${C.ink700}; }
.box li::before { content: ''; position: absolute; left: 0; top: 9px; width: 5px; height: 5px; border-radius: 50%; background: ${C.ink400}; }
.box.canton li { color: ${C.ink200}; }

.lbl { position: absolute; transform: translate(-50%, -50%); white-space: nowrap; font-size: 15px; font-weight: 500;
  color: ${C.ink700}; background: ${C.paper}; padding: 1px 6px; border-radius: 4px; line-height: 1.3; }
.lbl.on-panel { background: ${C.ink50}; }
.lbl.on-blue { background: ${C.blue50}; }
.lbl.left { transform: translate(0, -50%); }
.lbl.right { transform: translate(-100%, -50%); }
.txt { position: absolute; font-size: 16px; line-height: 1.4; color: ${C.ink600}; }

.foot { margin-top: 26px; display: flex; flex-direction: column; gap: 10px; }
.legend { display: flex; flex-wrap: wrap; gap: 8px 26px; align-items: center; font-size: 15px; color: ${C.ink600}; }
.legend span.i { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.sw { display: inline-block; width: 22px; height: 16px; border-radius: 4px; background: ${C.white}; border: 1.5px solid ${C.ink300}; }
.sw.payvol { border: 2px solid ${C.blue}; }
.sw.canton { background: ${C.ink900}; border-color: ${C.ink900}; }
.sw.state { background: transparent; border: 1.5px dashed ${C.ink400}; }
.sw.soft { background: ${C.ink100}; border-color: ${C.ink100}; }
.sw.panelblue { background: ${C.blue50}; border-color: #DEE6FE; }
.note { font-size: 15px; line-height: 1.45; color: ${C.ink500}; max-width: 1080px; }
`;

/** A grouping surface with an uppercase label inside its top-left corner. */
export const panel = ({ x, y, w, h, label, tone = '', labelTone = '' }) =>
  `<div class="panel ${tone}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"></div>` +
  (label
    ? `<div class="plabel ${labelTone}" data-check="text" style="left:${x + 18}px;top:${y + 14}px">${md(label)}</div>`
    : '');

/**
 * A card. kind: payvol (blue outline), ext (neutral outline), canton (ink fill), state (dashed),
 * soft (tinted, no outline). `items` renders a bullet list below the title.
 */
export const box = ({ x, y, w, h, kind = 'ext', tag, title, body, items, align = '', id }) =>
  `<div class="box ${kind} ${align}" data-check="box"${id ? ` id="${id}"` : ''} style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">` +
  (tag ? `<div class="tag">${md(tag)}</div>` : '') +
  (title ? `<div class="t">${md(title)}</div>` : '') +
  (body ? `<div class="b">${md(body)}</div>` : '') +
  (items ? `<ul>${items.map((i) => `<li>${md(i)}</li>`).join('')}</ul>` : '') +
  `</div>`;

/** An arrow label centred on (x, y). tone matches the surface under it so it masks the line. */
export const lbl = (x, y, text, tone = '', align = '') =>
  `<div class="lbl ${tone} ${align}" data-check="lbl" style="left:${x}px;top:${y}px">${md(text)}</div>`;

/** Free text block. */
export const txt = ({ x, y, w, text, size, color, weight, align }) =>
  `<div class="txt" data-check="text" style="left:${x}px;top:${y}px;width:${w}px;${size ? `font-size:${size}px;` : ''}${color ? `color:${color};` : ''}${weight ? `font-weight:${weight};` : ''}${align ? `text-align:${align};` : ''}">${md(text)}</div>`;

/**
 * Orthogonal connector through the given points, with an arrowhead at the end (and optionally at
 * the start). dashed marks evidence or a returned result; a solid line is a call or a hand-over.
 */
export const wire = (pts, { dashed = false, both = false, head = true, color = C.ink600 } = {}) => {
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
  const mk = color === C.blue ? 'url(#ahb)' : 'url(#ah)';
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"${dashed ? ' stroke-dasharray="7 5"' : ''}${head ? ` marker-end="${mk}"` : ''}${both ? ` marker-start="${mk}"` : ''}/>`;
};

export const wiresSvg = (h, inner) =>
  `<svg class="wires" width="${CW}" height="${h}" viewBox="0 0 ${CW} ${h}">` +
  `<defs>` +
  `<marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0 L10 5 L0 10 z" fill="${C.ink600}"/></marker>` +
  `<marker id="ahb" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 0 L10 5 L0 10 z" fill="${C.blue}"/></marker>` +
  `</defs>${inner}</svg>`;

/** Legend entries. */
export const lg = {
  payvol: (t = 'Payvol') => `<span class="i"><span class="sw payvol"></span>${md(t)}</span>`,
  ext: (t = 'External system, its own boundary') =>
    `<span class="i"><span class="sw"></span>${md(t)}</span>`,
  canton: (t = 'Canton ledger') => `<span class="i"><span class="sw canton"></span>${md(t)}</span>`,
  state: (t) => `<span class="i"><span class="sw state"></span>${md(t)}</span>`,
  soft: (t) => `<span class="i"><span class="sw soft"></span>${md(t)}</span>`,
  panelblue: (t) => `<span class="i"><span class="sw panelblue"></span>${md(t)}</span>`,
  solid: (t = 'Call or hand-over') =>
    `<span class="i"><svg width="34" height="12"><path d="M1 6 H26" stroke="${C.ink600}" stroke-width="2"/><path d="M24 1 L33 6 L24 11 z" fill="${C.ink600}"/></svg>${md(t)}</span>`,
  dashed: (t = 'Evidence or result returned') =>
    `<span class="i"><svg width="34" height="12"><path d="M1 6 H26" stroke="${C.ink600}" stroke-width="2" stroke-dasharray="7 5"/><path d="M24 1 L33 6 L24 11 z" fill="${C.ink600}"/></svg>${md(t)}</span>`,
  raw: (html) => `<span class="i">${html}</span>`,
};

/** Assemble one figure page. */
export const page = ({ eyebrow, title, sub, stageH, stage, legend, notes = [] }) => `<!doctype html>
<html><head><meta charset="utf-8"><style>${css()}</style></head>
<body><div id="fig">
<div class="head">
  ${eyebrow ? `<div class="eyebrow" data-check="text">${md(eyebrow)}</div>` : ''}
  <h1 data-check="text">${md(title)}</h1>
  ${sub ? `<div class="sub" data-check="text">${md(sub)}</div>` : ''}
  <img class="lockup" src="file://${LOGO_DIR}payvol-lockup-horizontal.svg" alt="Payvol">
</div>
<div class="stage" style="height:${stageH}px">${stage}</div>
${legend || notes.length ? `<div class="foot">${legend ? `<div class="legend" data-check="text">${legend.join('')}</div>` : ''}${notes.map((n) => `<div class="note" data-check="text">${md(n)}</div>`).join('')}</div>` : ''}
</div></body></html>`;
