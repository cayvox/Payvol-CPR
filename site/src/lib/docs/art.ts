/**
 * The picture beside each documentation page's title: one flat ground per
 * section, and on it the thing the page is about, drawn with the same invoice
 * the pages follow. What looks like data in them is: the digests, the code and
 * the line come from the packages, the names and rights from the pages.
 *
 * Each picture is the inside of a 320 by 184 SVG. They say nothing the title and
 * the text do not, so they are hidden from a screen reader.
 */
const INK = '#0b0f1a';
const BLUE = '#2f51ed';
const PINE = '#0d5c4a';
const EMBER = '#cf420b';
const GREY = '#626977';
const LINE = '#e3e6ec';
const OK = '#12794a';
const BAD = '#b3261e';

/** What the pictures take from the packages and the assets. */
export interface Made {
  coin: string;
  /** The dark squares of the request's code, and how many there are on a side. */
  squares: string;
  side: number;
  uri: string;
  digest: string;
  draftDigest: string;
  /** The first characters of the draft request in its one form. */
  canonical: string;
}

/** The ground of each section, by its id. */
export const GROUNDS: Record<string, string> = {
  'get-started': BLUE,
  guides: PINE,
  reference: '#d5dfff',
  concepts: '#ffc53d',
  operate: INK,
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

interface Type {
  size?: number;
  weight?: number;
  fill?: string;
  mono?: boolean;
  anchor?: 'middle' | 'end';
}
const word = (x: number, y: number, text: string, t: Type = {}): string =>
  `<text x="${x}" y="${y}" font-size="${t.size ?? 13}" font-weight="${t.weight ?? 500}" fill="${t.fill ?? INK}"${t.mono ? ' class="is-mono"' : ''}${t.anchor ? ` text-anchor="${t.anchor}"` : ''}>${esc(text)}</text>`;
const box = (
  x: number,
  y: number,
  w: number,
  h: number,
  fill = '#fff',
  r = 12,
  more = '',
): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
const sum = (x: number, y: number, size: number, fill = INK, text = '1,250.00'): string =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" letter-spacing="${-size * 0.045}" fill="${fill}">${text}</text>`;
/** The invoice number as the site always shows it. */
const chip = (x: number, y: number, size = 15, text = 'INV-0045', fill = BLUE, ink = '#fff') =>
  box(x, y, text.length * size * 0.585 + size * 1.1, size * 1.85, fill, size * 0.48) +
  word(x + size * 0.55, y + size * 1.28, text, { size, weight: 700, fill: ink, mono: true });
const northwind = (x: number, y: number, s: number): string =>
  `<g transform="translate(${x} ${y}) scale(${s / 40})"><rect width="40" height="40" rx="10" fill="#0f6b53"/><path d="M20 7.5v17.7l-8.4 6z" fill="#fff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><path d="m20 7.5 8.4 23.7-8.4-6z" fill="#fff" fill-opacity=".5"/></g>`;
const acme = (x: number, y: number, s: number): string =>
  `<g transform="translate(${x} ${y}) scale(${s / 40})"><rect width="40" height="40" rx="10" fill="#d9480f"/><path d="m22 30.5 6.2-10.9 6.2 10.9z" fill="#fff" fill-opacity=".5"/><path fill-rule="evenodd" d="m6.4 30.5 10.4-19.9 10.4 19.9zm7 0L16.8 24l3.4 6.5z" fill="#fff" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></g>`;
const tick = (cx: number, cy: number, r: number, fill = OK, ink = '#fff'): string =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/><path d="m${cx - r * 0.42} ${cy + r * 0.04} ${r * 0.3} ${r * 0.3} ${r * 0.56}-${r * 0.62}" fill="none" stroke="${ink}" stroke-width="${r * 0.2}" stroke-linecap="round" stroke-linejoin="round"/>`;
const cross = (cx: number, cy: number, r: number, fill: string, ink: string): string =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/><path d="m${cx - r * 0.34} ${cy - r * 0.34} ${r * 0.68} ${r * 0.68}m0-${r * 0.68}-${r * 0.68} ${r * 0.68}" stroke="${ink}" stroke-width="${r * 0.2}" stroke-linecap="round"/>`;
const arrow = (x: number, y: number, to: number, ink: string, w = 3): string =>
  `<path d="M${x} ${y}H${to}m-${w * 3}-${w * 3} ${w * 3} ${w * 3}-${w * 3} ${w * 3}" fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const rule = (x: number, y: number, w: number, fill = LINE): string => box(x, y, w, 1, fill, 0);

type Draw = (made: Made) => string;
const coin = (m: Made, x: number, y: number, s: number): string =>
  /* The mark is a disc on a white square; the clip leaves the disc. */
  `<image href="${m.coin}" x="${x}" y="${y}" width="${s}" height="${s}" style="clip-path:circle(48.5%)"/>`;
const code = (m: Made, x: number, y: number, s: number): string =>
  `<path transform="translate(${x} ${y}) scale(${s / m.side})" shape-rendering="crispEdges" d="${m.squares}" fill="${INK}"/>`;

/** A row of a white card: what it is, and what it says. */
const row = (y: number, name: string, value: string, x = 44, end = 276): string =>
  word(x, y, name, { fill: GREY }) + word(end, y, value, { weight: 600, anchor: 'end' });

const ART: Record<string, Draw> = {
  /* ---- get started, on blue ---- */
  '/docs/quickstart': (m) =>
    box(20, 22, 196, 180, '#fff', 14) +
    northwind(36, 38, 30) +
    word(76, 58, 'Northwind Supply', { weight: 600 }) +
    sum(35, 107, 31) +
    coin(m, 169, 84, 25) +
    chip(36, 124, 15) +
    box(192, 96, 112, 112, '#fff', 14, `stroke="${BLUE}" stroke-width="5"`) +
    code(m, 205, 109, 86),
  '/docs/install': () =>
    box(24, 18, 330, 48, '#fff', 12) +
    word(42, 48, 'npm i', { size: 17, mono: true, fill: GREY }) +
    word(106, 48, '@payvol/core', { size: 17, mono: true, weight: 700 }) +
    ['@payvol/qr', '@payvol/cli', '@payvol/conformance']
      .map(
        (name, i) =>
          box(24, 73 + i * 38, 330, 32, '#4c69f1', 9) +
          word(42, 94 + i * 38, name, { size: 14.5, mono: true, fill: '#fff' }),
      )
      .join(''),
  '/docs/read-it-back': (m) =>
    word(26, 42, m.uri.slice(0, 60), { size: 17, mono: true, fill: '#fff' }) +
    box(26, 62, 268, 140, '#fff', 14) +
    row(92, 'Pays', 'Northwind Supply') +
    rule(44, 105, 232) +
    word(44, 127, 'Asks for', { fill: GREY }) +
    word(252, 127, '1,250.00', { weight: 600, anchor: 'end' }) +
    coin(m, 258, 114, 18) +
    rule(44, 140, 232) +
    word(44, 164, 'For invoice', { fill: GREY }) +
    chip(196, 149, 13.5),
  '/docs/watch-a-settlement': (m) =>
    box(24, 24, 206, 90, '#4c69f1', 14) +
    word(42, 52, 'Offered', { fill: '#fff', weight: 600 }) +
    sum(42, 84, 24, '#fff', '1.5') +
    box(74, 70, 222, 130, '#fff', 14, `stroke="${BLUE}" stroke-width="5"`) +
    tick(104, 101, 11) +
    word(124, 106, 'Settled', { weight: 600, size: 15 }) +
    sum(94, 156, 42, INK, '1.5') +
    coin(m, 158, 124, 34),

  /* ---- guides, on green ---- */
  '/docs/guides/invoice': () =>
    box(38, 24, 244, 180, '#fff', 14) +
    northwind(54, 40, 34) +
    word(100, 54, 'Northwind Supply', { size: 12.5, fill: GREY }) +
    word(100, 72, 'Invoice INV-0045', { size: 15, weight: 700 }) +
    rule(54, 90, 212) +
    word(54, 113, 'Due 31 August') +
    word(266, 113, '1,250.00', { weight: 600, anchor: 'end' }) +
    box(54, 130, 212, 40, BLUE, 10) +
    word(160, 155, 'Pay INV-0045', { size: 15, weight: 600, fill: '#fff', anchor: 'middle' }),
  '/docs/guides/wallet': (m) =>
    box(64, 20, 192, 190, INK, 22) +
    northwind(82, 38, 26) +
    word(118, 55, 'Northwind Supply', { size: 12.5, fill: '#fff', weight: 600 }) +
    sum(81, 104, 31, '#fff') +
    coin(m, 214, 81, 25) +
    box(82, 124, 156, 40, '#1b8f56', 12) +
    word(160, 149, 'Approve', { size: 15, weight: 600, fill: '#fff', anchor: 'middle' }),
  '/docs/guides/observe': (m) =>
    [0, 1, 3, 4]
      .map(
        (i) =>
          box(24, 14 + i * 38, 340, 32, '#1f6b58', 8) +
          box(40, 27 + i * 38, 92 - i * 9, 6, '#5d9787', 3) +
          box(220, 27 + i * 38, 64, 6, '#5d9787', 3),
      )
      .join('') +
    box(14, 80, 292, 50, '#fff', 12, `stroke="${PINE}" stroke-width="6"`) +
    chip(28, 92, 14) +
    word(256, 110, '1,250.00', { size: 15, weight: 700, anchor: 'end' }) +
    coin(m, 264, 95, 20),
  '/docs/guides/reconcile': () =>
    box(20, 34, 134, 116, '#fff', 14) +
    word(36, 60, 'Invoice', { fill: GREY }) +
    chip(36, 72, 14) +
    word(36, 129, '1,250.00', { size: 17, weight: 700 }) +
    box(166, 34, 134, 116, EMBER, 14) +
    word(188, 60, 'Payment', { fill: '#fff' }) +
    chip(188, 72, 14, 'INV-0045', '#fff', BLUE) +
    word(188, 129, '1,250.00', { size: 17, weight: 700, fill: '#fff' }) +
    `<circle cx="160" cy="92" r="23" fill="${PINE}"/>` +
    tick(160, 92, 17, '#fff', OK),
  '/docs/guides/exceptions': () =>
    (
      [
        ['1,249.99', 'A cent short'],
        ['1 September', 'A day late'],
        ['1,250.00, again', 'Paid twice'],
        ['1,250.00', 'Another account'],
      ] as const
    )
      .map(
        ([got, why], i) =>
          box(24, 20 + i * 45, 272, 38, '#fff', 10) +
          word(40, 44 + i * 45, got, { weight: 600, size: 14 }) +
          word(280, 44 + i * 45, why, { fill: '#935409', weight: 600, anchor: 'end' }),
      )
      .join(''),
  '/docs/guides/localnet': (m) =>
    box(24, 24, 272, 136, '#fff', 16) +
    rule(60, 82, 200, INK) +
    acme(46, 56, 52) +
    northwind(222, 56, 52) +
    `<circle cx="160" cy="82" r="23" fill="#fff"/>` +
    coin(m, 142, 64, 36) +
    word(160, 141, 'LocalNet', { size: 14, mono: true, weight: 700, anchor: 'middle' }),
  '/docs/guides/cbtc': () =>
    box(40, 26, 240, 180, '#fff', 14) +
    word(60, 56, 'A request for', { fill: GREY, size: 14 }) +
    sum(58, 106, 46, INK, '0.01') +
    word(164, 106, 'CBTC', { size: 22, weight: 700 }) +
    chip(60, 128, 16, 'INV-0001'),
  '/docs/guides/migrate': () =>
    box(24, 44, 108, 96, '#1f6b58', 16) +
    sum(46, 107, 42, '#fff', '0.1') +
    arrow(146, 92, 174, '#fff') +
    box(188, 28, 160, 128, '#fff', 16) +
    sum(210, 106, 62, INK, '0.2') +
    word(212, 134, 'draft', { size: 14, mono: true, fill: GREY }),

  /* ---- reference, on pale blue ---- */
  '/docs/reference/payload': () =>
    box(24, 22, 290, 190, '#fff', 14) +
    (
      [
        ['amount', '"1250.00"'],
        ['reference', '"INV-0045"'],
        ['dueDate', '"2026-08-31"'],
        ['version', '"0.2-draft"'],
      ] as const
    )
      .map(
        ([key, value], i) =>
          word(42, 53 + i * 36, key, { size: 14.5, mono: true, fill: GREY }) +
          word(146, 53 + i * 36, value, {
            size: 14.5,
            mono: true,
            weight: 700,
            fill: i === 1 ? BLUE : INK,
          }) +
          rule(42, 66 + i * 36, 254),
      )
      .join(''),
  '/docs/reference/envelope': (m) =>
    box(48, 62, 224, 160, '#1f3cc4', 14) +
    box(72, 20, 176, 130, '#fff', 10) +
    sum(88, 58, 28) +
    coin(m, 207, 38, 22) +
    chip(88, 72, 14) +
    `<path d="M48 88 160 140 272 88V222H48z" fill="${BLUE}"/>` +
    word(160, 170, 'signer, time, signature', { fill: '#fff', anchor: 'middle' }),
  '/docs/reference/canonical': (m) =>
    (
      [
        [24, ['payee', 'expiry', 'dueDate']],
        [170, ['expiry', 'dueDate', 'payee']],
      ] as const
    )
      .map(
        ([x, keys]) =>
          box(x, 20, 126, 84, '#fff', 12) +
          keys.map((k, i) => word(x + 16, 46 + i * 21, k, { size: 14, mono: true })).join(''),
      )
      .join('') +
    box(24, 118, 330, 42, INK, 12) +
    word(40, 144, m.canonical, { size: 14, mono: true, fill: '#fff' }),
  '/docs/reference/identifier': (m) =>
    [0, 1, 2, 3]
      .map((i) =>
        word(24, 52 + i * 36, m.digest.slice(i * 16, i * 16 + 16), {
          size: 28.4,
          mono: true,
          weight: 700,
          fill: i % 2 ? BLUE : INK,
        }),
      )
      .join(''),
  '/docs/reference/metadata': (m) =>
    box(24, 22, 230, 92, INK, 14) +
    word(42, 48, 'Transfer', { fill: '#cdd3de' }) +
    sum(41, 88, 32, '#fff') +
    coin(m, 178, 64, 26) +
    box(48, 100, 290, 64, '#fff', 12, 'stroke="#d5dfff" stroke-width="5"') +
    word(64, 126, 'payvol.xyz/request-digest', { size: 13, mono: true, fill: GREY }) +
    word(64, 147, `${m.draftDigest.slice(0, 22)}…`, {
      size: 14,
      mono: true,
      weight: 700,
      fill: BLUE,
    }),
  '/docs/reference/record': () =>
    box(40, 14, 240, 200, '#fff', 14) +
    (
      [
        ['Amount', 'exact'],
        ['Timing', 'late'],
        ['Instrument', 'match'],
        ['Receiver', 'match'],
        ['Policy', 'satisfied'],
      ] as const
    )
      .map(
        ([axis, says], i) =>
          word(58, 41 + i * 33, axis, { size: 14, fill: GREY }) +
          word(262, 41 + i * 33, says, {
            size: 14,
            weight: 700,
            anchor: 'end',
            fill: says === 'late' ? '#935409' : OK,
          }) +
          rule(58, 52 + i * 33, 204),
      )
      .join(''),
  '/docs/reference/carriers': (m) =>
    box(20, 36, 112, 112, '#fff', 14) +
    code(m, 33, 49, 86) +
    box(144, 36, 100, 50, BLUE, 14) +
    word(158, 66, 'canton:', { size: 15, mono: true, weight: 700, fill: '#fff' }) +
    `<path d="M150 78v18l16-12z" fill="${BLUE}"/>` +
    `<circle cx="248" cy="116" r="36" fill="${INK}"/>` +
    [9, 17, 25]
      .map(
        (r) =>
          `<path d="M${238 + r * 0.5} ${116 - r * 0.7}a${r} ${r} 0 0 1 0 ${r * 1.4}" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/>`,
      )
      .join(''),
  '/docs/reference/reason-codes': () =>
    ['EXPIRED', 'BAD_AMOUNT', 'UNKNOWN_FIELD', 'MISSING_RECIPIENT']
      .map(
        (name, i) =>
          box(24, 18 + i * 42, 58 + name.length * 9.3, 36, '#fff', 10) +
          cross(44, 36 + i * 42, 9, BAD, '#fff') +
          word(62, 41 + i * 42, name, { size: 15, mono: true, weight: 700 }),
      )
      .join(''),
  '/docs/reference/vectors': () =>
    box(24, 20, 272, 190, '#fff', 14) +
    word(198, 44, 'Ours', { size: 12.5, fill: GREY, anchor: 'middle' }) +
    word(254, 44, 'Yours', { size: 12.5, fill: GREY, anchor: 'middle' }) +
    [1, 2, 3]
      .map(
        (n, i) =>
          rule(42, 56 + i * 40, 236) +
          word(42, 81 + i * 40, `uri-decode-000${n}`, { size: 13, mono: true }) +
          tick(198, 76 + i * 40, 10) +
          tick(254, 76 + i * 40, 10),
      )
      .join(''),

  /* ---- concepts, on yellow ---- */
  '/docs/concepts/off-ledger': (m) =>
    box(76, 18, 168, 82, '#fff', 12) +
    sum(91, 54, 27) +
    coin(m, 206, 34, 22) +
    chip(92, 64, 12.5) +
    box(0, 118, 320, 70, INK, 0) +
    word(24, 149, 'The ledger', { size: 15, weight: 600, fill: '#fff' }) +
    word(296, 149, 'Nothing yet', { size: 14, fill: '#b9c0cd', anchor: 'end' }),
  '/docs/concepts/derived-identifier': (m) =>
    northwind(26, 28, 52) +
    acme(26, 104, 52) +
    [28, 104]
      .map(
        (y) =>
          box(92, y, 204, 52, '#fff', 12) +
          word(110, y + 33, `${m.digest.slice(0, 14)}…`, {
            size: 18.5,
            mono: true,
            weight: 700,
            fill: BLUE,
          }),
      )
      .join('') +
    word(194, 100, '=', { size: 22, weight: 700, anchor: 'middle' }),
  '/docs/concepts/who-can-read': (m) =>
    acme(20, 48, 58) +
    northwind(92, 48, 58) +
    coin(m, 163, 47, 60) +
    `<rect x="237" y="49" width="56" height="56" rx="14" fill="#fff" stroke="${INK}" stroke-width="2"/>` +
    ['Payer', 'Payee', 'Registry', 'Everybody']
      .map((who, i) => word(49 + i * 72, 130, who, { weight: 600, anchor: 'middle' }))
      .join(''),
  '/docs/concepts/seven-verdicts': () =>
    [0, 1, 2, 3, 4, 5, 6]
      .map((i) =>
        i === 3
          ? `<circle cx="160" cy="76" r="17" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="4 4"/>`
          : tick(34 + i * 42, 76, 18, '#fff', INK),
      )
      .join('') +
    `<path d="M160 100v20" stroke="${INK}" stroke-width="2"/>` +
    word(160, 141, 'Not checked', { size: 15, weight: 700, anchor: 'middle' }),
  '/docs/concepts/no-engine': (m) =>
    acme(24, 56, 72) +
    northwind(224, 56, 72) +
    arrow(110, 92, 208, INK, 4) +
    `<circle cx="154" cy="92" r="21" fill="#ffc53d"/>` +
    coin(m, 137, 75, 34),
  '/docs/concepts/compared': () =>
    box(24, 20, 176, 30, '#fff', 9) +
    word(38, 40, 'bitcoin:', { size: 15, mono: true }) +
    box(24, 57, 176, 30, '#fff', 9) +
    word(38, 77, 'ethereum:', { size: 15, mono: true }) +
    box(24, 94, 176, 30, '#fff', 9) +
    word(38, 114, 'solana:', { size: 15, mono: true }) +
    box(24, 131, 272, 34, INK, 10) +
    word(38, 153, 'canton:', { size: 16, mono: true, weight: 700, fill: '#fff' }),

  /* ---- operate, on ink ---- */
  '/docs/operate/versioning': () =>
    word(26, 48, 'The code', { size: 14, fill: '#cdd3de' }) +
    sum(24, 104, 52, '#fff', '0.4.x') +
    box(176, 22, 180, 180, BLUE, 16) +
    word(196, 48, 'The format', { size: 14, fill: '#fff' }) +
    sum(194, 104, 52, '#fff', '0.1'),
  '/docs/operate/node-access': () =>
    box(24, 24, 272, 52, '#fff', 12) +
    word(42, 56, 'CanReadAs', { size: 17, mono: true, weight: 700 }) +
    tick(270, 50, 12) +
    ['CanActAs', 'CanReadAsAnyParty']
      .map(
        (right, i) =>
          box(24, 86 + i * 50, 272, 42, '#232936', 10) +
          word(42, 112 + i * 50, right, { size: 15, mono: true, fill: '#cdd3de' }) +
          cross(270, 107 + i * 50, 10, '#3b4252', '#fff'),
      )
      .join(''),
  '/docs/operate/retention': () =>
    ['April', 'May', 'June', 'July', 'August']
      .map(
        (month, i) =>
          `<rect x="${24 + i * 56}" y="24" width="48" height="48" rx="10" fill="${i < 3 ? 'none' : '#fff'}" stroke="${i < 3 ? '#5b6475' : '#fff'}" stroke-width="1.5"${i < 3 ? ' stroke-dasharray="4 4"' : ''}/>` +
          word(48 + i * 56, 53, month.slice(0, 3), {
            size: 14,
            weight: 600,
            fill: i < 3 ? '#a4acba' : INK,
            anchor: 'middle',
          }),
      )
      .join('') +
    box(24, 88, 272, 120, BLUE, 14) +
    sum(41, 134, 34, '#fff', 'April') +
    word(42, 159, 'In your own record', { size: 14.5, fill: '#fff' }) +
    tick(262, 128, 15, '#fff', BLUE),
  '/docs/operate/security': () =>
    box(56, 34, 208, 132, '#fff', 14) +
    `<path d="m58 40 102 74L262 40" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<image href="/logo/payvol-tile.svg" x="136" y="88" width="48" height="48"/>`,
};

export const PICTURED: readonly string[] = Object.keys(ART);

export function artOf(href: string, made: Made): string {
  const draw = ART[href];
  if (!draw) throw new Error(`docs: ${href} has no picture.`);
  return draw(made);
}
