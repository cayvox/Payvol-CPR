// The thirteen figures of the Payvol Development Fund proposal, in proposal order.
//
// Every label and number here is taken from the proposal text; nothing in a figure may say more
// than the text does. File stems match the proposal's links, so they must not change.
//
// Coordinates are canvas px inside the content area (0..1104 wide, see kit.mjs).

import { existsSync } from 'node:fs';
import {
  C,
  CW,
  page,
  panel,
  box,
  lbl,
  txt,
  wire,
  wiresSvg,
  lg,
  md,
  THIRD_PARTY_DIR,
} from './kit.mjs';

const P = 'payvol';
const E = 'ext';

// ---------------------------------------------------------------------------------------------
// Figure 1: capability comparison
// ---------------------------------------------------------------------------------------------

const ICON = {
  yes: `<svg width="26" height="26" viewBox="0 0 26 26"><path d="M6 13.5 L11 18.5 L20.5 8" fill="none" stroke="${C.ink900}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  part: `<svg width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="8.5" fill="none" stroke="${C.ink900}" stroke-width="2"/><path d="M13 4.5 A8.5 8.5 0 0 0 13 21.5 Z" fill="${C.ink900}"/></svg>`,
  no: `<svg width="26" height="26" viewBox="0 0 26 26"><path d="M8.5 8.5 L17.5 17.5 M17.5 8.5 L8.5 17.5" stroke="${C.ink400}" stroke-width="2.2" stroke-linecap="round"/></svg>`,
  target: `<svg width="34" height="26" viewBox="0 0 34 26"><path d="M5 13.5 L10 18.5 L19.5 8" fill="none" stroke="${C.blue}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M27 4 V12 M23.5 6 L30.5 10 M30.5 6 L23.5 10" stroke="${C.blue}" stroke-width="1.9" stroke-linecap="round"/></svg>`,
};

// Icons, unmodified, from the sources listed in THIRD-PARTY-ASSETS.md. Each file is drawn in the
// same 28 px square box, scaled to fit without changing its proportions, so every row's icon sits
// at the same size and on the same line. A row whose file is absent keeps an empty box, so the
// names stay aligned.
const ICON_BOX = 28;
const LOGOS = {
  bitcoin: { file: 'bitcoin-logo_ios.png' },
  lightning: { file: 'Lightning_Network.svg' },
  ethereum: { file: 'eth-diamond-black.svg' },
  stellar: { file: 'stellar-coingecko-100-original-cropped.jpg' },
  solana: { file: 'solanaLogoMark.svg' },
  canton: { file: 'Canton-Logomark-Black.svg' },
};

const COLS = [
  'Portable request',
  'Wallet handoff',
  'Request integrity / origin',
  'Reusable / interactive',
  'Return / correlation',
  'Intent → execution check',
  'Private reconciliation',
];
// y = defined, p = partial or optional, n = not defined, t = funded delivery target
const ROWS = [
  { key: 'bitcoin', name: 'Bitcoin', std: 'BIP-321', v: 'yynppnn' },
  { key: 'lightning', name: 'Lightning', std: 'BOLT 12', v: 'yypyypn' },
  { key: 'ethereum', name: 'Ethereum', std: 'ERC-681', v: 'yynnnnn' },
  { key: 'stellar', name: 'Stellar', std: 'SEP-0007', v: 'yypnpnn' },
  { key: 'solana', name: 'Solana', std: 'Solana Pay', v: 'yynyypn' },
  { key: 'canton', name: 'Canton today', std: 'CIP-0056 · CIP-0112 · CIP-0103', v: 'npnnnnn' },
  {
    key: 'canton',
    name: 'Canton + Payvol',
    std: 'proposed grant outcome',
    v: 'ttttttt',
    target: true,
  },
];

const fig1 = (withLogos) => () => {
  const slot = withLogos ? ICON_BOX + 16 : 0;
  const labelW = 16 + slot + 252;
  // the last column carries the longest word, so it gets more room
  const lastW = 118;
  const colW = (CW - labelW - lastW) / (COLS.length - 1);
  const colX = (j) => labelW + j * colW;
  const colWidth = (j) => (j === COLS.length - 1 ? lastW : colW);
  const headH = 74;
  const rowH = 64;
  const gap = 8;
  let s = '';
  COLS.forEach((c, i) => {
    s += `<div class="txt" data-check="text" style="left:${colX(i) + 4}px;top:0;width:${colWidth(i) - 8}px;height:${headH - 10}px;display:flex;align-items:flex-end;justify-content:center;text-align:center;font-size:15px;font-weight:600;color:${C.ink700};line-height:1.25">${md(c)}</div>`;
  });
  ROWS.forEach((r, i) => {
    const y = headH + i * (rowH + gap);
    s += `<div class="panel ${r.target ? 'blue' : 'plain'}" style="left:0;top:${y}px;width:${CW}px;height:${rowH}px;${r.target ? `border:2px solid ${C.blue};` : `background:${C.white};`}"></div>`;
    const logo =
      withLogos && LOGOS[r.key] && existsSync(THIRD_PARTY_DIR + LOGOS[r.key].file)
        ? LOGOS[r.key]
        : null;
    if (withLogos)
      s += `<div style="position:absolute;left:16px;top:${y}px;width:${slot}px;height:${rowH}px;display:flex;align-items:center">${logo ? `<img src="file://${THIRD_PARTY_DIR}${logo.file}" style="width:${ICON_BOX}px;height:${ICON_BOX}px;object-fit:contain;display:block">` : ''}</div>`;
    s += `<div class="txt" data-check="text" style="left:${16 + slot}px;top:${y + 6}px;width:${labelW - slot - 24}px;height:${rowH - 12}px;display:flex;flex-direction:column;justify-content:center;color:${C.ink900}"><div style="font-size:18px;font-weight:600;line-height:1.25">${md(r.name)}</div><div style="font-size:15px;color:${r.target ? C.blue : C.ink500}">${md(r.std)}</div></div>`;
    [...r.v].forEach((v, j) => {
      const k = { y: 'yes', p: 'part', n: 'no', t: 'target' }[v];
      s += `<div style="position:absolute;left:${colX(j)}px;top:${y}px;width:${colWidth(j)}px;height:${rowH}px;display:flex;align-items:center;justify-content:center">${ICON[k]}</div>`;
    });
  });
  const stageH = headH + ROWS.length * (rowH + gap) - gap;
  const icon = (k) => `<span style="display:inline-flex">${ICON[k]}</span>`;
  const notes = [
    'Each ✓* applies to the versioned profile and wallet or custody path whose conformance has been demonstrated; it does not claim universal support across every Canton integration.',
  ];
  if (withLogos)
    notes.push(
      'Logos are trademarks of their respective owners. Lightning icon by Ole Henrik Skogstrøm, CC BY-SA 4.0.',
    );
  return page({
    eyebrow: 'Capability comparison',
    title: 'What payment-request standards define, and what Payvol adds on Canton',
    sub: 'Only what each linked standard itself defines. ✕ means the named standard does not specify it, not that the ecosystem cannot implement it.',
    stageH,
    stage: s,
    legend: [
      lg.raw(`${icon('yes')}Defined`),
      lg.raw(`${icon('part')}Partial or optional`),
      lg.raw(`${icon('no')}Not defined by the named standard`),
      lg.raw(`${icon('target')}Funded delivery target, subject to milestone acceptance evidence`),
    ],
    notes,
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 2: where Payvol fits
// ---------------------------------------------------------------------------------------------

const colHead = (x, w, text, blue = false) =>
  `<div class="plabel ${blue ? 'blue' : ''}" data-check="text" style="left:${x}px;top:0">${md(text)}</div>` +
  `<div style="position:absolute;left:${x}px;top:28px;width:${w}px;height:2px;background:${blue ? C.blue : C.ink200}"></div>`;

const fig2 = () => {
  const H = 716;
  const pw = 170;
  const ph = 138;
  let s = '';
  s += colHead(0, 232, 'Who requests');
  s += colHead(300, 460, 'Payvol · open specification and modules', true);
  s += colHead(880, 224, 'Separate owners');
  // requesters; the three signing requesters share one bus into Express intent (mid y 196)
  s += box({ x: 0, y: 60, w: 232, h: 86, title: 'Supplier ERP', body: 'receivables · invoice' });
  s += box({ x: 0, y: 163, w: 232, h: 72, title: 'Merchant checkout', body: 'point of sale' });
  s += box({
    x: 0,
    y: 246,
    w: 232,
    h: 72,
    title: 'Treasury requestor',
    body: 'approved obligation',
  });
  s += box({
    x: 0,
    y: 453,
    w: 232,
    h: 124,
    title: 'Business record updated',
    body: 'from `ReconciliationResult`',
  });
  s += box({
    x: 0,
    y: 600,
    w: 232,
    h: 104,
    title: 'API resource server',
    body: 'x402 requirement\n(represented, unsigned)',
  });
  // Payvol
  s += box({
    x: 300,
    y: 130,
    w: pw,
    h: ph,
    kind: P,
    title: 'Express intent',
    body: 'signed, portable, canonical digest',
  });
  s += box({
    x: 590,
    y: 130,
    w: pw,
    h: ph,
    kind: P,
    title: 'Verify before signing',
    body: 'trust results · clear-signing guard',
  });
  s += box({
    x: 590,
    y: 446,
    w: pw,
    h: ph,
    kind: P,
    title: 'Reconcile outcome',
    body: 'exact digest · verified evidence',
  });
  s += box({
    x: 300,
    y: 586,
    w: pw,
    h: ph,
    kind: P,
    title: 'Represent x402 objects',
    body: 'PV-12 mapping only',
  });
  // owners
  s += box({
    x: 880,
    y: 130,
    w: 224,
    h: ph,
    title: 'Payer wallet / custody',
    body: 'authorizes and signs',
  });
  s += box({
    x: 880,
    y: 316,
    w: 224,
    h: 92,
    kind: 'canton',
    title: 'Canton settlement',
    body: 'Token Standard',
  });
  s += box({
    x: 880,
    y: 586,
    w: 224,
    h: ph,
    title: 'x402 facilitator',
    body: 'verifies, relays and settles',
  });
  let w = '';
  w += wire(
    [
      [232, 103],
      [266, 103],
      [266, 282],
      [232, 282],
    ],
    { head: false },
  );
  w += wire([
    [232, 199],
    [300, 199],
  ]);
  w += wire([
    [470, 199],
    [590, 199],
  ]);
  w += wire([
    [760, 199],
    [880, 199],
  ]);
  w += wire([
    [992, 268],
    [992, 316],
  ]);
  w += wire(
    [
      [880, 362],
      [825, 362],
      [825, 515],
      [760, 515],
    ],
    { dashed: true },
  );
  w += wire(
    [
      [590, 515],
      [232, 515],
    ],
    { dashed: true },
  );
  w += wire([
    [232, 652],
    [300, 652],
  ]);
  w += wire(
    [
      [880, 652],
      [470, 652],
    ],
    { dashed: true },
  );
  s += wiresSvg(H, w);
  s += lbl(530, 199, 'signed intent');
  s += lbl(820, 199, 'checked\npayload + hash');
  s += lbl(992, 292, 'signed execution');
  s += lbl(825, 427, "payee's authorized evidence");
  s += lbl(411, 515, '`ReconciliationResult`');
  s += lbl(675, 652, 'facilitator-reported result');
  return page({
    eyebrow: 'Architecture',
    title: 'Where Payvol fits',
    sub: "A shared payment language between the requesting application and the payer's wallet, settled by the Token Standard on Canton.",
    stageH: H,
    stage: s,
    legend: [lg.payvol(), lg.ext(), lg.canton(), lg.solid(), lg.dashed()],
    notes: [
      'Applications adopt the modules they need. Wallet authorization, Canton settlement and x402 verification, relay and settlement keep their own boundaries; an x402 requirement is represented in Payvol terms, never signed as a Payvol intent.',
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 3: what exists today, and what the grant adds
// ---------------------------------------------------------------------------------------------

const fig3 = () => {
  const w = 252;
  const g = 32;
  const H = 676;
  const xs = [0, w + g, 2 * (w + g), 3 * (w + g)];
  const col = (i, kind, tag, title, body, items) =>
    box({ x: xs[i], y: 0, w, h: H, kind, tag, title, body, items, align: 'top' });
  let s = '';
  s += col(
    0,
    'soft',
    'Today · Milestone 0',
    'Built and tested',
    'self-funded, live at submission',
    [
      'Sealed v0.1 format and v0.2 draft data model',
      '`@payvol/core`, `qr`, `conformance` and `cli` on npm, 0.4.0, Apache-2.0',
      'Public repository `cayvox/Payvol-CPR` on GitHub',
      'Project site and web playground at `payvol.xyz`',
      'DevNet reference path: prepare, sign, execute, `updateId`, payee-side correlation metadata',
      'LocalNet payment captured and replayed by the tests',
      'cBTC payment on DevNet, Loop to Walley, matched by the reconciler',
      '**148** conformance vectors · **1,908** tests',
    ],
  );
  s += col(1, P, 'Step 1 · Milestone 1', 'Core Protocol v1', 'Freeze the shared language', [
    'Object model, canonicalization and security envelope frozen',
    'Separate integrity, key and payee-identity results',
    'JSON, URI, QR, link and NDEF transports with one digest',
    'Threat and privacy model; migration from v0.1 and v0.2-draft',
    'v1.0 npm packages and language-neutral vectors',
    'Second-language reference validator',
  ]);
  s += col(
    2,
    P,
    'Step 2 · Milestone 2',
    'Canton execution and lifecycle',
    'Turn a valid intent into safe settlement',
    [
      'Wallet handoff and fixed-receive direct-transfer profile',
      'Clear-signing guard over the actual transaction',
      'Allocation handoff profile for an external executor',
      '`PaymentResponse` lifecycle and exact-digest reconciliation',
      'Reference invoice and AP flow on a Canton test environment',
      'Capability report for the reference signing path',
    ],
  );
  s += col(
    3,
    P,
    'Step 3 · Milestone 3',
    'Operations, bridges and adoption',
    'Complete the operational surface',
    [
      'Self-hostable resolver with atomic single-use claims',
      'Signed notifications and webhooks',
      'ISO 20022 Request-to-Pay converter prototype',
      'x402 representation mapping, version-pinned',
      'Integration handbook and 12-month maintenance plan',
      'Draft CIP submission to `canton-foundation/cips`',
      'Offer to move the repositories to the Canton Foundation',
      'Seven independent integrations',
      'External security audit before suite v1.0',
    ],
  );
  let wr = '';
  for (let i = 0; i < 3; i++)
    wr += wire([
      [xs[i] + w + 4, 40],
      [xs[i + 1] - 4, 40],
    ]);
  s += wiresSvg(H, wr);
  return page({
    eyebrow: 'Proof of work and plan',
    title: 'What exists today, and what the grant adds',
    sub: 'The foundation is built and tested. The grant turns it into a stable, supported v1 protocol in three steps.',
    stageH: H,
    stage: s,
    legend: [lg.soft('Delivered and tested'), lg.payvol('Grant deliverable')],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 4: Core Protocol and execution profiles
// ---------------------------------------------------------------------------------------------

const fig4 = () => {
  const H = 488;
  let s = '';
  s += colHead(0, 440, 'Core Protocol v1 · frozen at Milestone 1', true);
  s += colHead(640, 464, 'Canton execution profiles · Milestone 2', true);
  s += box({
    x: 0,
    y: 60,
    w: 440,
    h: 96,
    kind: P,
    title: 'Objects and canonicalization',
    body: '`PaymentIntent` · `Offer` · `PaymentOption` · deterministic digest',
  });
  s += box({
    x: 0,
    y: 168,
    w: 440,
    h: 96,
    kind: P,
    title: 'Security envelope and trust results',
    body: 'integrity · key verification · payee binding, reported separately',
  });
  s += box({
    x: 0,
    y: 276,
    w: 440,
    h: 96,
    kind: P,
    title: 'Profile identifier and registry contract',
    body: 'references a profile; unknown profiles fail closed',
  });
  s += box({
    x: 0,
    y: 384,
    w: 440,
    h: 96,
    kind: P,
    title: 'Core conformance vectors',
    body: 'language-neutral, positive and negative',
  });
  s += box({
    x: 640,
    y: 60,
    w: 240,
    h: 140,
    kind: P,
    tag: 'versioned',
    title: 'Fixed-receive direct transfer',
    body: 'prepared execution checked by PV-08',
  });
  s += box({
    x: 640,
    y: 224,
    w: 240,
    h: 140,
    kind: P,
    tag: 'versioned',
    title: 'Allocation handoff',
    body: 'represented and handed to the executor',
  });
  s += box({
    x: 920,
    y: 224,
    w: 184,
    h: 140,
    title: 'Settlement application / executor',
    body: 'owns the settlement',
  });
  s += box({
    x: 640,
    y: 380,
    w: 464,
    h: 108,
    kind: 'soft',
    title: 'Shared per profile',
    body: 'compatibility manifest · extractor · profile vectors',
  });
  let w = '';
  w += wire([
    [440, 324],
    [540, 324],
    [540, 130],
    [640, 130],
  ]);
  w += wire([
    [540, 294],
    [640, 294],
  ]);
  w += wire([
    [880, 294],
    [920, 294],
  ]);
  s += wiresSvg(H, w);
  s += lbl(540, 212, 'profile reference');
  return page({
    eyebrow: 'Proposed v1 architecture',
    title: 'A stable Core, versioned execution profiles',
    sub: 'The Core language is frozen once. Canton execution rules ship as separately versioned profiles, joined to the Core only by the profile registry.',
    stageH: H,
    stage: s,
    legend: [
      lg.payvol(),
      lg.ext('External owner'),
      lg.soft('Shared by every profile'),
      lg.solid('Reference or hand-over'),
    ],
    notes: [
      'The Core defines the signed `Offer` and its resolution contract; the stateful resolver in Milestone 3 implements issuance and claims.',
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 5: clear-signing guard
// ---------------------------------------------------------------------------------------------

const fig5 = () => {
  const gx = 120;
  const gw = 560;
  const gh = 80;
  const step = 112;
  const g0 = 140;
  const gates = [
    [
      'Trusted manifest and supported profile?',
      'listed in the release-authenticated compatibility manifest',
    ],
    [
      'Allowed transaction structure?',
      'only actions the profile permits, including fee and change',
    ],
    ['Critical fields independently extractable?', 'never taken from a builder-supplied summary'],
    [
      'Payee, amount, instrument and scope match?',
      'also account, execution method, network and synchronizer',
    ],
    ['Execution deadline within intent expiry?', '`executeBefore` no later than the intent expiry'],
    [
      'Checked hash bound to the signable payload?',
      'derived independently; what was checked is what gets signed',
    ],
  ];
  const last = g0 + (gates.length - 1) * step;
  const ry = last + gh + 40;
  const H = ry + 84;
  let s = '';
  s += box({
    x: 0,
    y: 0,
    w: 340,
    h: 92,
    kind: 'soft',
    title: 'Validated intent + accepted option',
    body: 'from PV-01, PV-02, PV-03',
  });
  s += box({
    x: 382,
    y: 0,
    w: 340,
    h: 92,
    kind: 'soft',
    title: 'Actual prepared transaction',
    body: "and its context, from the participant's Ledger API",
  });
  s += box({
    x: 764,
    y: 0,
    w: 340,
    h: 92,
    kind: 'soft',
    title: 'Compatibility manifest',
    body: 'release-authenticated, content-addressed',
  });
  gates.forEach(
    ([t, b], i) =>
      (s += box({ x: gx, y: g0 + i * step, w: gw, h: gh, kind: P, title: t, body: b })) +
      (s += `<div class="txt" data-check="text" style="left:${gx - 46}px;top:${g0 + i * step + gh / 2 - 17}px;width:34px;height:34px;border-radius:17px;border:2px solid ${C.blue};color:${C.blue};font-family:JBMono;font-weight:500;font-size:16px;display:flex;align-items:center;justify-content:center">${i + 1}</div>`),
  );
  s += box({
    x: 820,
    y: g0,
    w: 284,
    h: last + gh - g0,
    kind: 'state',
    title: 'Fail closed: do not authorize through this profile',
    body: 'a stable result such as `UNSUPPORTED_EXECUTION` or `INDETERMINATE_SUMMARY`, before the payer signs',
    items: [
      'unknown package or profile',
      'altered or stale manifest',
      'field not extractable',
      'any mismatch',
      'deadline later than expiry',
      'appended action or replaced hash',
    ],
  });
  s += box({
    x: gx,
    y: ry,
    w: gw,
    h: 84,
    kind: P,
    title: 'Verified `PreparedExecutionSummary` + checked hash',
    body: 'display model bound to the exact signable payload',
  });
  s += box({
    x: 820,
    y: ry,
    w: 284,
    h: 84,
    title: 'Wallet / custody',
    body: 'authorizes, its own boundary',
  });
  let w = '';
  w += wire(
    [
      [170, 92],
      [170, 116],
      [934, 116],
      [934, 92],
    ],
    { head: false },
  );
  w += wire(
    [
      [552, 92],
      [552, 116],
    ],
    { head: false },
  );
  w += wire([
    [400, 116],
    [400, g0],
  ]);
  gates.forEach((_, i) => {
    const y = g0 + i * step;
    w += wire([
      [gx + gw, y + gh / 2],
      [820, y + gh / 2],
    ]);
    w += wire([
      [400, y + gh],
      [400, i === gates.length - 1 ? ry : y + step],
    ]);
  });
  w += wire([
    [gx + gw, ry + 42],
    [820, ry + 42],
  ]);
  s += wiresSvg(H, w);
  gates.forEach((_, i) => {
    const y = g0 + i * step;
    s += lbl(750, y + gh / 2, 'no');
    s += lbl(400, y + gh + (i === gates.length - 1 ? 20 : 16), 'yes');
  });
  s += lbl(750, ry + 42, 'to sign');
  return page({
    eyebrow: 'Proposed v1 · PV-08, Milestone 2',
    title: 'Verify the transaction the payer will sign',
    sub: 'A matching summary is not enough. Every gate must pass on the actual transaction; unknown or unextractable inputs fail closed.',
    stageH: H,
    stage: s,
    legend: [
      lg.soft('Input'),
      lg.payvol('Payvol check'),
      lg.state('Fail-closed result'),
      lg.ext('Wallet, its own boundary'),
    ],
    notes: [
      'Rebuilding or changing the signable payload invalidates the check. Payee identity binding is evaluated separately by PV-03.',
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 6: reconciliation
// ---------------------------------------------------------------------------------------------

const fig6 = () => {
  const bw = 190;
  const bg = 38.5;
  const x = (i) => i * (bw + bg);
  const H = 544;
  let s = '';
  s += box({
    x: x(0),
    y: 0,
    w: bw,
    h: 140,
    kind: 'canton',
    title: 'Authorized ledger observation',
    body: "the payee's own update stream",
  });
  s += box({
    x: x(1),
    y: 0,
    w: bw,
    h: 140,
    kind: P,
    title: 'Read the correlation',
    body: 'digest + profile id from the transfer metadata',
  });
  s += box({
    x: x(2),
    y: 0,
    w: bw,
    h: 140,
    kind: P,
    title: 'Locate the exact intent',
    body: 'off-ledger, by digest only',
  });
  s += box({
    x: x(3),
    y: 0,
    w: bw,
    h: 140,
    kind: P,
    title: 'Resolve and deduplicate',
    body: 'profile-defined settlement evidence',
  });
  s += box({
    x: x(4),
    y: 0,
    w: bw,
    h: 140,
    kind: P,
    title: 'Classify the outcome',
    body: 'one of eleven classes',
  });
  // evidence states
  s += panel({
    x: 0,
    y: 208,
    w: 360,
    h: 336,
    tone: 'plain',
    label: 'Evidence states, not classes',
  });
  s += box({
    x: 18,
    y: 252,
    w: 324,
    h: 112,
    kind: 'state',
    title: 'Pending acceptance',
    body: 'instruction created, acceptance not yet linked: not counted as settled',
  });
  s += box({
    x: 18,
    y: 380,
    w: 324,
    h: 112,
    kind: 'state',
    title: 'Already observed',
    body: 'the same `updateId` read again: not new evidence',
  });
  // classes
  const cx = 418;
  s += panel({ x: 400, y: 208, w: 704, h: 336, tone: 'plain' });
  s += `<div class="plabel" data-check="text" style="left:${cx}px;top:222px">Eleven outcome classes · <span style="text-transform:none;letter-spacing:0;font-family:JBMono;font-weight:500">ReconciliationResult</span></div>`;
  const groups = [
    ['Amount', ['exact', 'partial', 'overpaid']],
    ['Destination', ['wrong-account', 'wrong-instrument']],
    ['Repetition and timing', ['duplicate', 'late', 'expired']],
    ['Execution', ['failed', 'indeterminate']],
    ['No correlation', ['uncorrelated']],
  ];
  groups.forEach(([g, cls], i) => {
    const y = 260 + i * 54;
    s += txt({ x: cx, y: y + 10, w: 190, text: g, size: 16, color: C.ink600, weight: 500 });
    let cxx = cx + 200;
    for (const c of cls) {
      const cw = Math.round(c.length * 9.7 + 34);
      s += `<div class="box center" data-check="box" style="left:${cxx}px;top:${y}px;width:${cw}px;height:42px;padding:0 12px"><div class="t" style="font-family:JBMono;font-weight:500;font-size:16px">${c}</div></div>`;
      cxx += cw + 12;
    }
  });
  let w = '';
  for (let i = 0; i < 4; i++)
    w += wire(
      [
        [x(i) + bw, 70],
        [x(i + 1), 70],
      ],
      { dashed: i === 0 },
    );
  w += wire([
    [x(4) + bw / 2, 140],
    [x(4) + bw / 2, 208],
  ]);
  w += wire(
    [
      [x(3) + bw / 2, 140],
      [x(3) + bw / 2, 174],
      [180, 174],
      [180, 208],
    ],
    { dashed: true },
  );
  s += wiresSvg(H, w);
  s += lbl(480, 174, 'recognized, not counted again');
  return page({
    eyebrow: 'Proposed v1 · PV-09, Milestone 2',
    title: 'From ledger evidence to a classified outcome',
    sub: "The digest says which intent to look at. The profile's settlement evidence says what happened.",
    stageH: H,
    stage: s,
    legend: [
      lg.canton(),
      lg.payvol('Payvol reconciler'),
      lg.ext('Outcome class'),
      lg.state('Evidence state'),
      lg.solid('Next step'),
      lg.dashed('Evidence'),
    ],
    notes: [
      'A settlement with no valid Payvol digest is reported as uncorrelated and is never assigned to an intent by account, amount or timing similarity.',
      'Distinct confirmed settlements on one digest aggregate as partial or overpaid evidence only for the requested destination and instrument.',
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 7: ISO 20022 Request-to-Pay
// ---------------------------------------------------------------------------------------------

const fig7 = () => {
  const H = 640;
  let s = '';
  s += colHead(0, CW, 'ISO 20022 Request-to-Pay');
  s += box({ x: 0, y: 50, w: 230, h: 150, title: 'Creditor / payee', body: 'issues the request' });
  s += box({ x: 874, y: 50, w: 230, h: 150, title: 'Debtor / payer', body: 'accepts or declines' });
  s += box({
    x: 0,
    y: 256,
    w: CW,
    h: 70,
    kind: 'soft',
    title: '`pacs.008` credit transfer, a separate message',
    body: 'follows acceptance and is linked to the request by the agreed end-to-end reference',
  });
  s += colHead(0, CW, '', true).replace('top:28px', 'top:390px');
  s += `<div class="plabel blue" data-check="text" style="left:0;top:362px">Payvol · PV-12 converter prototype, documented subset</div>`;
  const rows = [
    ['`pain.013` request', '`PaymentIntent`'],
    ['`pain.014` response', '`PaymentResponse`'],
    ['`pacs.008` end-to-end reference', 'reference to the separate transfer'],
    ['creditor cancellation request', 'its own payee-side path'],
  ];
  rows.forEach(([a, b], i) => {
    const y = 412 + i * 58;
    s += box({ x: 0, y, w: 330, h: 46, title: a, align: 'center' });
    s += box({ x: 430, y, w: 330, h: 46, kind: P, title: b, align: 'center' });
  });
  s += box({
    x: 820,
    y: 412,
    w: 284,
    h: 220,
    kind: P,
    title: 'Loss report',
    body: 'every lossy or unsupported field is reported, never silently discarded',
  });
  let w = '';
  w += wire([
    [230, 90],
    [874, 90],
  ]);
  w += wire(
    [
      [874, 130],
      [230, 130],
    ],
    { dashed: true },
  );
  w += wire([
    [230, 170],
    [874, 170],
  ]);
  w += wire([
    [989, 200],
    [989, 256],
  ]);
  rows.forEach(
    (_, i) =>
      (w += wire(
        [
          [330, 435 + i * 58],
          [430, 435 + i * 58],
        ],
        { both: true },
      )),
  );
  s += wiresSvg(H, w);
  s += lbl(552, 90, '`pain.013` · Request-to-Pay');
  s += lbl(552, 130, '`pain.014` · response');
  s += lbl(552, 170, 'cancellation request · separate message');
  s += lbl(989, 228, 'after acceptance');
  return page({
    eyebrow: 'Proposed · PV-12, Milestone 3',
    title: 'Request, response and credit transfer stay separate',
    sub: 'ISO 20022 links three different messages by reference. The PV-12 converter maps a documented subset of them to Payvol, in both directions.',
    stageH: H,
    stage: s,
    legend: [
      lg.ext('ISO 20022 party or message'),
      lg.payvol('Payvol object'),
      lg.soft('Separate credit transfer'),
      lg.solid('Request'),
      lg.dashed('Response'),
    ],
    notes: ['Accepting a request with `pain.014` is not settlement.'],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 8: modules
// ---------------------------------------------------------------------------------------------

const fig8 = () => {
  const cw = 200;
  const cg = 26;
  const c = (i) => i * (cw + cg);
  const mid = (i) => c(i) + cw / 2;
  const r1 = 0;
  const r2 = 228;
  const r3 = 448;
  const r4 = 660;
  const r5 = 832;
  const H = r5 + 150;
  const m = (col, y, tag, title, body, h = 140) =>
    box({ x: c(col), y, w: cw, h, kind: P, tag, title, body });
  const x = (col, y, title, body, h = 140, kind = E) =>
    box({ x: c(col), y, w: cw, h, kind, title, body });
  let s = '';
  // row 1: services that issue or map intents
  s += box({
    x: 0,
    y: r1,
    w: 186,
    h: 146,
    title: 'State provider',
    body: 'application or ledger state',
  });
  s += box({
    x: c(1),
    y: r1,
    w: cw,
    h: 146,
    kind: P,
    tag: 'PV-10 · M3',
    title: 'Resolver and status',
    body: 'Offer to signed intent; atomic claims',
  });
  s += box({
    x: c(3),
    y: r1,
    w: cw,
    h: 146,
    kind: P,
    tag: 'PV-12 · M3',
    title: 'Institutional adapters',
    body: 'ISO 20022 prototype; x402 mapping',
  });
  s += box({
    x: 918,
    y: r1,
    w: 186,
    h: 146,
    title: 'ISO 20022 systems · x402 facilitator',
    body: 'outside Payvol',
  });
  // row 2: Core
  s += m(0, r2, 'PV-04 · M1', 'Portable transports', 'JSON, URI, QR, link, NFC');
  s += m(1, r2, 'PV-01 · M1', 'Intent and Offer model', 'outcome, options, rules');
  s += m(2, r2, 'PV-02 · M1', 'Canonicalization', 'deterministic digest');
  s += m(3, r2, 'PV-03 · M1', 'Trust and identity', 'integrity, key, payee');
  // row 3: execution
  s += m(0, r3, 'PV-06 · M2', 'Wallet handoff', 'intent + selected option');
  s += m(1, r3, 'PV-07 · M2', 'Execution profiles', 'transfer; allocation');
  s += m(2, r3, 'PV-08 · M2', 'Clear-signing guard', 'actual transaction');
  s += x(3, r3, 'Wallet / custody', 'authorizes and signs');
  s += x(4, r3, 'Settlement executor', 'owns allocation');
  // row 4: outcome
  s += x(0, r4, 'Business system', 'record updated');
  s += m(1, r4, 'PV-11 · M3', 'Notifications', 'signed, idempotent');
  s += m(2, r4, 'PV-09 · M2', 'Lifecycle and reconciliation', null);
  s += x(3, r4, 'Canton ledger', "authorized, payee's view", 140, 'canton');
  // row 5: cross-cutting
  s += box({
    x: 0,
    y: r5,
    w: CW,
    h: 150,
    kind: P,
    tag: 'PV-05 · M1, extended in M2 · cross-cutting',
    title: 'Conformance and tooling',
    items: [
      'M1: language-neutral Core vectors for PV-01 to PV-04, conformance runner and CLI',
      'M2: execution-profile suites and negative-case vectors for PV-06 to PV-09',
      'M3 in CI: resolver job, notification vectors, ISO 20022 round-trip tests, x402 mapping tests',
    ],
  });
  let w = '';
  w += wire(
    [
      [186, 73],
      [c(1), 73],
    ],
    { both: true },
  );
  w += wire(
    [
      [c(3) + cw, 73],
      [918, 73],
    ],
    { both: true },
  );
  w += wire([
    [mid(1), 146],
    [mid(1), 170],
    [mid(0), 170],
    [mid(0), r2],
  ]);
  w += wire([
    [mid(3), 146],
    [mid(3), 200],
    [c(1) + 150, 200],
    [c(1) + 150, r2],
  ]);
  for (let i = 0; i < 3; i++)
    w += wire([
      [c(i) + cw, r2 + 70],
      [c(i + 1), r2 + 70],
    ]);
  w += wire([
    [mid(3), r2 + 140],
    [mid(3), 394],
    [mid(0), 394],
    [mid(0), r3],
  ]);
  for (let i = 0; i < 3; i++)
    w += wire([
      [c(i) + cw, r3 + 70],
      [c(i + 1), r3 + 70],
    ]);
  w += wire([
    [mid(1), r3],
    [mid(1), 424],
    [mid(4), 424],
    [mid(4), r3],
  ]);
  w += wire([
    [mid(3), r3 + 140],
    [mid(3), r4],
  ]);
  w += wire(
    [
      [c(3), r4 + 70],
      [c(2) + cw, r4 + 70],
    ],
    { dashed: true },
  );
  w += wire([
    [c(2), r4 + 70],
    [c(1) + cw, r4 + 70],
  ]);
  w += wire([
    [c(1), r4 + 70],
    [c(0) + cw, r4 + 70],
  ]);
  s += wiresSvg(H, w);
  s += lbl(213, 170, 'signed resolved intent');
  s += lbl(540, 200, 'mapped objects into Core validation');
  s += lbl(440, 394, 'verified intent');
  s += lbl(890, 424, 'allocation handoff');
  s += lbl(mid(3), 624, 'signed execution');
  return page({
    eyebrow: 'Proposed v1 architecture',
    title: 'Twelve bounded modules',
    sub: 'Resolved and mapped intents return through Core verification. Wallets, state providers, facilitators and settlement executors stay external owners.',
    stageH: H,
    stage: s,
    legend: [
      lg.payvol('Payvol module, with its milestone'),
      lg.ext('External owner'),
      lg.canton(),
      lg.solid('Data flow'),
      lg.dashed('Evidence'),
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 9: end-to-end payment flow (sequence)
// ---------------------------------------------------------------------------------------------

const fig9 = () => {
  const xs = [110, 331, 552, 773, 994];
  const hw = 105;
  let y = 0;
  const heads = [
    ['Payee application', E],
    ['Payer application · execution adapter', P],
    ['Wallet / custody', E],
    ['Canton participant · Ledger API', 'canton'],
    ['Payee reconciler · PV-09', P],
  ];
  let s = '';
  heads.forEach(
    ([t, k], i) =>
      (s += box({ x: xs[i] - hw, y: 0, w: 2 * hw, h: 72, kind: k, title: t, align: 'center' })),
  );
  const steps = [];
  const note = (i, h, title, body) => steps.push({ type: 'note', i, h, title, body });
  const msg = (a, b, text, dashed = false) => steps.push({ type: 'msg', a, b, text, dashed });
  note(0, 74, 'Create and sign `PaymentIntent`');
  msg(0, 1, 'signed intent: QR, link, API');
  note(1, 118, 'Verify request', 'integrity, key, payee binding; select an option');
  msg(1, 3, 'prepare request');
  msg(3, 1, 'prepared transaction + context', true);
  note(1, 118, 'PV-08 check', 'structure, critical fields, signable hash; fails closed');
  msg(1, 2, 'checked payload + hash');
  note(2, 54, 'Authorize and sign');
  msg(2, 1, 'signed payload', true);
  msg(1, 3, 'submit signed execution');
  note(
    3,
    144,
    'Token Standard transfer',
    'the transfer metadata carries the digest and profile id',
  );
  msg(3, 4, 'authorized update: `updateId`', true);
  note(4, 126, 'Correlate, deduplicate, classify', 'by exact digest only');
  msg(4, 0, '`ReconciliationResult`', true);
  note(0, 74, 'Update business record');
  y = 92;
  let w = '';
  const labels = [];
  for (const st of steps) {
    if (st.type === 'note') {
      s += box({
        x: xs[st.i] - hw,
        y,
        w: 2 * hw,
        h: st.h,
        kind: heads[st.i][1] === 'canton' ? 'canton' : heads[st.i][1] === P ? P : E,
        title: st.title,
        body: st.body,
        align: 'center',
      });
      y += st.h + 14;
    } else {
      const dir = st.b > st.a ? 1 : -1;
      w += wire(
        [
          [xs[st.a] + dir * 4, y + 30],
          [xs[st.b] - dir * 4, y + 30],
        ],
        { dashed: st.dashed },
      );
      labels.push(lbl((xs[st.a] + xs[st.b]) / 2, y + 14, st.text));
      y += 50;
    }
  }
  const H = y;
  let life = '';
  xs.forEach(
    (x) =>
      (life += `<path d="M${x} 72 V${H}" stroke="${C.ink300}" stroke-width="1.5" stroke-dasharray="3 5"/>`),
  );
  s = wiresSvg(H, life) + s + wiresSvg(H, w) + labels.join('');
  return page({
    eyebrow: 'Proposed v1 flow · Milestone 2',
    title: 'The supported direct-transfer path, end to end',
    sub: 'Off-ledger request and verification, on-ledger settlement with the correlation envelope, and private reconciliation back to the payee.',
    stageH: H,
    stage: s,
    legend: [
      lg.payvol('Runs Payvol'),
      lg.ext(),
      lg.canton(),
      lg.solid('Call'),
      lg.dashed('Result or evidence'),
    ],
    notes: [
      'Application-visible preparation is shown. With wallet-owned preparation the wallet builds the transaction and runs the same PV-08 extractor and check before it authorizes; the guarantees are identical.',
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 10: milestones
// ---------------------------------------------------------------------------------------------

const fig10 = () => {
  const pw = CW / 23;
  const seg = [
    [0, 8, 'Week 1'],
    [8, 16, 'Week 9'],
    [16, 23, 'Week 17'],
  ];
  const H = 552;
  let s = '';
  seg.forEach(([a, b, t], i) => {
    const x0 = a * pw + (i ? 4 : 0);
    const x1 = b * pw - (i < 2 ? 4 : 0);
    s += `<div style="position:absolute;left:${x0}px;top:30px;width:${x1 - x0}px;height:10px;border-radius:5px;background:${C.ink700}"></div>`;
    s += txt({ x: x0, y: 0, w: 120, text: t, size: 15, color: C.ink500 });
  });
  s += txt({
    x: CW - 120,
    y: 0,
    w: 120,
    text: 'Week 23',
    size: 15,
    color: C.ink500,
    align: 'right',
  });
  const card = (x, w, d) =>
    `<div class="box top" data-check="box" style="left:${x}px;top:64px;width:${w}px;height:${H - 64}px;padding:18px 20px">` +
    `<div class="tag">${md(d.tag)}</div>` +
    `<div class="t" style="font-size:19px">${md(d.title)}</div>` +
    `<div style="margin-top:14px;font-family:JBMono;font-weight:500;font-size:28px;letter-spacing:0">${md(d.amount)}</div>` +
    `<div style="margin-top:4px;font-size:16px;font-weight:600;color:${C.blue}">${md(d.trigger)}</div>` +
    `<div style="margin-top:16px;height:1px;background:${C.ink200}"></div>` +
    d.sections
      .map(
        ([h, t]) =>
          `<div style="margin-top:14px;font-size:15px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${C.ink500}">${md(h)}</div><div class="b" style="margin-top:6px;color:${C.ink700}">${md(t)}</div>`,
      )
      .join('') +
    `</div>`;
  const gap = 12;
  s += card(0, 8 * pw - gap, {
    tag: 'M1 · Weeks 1 to 8',
    title: 'Core Protocol v1, trust model and conformance',
    amount: '600,000 CC',
    trigger: 'Paid on Committee acceptance',
    sections: [
      [
        'Acceptance evidence',
        'v1.0 npm packages, language-neutral vectors and a second-language validator, all passing in CI',
      ],
    ],
  });
  s += card(8 * pw + gap / 2, 8 * pw - gap, {
    tag: 'M2 · Weeks 9 to 16',
    title: 'Canton execution, clear signing and payment lifecycle',
    amount: '600,000 CC',
    trigger: 'Paid on Committee acceptance',
    sections: [
      [
        'Acceptance evidence',
        'recorded Canton test-environment flow, clear-signing negative-case suite, and a runbook a CI job follows end to end',
      ],
    ],
  });
  s += card(16 * pw + gap, 7 * pw - gap, {
    tag: 'M3 · Weeks 17 to 23',
    title: 'Operations, bridges and independent adoption',
    amount: '700,000 CC',
    trigger: '7 × 100,000 CC, one per independent integration',
    sections: [
      [
        'Prerequisite, no payment',
        'resolver, notifications, ISO 20022 converter prototype, x402 mapping, suite v1 release candidate, draft CIP submission',
      ],
      [
        'Tranches',
        'claimed within 4 months of prerequisite acceptance; the last tranche claimed is paid once the audit summary is published',
      ],
    ],
  });
  return page({
    eyebrow: 'Funding and delivery',
    title: '23 weeks, three evidence-backed milestones',
    sub: 'What the funding buys, when, and what evidence each payment requires.',
    stageH: H,
    stage: s,
    legend: [lg.raw(`<span style="font-weight:600;color:${C.blue}">Blue</span>Payment trigger`)],
    notes: [
      '**1,900,000 CC over 23 weeks.** 36.8% is paid only on verified adoption. The external security audit, up to 200,000 CC, is a separate line after the M3 prerequisite is accepted.',
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 11: solution patterns
// ---------------------------------------------------------------------------------------------

const fig11 = () => {
  const lw = 176;
  const gap = 30;
  const cw = (CW - lw - 4 * gap) / 4;
  const cx = (i) => lw + gap + i * (cw + gap);
  const rh = 162;
  const rg = 18;
  const top = 48;
  const bands = [
    'Business trigger',
    'Signed Payvol request',
    'Supported Canton execution',
    'Evidence-backed update',
  ];
  const rows = [
    [
      'Merchant and point of sale',
      [
        ['Checkout or terminal', 'presents one request as QR, link or NFC'],
        ['Signed `PaymentIntent`', 'allowed token and account combinations'],
        ['Supported wallet or custody path', 'displays the critical terms and authorizes'],
        ['Merchant confirms the payment', 'normalized result, no public index'],
      ],
    ],
    [
      'Treasury request',
      [
        ['Treasury or operations team', 'request to an entity or counterparty'],
        ['Signed `PaymentIntent`', 'payee, amount rule, instrument, method, scope, expiry'],
        ["Payer's wallet or custody", 'authorizes the supported execution'],
        ['Both sides keep evidence', 'payer: response and submission; payee: reconciliation state'],
      ],
    ],
    [
      'Validator and node-service billing',
      [
        ['Signed service invoice', 'private reference stays in the billing record'],
        ['Signed `PaymentIntent`', 'resolver serves current amount, instrument, expiry, status'],
        ["Customer's supported path", 'conforming service payment'],
        ['Billing system updated', 'matched by digest, signed notifications'],
      ],
    ],
    [
      'Marketplace obligations and payouts',
      [
        ['One obligation each', 'per seller, contributor or service'],
        [
          'Signed `PaymentIntent`',
          'one per obligation: own payee, amount, asset, private reference',
        ],
        ['Direct transfer or allocation handoff', 'the profile gives the routing choice'],
        [
          'Each settlement attributable',
          'by its digest; partial, duplicate, late, failed, uncorrelated kept distinct',
        ],
      ],
    ],
  ];
  const H = top + rows.length * (rh + rg) - rg;
  let s = '';
  bands.forEach(
    (b, i) =>
      (s += `<div class="plabel ${i === 1 ? 'blue' : ''}" data-check="text" style="left:${cx(i)}px;top:6px;white-space:normal;width:${cw}px">${md(b)}</div>`),
  );
  let w = '';
  rows.forEach(([name, cells], r) => {
    const y = top + r * (rh + rg);
    s += txt({ x: 0, y: y + 8, w: lw - 10, text: `**${name}**`, size: 17, color: C.ink900 });
    cells.forEach(
      ([t, b], i) =>
        (s += box({ x: cx(i), y, w: cw, h: rh, kind: i === 1 ? P : E, title: t, body: b })),
    );
    for (let i = 0; i < 3; i++)
      w += wire(
        [
          [cx(i) + cw, y + rh / 2],
          [cx(i + 1), y + rh / 2],
        ],
        { dashed: i === 2 },
      );
  });
  s += wiresSvg(H, w);
  return page({
    eyebrow: 'Real-world scenarios',
    title: 'Four solution patterns, one request format',
    sub: "Each pattern runs on the same four bands. A payment counts as complete only on the profile's settlement evidence; authorization and pending states are recorded separately.",
    stageH: H,
    stage: s,
    legend: [
      lg.payvol('Payvol request'),
      lg.ext('Business system or wallet'),
      lg.solid('Hand-over'),
      lg.dashed('Settlement evidence'),
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 12: anchor scenario A
// ---------------------------------------------------------------------------------------------

const fig12 = () => {
  const w = 246;
  const g = 40;
  const c = (i) => i * (w + g);
  const mid = (i) => c(i) + w / 2;
  const H = 590;
  let s = '';
  s += panel({ x: 0, y: 0, w: CW, h: 384, label: 'Off-ledger · business systems' });
  s += panel({ x: 0, y: 426, w: CW, h: 164, label: 'Canton ledger · authorized observers only' });
  const ya = 50;
  const yb = 230;
  s += box({
    x: c(0),
    y: ya,
    w,
    h: 126,
    title: 'Supplier ERP',
    body: 'creates and signs the payment intent',
  });
  s += box({
    x: c(1),
    y: ya,
    w,
    h: 126,
    title: 'Invoice delivery',
    body: 'link, QR or API; the same canonical digest',
  });
  s += box({
    x: c(2),
    y: ya,
    w,
    h: 126,
    kind: P,
    title: 'Buyer AP',
    body: 'verifies integrity and supplier binding, checks terms',
  });
  s += box({
    x: c(3),
    y: ya,
    w,
    h: 126,
    kind: P,
    title: 'Supported execution path',
    body: 'prepare, PV-08 check, wallet authorization',
  });
  s += box({
    x: c(2),
    y: yb,
    w,
    h: 126,
    kind: P,
    title: 'Supplier reconciler',
    body: 'matches the digest, validates evidence, classifies',
  });
  s += box({
    x: c(0),
    y: yb,
    w,
    h: 126,
    kind: 'state',
    tag: 'Illustrative',
    title: 'Invoice record updated',
    body: 'INV-1042 · requested 100 · received 100 · exact',
  });
  s += box({
    x: c(3),
    y: 460,
    w,
    h: 118,
    kind: 'canton',
    title: 'Token Standard direct transfer',
    body: 'digest + profile id in `Transfer.meta.values`',
  });
  let wr = '';
  for (let i = 0; i < 3; i++)
    wr += wire([
      [c(i) + w, ya + 63],
      [c(i + 1), ya + 63],
    ]);
  wr += wire([
    [mid(3), ya + 126],
    [mid(3), 462],
  ]);
  wr += wire(
    [
      [c(3), 518],
      [mid(2), 518],
      [mid(2), yb + 126],
    ],
    { dashed: true },
  );
  wr += wire(
    [
      [c(2), yb + 63],
      [c(0) + w, yb + 63],
    ],
    { dashed: true },
  );
  s += wiresSvg(H, wr);
  s += lbl(mid(3), 300, 'signed execution', 'on-panel');
  s += lbl(mid(2), 405, 'authorized settlement evidence');
  s += lbl((c(0) + w + c(2)) / 2, yb + 63, '`ReconciliationResult`', 'on-panel');
  return page({
    eyebrow: 'Anchor scenario A · reference flow, Milestone 2',
    title: 'Match a supplier invoice to its Canton settlement',
    sub: 'One invoice, one signed intent, one confirmed settlement, one updated record. The invoice record shown is illustrative.',
    stageH: H,
    stage: s,
    legend: [
      lg.payvol('Payvol check runs here'),
      lg.ext('Business system'),
      lg.canton(),
      lg.state('Illustrative record'),
      lg.solid('Hand-over'),
      lg.dashed('Evidence or result'),
    ],
    notes: [
      'The private invoice reference stays off-ledger; only the digest and profile identifier travel with the transfer.',
    ],
  });
};

// ---------------------------------------------------------------------------------------------
// Figure 13: x402 representation mapping
// ---------------------------------------------------------------------------------------------

const fig13 = () => {
  const rows = [
    [
      'Payment requirement',
      '402 · `PAYMENT-REQUIRED` · Canton Coin or CIP-56 registry token',
      '`PaymentIntent` + `TrustAssessment`',
      'source trust context recorded; no payee signature or verified identity produced',
    ],
    [
      'Live `TransferPreapproval`',
      'instrument-specific payee prerequisite defined by the scheme',
      '`Requirement` · scheme prerequisite',
      'recorded, not checked by Payvol',
    ],
    [
      'Payer-signed transfer',
      '`PAYMENT-SIGNATURE` · signed by the client, not submitted',
      '`PaymentResponse` · authorized',
      'not reinterpreted as a re-signable Payvol transaction',
    ],
    [
      'Facilitator result',
      'verify · relay · settle · settlement result',
      '`SettlementEvidence` · facilitator-reported',
      'not treated as independently settled by Payvol',
    ],
    [
      'Service decision',
      '200 + `PAYMENT-RESPONSE`, or `settlement_pending` or failure',
      'Normalized lifecycle outcome',
      'unsupported or lossy fields reported explicitly',
    ],
  ];
  const rh = 98;
  const rg = 16;
  const top = 50;
  const H = top + rows.length * (rh + rg) + 96;
  let s = '';
  s += colHead(0, 440, 'x402 exact-Canton scheme · pinned version');
  s += colHead(600, 504, 'Payvol representation', true);
  let w = '';
  rows.forEach(([a, ab, b, bb], i) => {
    const y = top + i * (rh + rg);
    s += box({ x: 0, y, w: 440, h: rh, title: a, body: ab });
    s += box({ x: 600, y, w: 504, h: rh, kind: P, title: b, body: bb });
    w += wire([
      [440, y + rh / 2],
      [600, y + rh / 2],
    ]);
  });
  s += wiresSvg(H, w);
  s += lbl(520, top + rh / 2, 'mapped');
  const yb = top + rows.length * (rh + rg) + 10;
  s += box({
    x: 0,
    y: yb,
    w: CW,
    h: 86,
    kind: 'state',
    align: 'center',
    title:
      'Mapping validation only: no x402 payment verification, transaction submission or settlement execution',
    body: 'Milestone 3 evidence: the mapping specification, validated example inputs and outputs, and mapping tests in CI',
  });
  return page({
    eyebrow: 'Anchor scenario B · representation mapping, Milestone 3',
    title: 'How an x402 agent payment is represented in Payvol',
    sub: 'The exact-Canton scheme at a pinned version defines the flow. Payvol represents its objects and outcomes; it does not execute them.',
    stageH: H,
    stage: s,
    legend: [
      lg.ext('Defined and executed by the x402 scheme, outside Payvol'),
      lg.payvol('Payvol object'),
      lg.solid('Mapped, source and trust context preserved'),
    ],
  });
};

// ---------------------------------------------------------------------------------------------

const F = (n, file, html, title, desc) => ({
  n,
  file: `2026-09-Cayvox-payvol-${file}`,
  html,
  title,
  desc,
});

export const figures = [
  F(
    1,
    '00-capability-comparison',
    fig1(true),
    'Figure 1. Capability comparison of payment-request standards',
    'A table comparing BIP-321, BOLT 12, ERC-681, SEP-0007, Solana Pay, Canton today and Canton with Payvol across seven capabilities: portable request, wallet handoff, request integrity or origin, reusable or interactive requests, return or correlation, intent to execution check, and private reconciliation. Each cell is defined, partial or optional, not defined by the named standard, or for Canton with Payvol a funded delivery target subject to milestone acceptance evidence.',
  ),
  F(
    2,
    '01-where-it-fits',
    fig2,
    'Figure 2. Where Payvol fits',
    "Requesting applications hand a signed Payvol intent to Payvol, which verifies it before the payer wallet signs; the signed execution settles on Canton, and the payee's authorized evidence returns to Payvol reconciliation, which updates the business record. An x402 requirement from an API resource server is only represented in Payvol terms, unsigned, while an x402 facilitator verifies, relays and settles.",
  ),
  F(
    3,
    '14-roadmap',
    fig3,
    'Figure 3. What exists today, and what the grant adds',
    'Four columns: the delivered and tested foundation (Milestone 0), then the three grant steps: Core Protocol v1, Canton execution and lifecycle, and operations, bridges and adoption including the draft CIP submission, the repository transfer offer and the external audit before suite v1.0.',
  ),
  F(
    4,
    '02-core-and-profiles',
    fig4,
    'Figure 4. Core Protocol and execution profiles',
    'The Core Protocol v1, frozen at Milestone 1, references independently versioned Canton execution profiles released in Milestone 2 through the profile registry: a fixed-receive direct transfer and an allocation handoff to an external settlement executor, sharing a compatibility manifest, extractor and profile vectors.',
  ),
  F(
    5,
    '04-clear-signing-guard',
    fig5,
    'Figure 5. Clear-signing guard',
    'Three inputs feed six gates that must all pass on the actual prepared transaction: trusted manifest and supported profile, allowed structure, independently extractable fields, matching payee, amount, instrument and scope, deadline within expiry, and the checked hash bound to the signable payload. Any failure fails closed; success produces a verified summary handed to the wallet for signing.',
  ),
  F(
    6,
    '05-reconciliation',
    fig6,
    'Figure 6. Reconciliation classification',
    'Authorized ledger observations are correlated by digest, matched to the exact intent, deduplicated and classified into eleven outcome classes: exact, partial, overpaid, wrong-account, wrong-instrument, duplicate, late, expired, failed, indeterminate and uncorrelated. Pending acceptance and already observed evidence are evidence states, not classes.',
  ),
  F(
    7,
    '07-iso20022-request-to-pay',
    fig7,
    'Figure 7. Payvol and ISO 20022 Request-to-Pay',
    'pain.013, pain.014, the separate pacs.008 credit transfer and a creditor cancellation request are distinct messages linked by reference. The PV-12 converter prototype maps a documented subset to Payvol objects in both directions and reports every lossy or unsupported field.',
  ),
  F(
    8,
    '10-modules',
    fig8,
    'Figure 8. Payvol modules',
    'The twelve Payvol modules with their milestones: resolver and institutional adapters feed back into Core verification; transports, intent model, canonicalization and trust form the Core; wallet handoff, execution profiles and the clear-signing guard lead to external wallets and executors; Canton evidence feeds lifecycle and reconciliation and notifications; PV-05 conformance and tooling cuts across all milestones.',
  ),
  F(
    9,
    '03-payment-flow',
    fig9,
    'Figure 9. End-to-end payment flow',
    'A sequence across the payee application, payer execution adapter, wallet, Canton Ledger API and payee reconciler: create and sign the intent, verify it, prepare, check with PV-08, sign, submit with the correlation envelope, observe authorized evidence, classify and return the ReconciliationResult to the payee.',
  ),
  F(
    10,
    '09-milestones',
    fig10,
    'Figure 10. Milestones',
    'Three milestones over 23 weeks: M1 600,000 CC and M2 600,000 CC paid on Committee acceptance; M3 700,000 CC paid as seven 100,000 CC adoption tranches after an unpaid prerequisite that includes the draft CIP submission, with the last tranche claimed paid once the audit summary is published.',
  ),
  F(
    11,
    '13-solution-patterns',
    fig11,
    'Figure 11. Real-world solution patterns',
    'Four patterns, merchant and point of sale, treasury request, validator and node-service billing, and marketplace payouts, each on the same four bands: business trigger, signed Payvol request, supported Canton execution and evidence-backed business update.',
  ),
  F(
    12,
    '12-anchor-a-invoice',
    fig12,
    'Figure 12. Anchor scenario A',
    "A supplier invoice flows off-ledger from the supplier ERP through delivery and the buyer's AP system to a supported execution path, settles on Canton with the digest in the transfer metadata, and is matched back to the invoice by the supplier reconciler. The invoice record is illustrative.",
  ),
  F(
    13,
    '08-x402-mapping',
    fig13,
    'Figure 13. x402 representation mapping',
    'Five objects of the exact-Canton x402 scheme at a pinned version and their Payvol representations: payment requirement to PaymentIntent and TrustAssessment, live instrument-specific TransferPreapproval to a recorded Requirement, payer-signed transfer to an authorized PaymentResponse, facilitator result to facilitator-reported SettlementEvidence, and service decision to a normalized lifecycle outcome. Mapping validation only.',
  ),
];

/** Alternatives rendered only into the preview folder, never published. */
export const variants = [];
