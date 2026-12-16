/**
 * The receipt mechanic: when a journey lands on the globe, the artifact card
 * prints the new transaction.
 *
 * Progressive enhancement only. The static card is already a complete, valid
 * receipt; this never blanks it, it re-materialises the changed fields.
 *
 * Every URI and QR shown is a TRUE encoding of the fields on screen, produced
 * here by the real @payvol/core and @payvol/qr for those exact values. No
 * pre-rendered or pretend outputs.
 */

import { tryDescribeRequest } from './product/request-shape';
import QRCode from 'qrcode';

import { AMOUNTS, CITY_BY_ID } from './corridors';
import { GAP_MS, HOLD_MS } from './globe';
import type { JourneyEvent } from './globe';

const REFERENCE_START = 42;

interface Ctx {
  card: HTMLElement;
  corridor: HTMLElement;
  uriEl: HTMLElement | null;
  previewEl: HTMLElement | null;
  copyBtn: HTMLButtonElement | null;
  amountEl: HTMLElement | null;
  refEl: HTMLElement | null;
  canvas: HTMLCanvasElement | null;
  admin: string;
  instrument: string;
  recipient: string;
}

let ctx: Ctx | null = null;
let seq = 0;

function flagSvg(cityId: string): string {
  // The chip layer already holds the vendored flag markup; reuse it rather
  // than shipping a second copy into this bundle.
  const chip = document.querySelector(`.pv-chip-${cityId} .pv-chip-flag`);
  return chip ? chip.innerHTML : '';
}

/** Mirrors the build-time truncation in HeroArtifact.astro. */
function middleTruncate(value: string, head = 22, tail = 12): string {
  return value.length <= head + tail + 1
    ? value
    : `${value.slice(0, head)}...${value.slice(-tail)}`;
}

function reference(n: number): string {
  return `INV-2026-${String(REFERENCE_START + n).padStart(4, '0')}`;
}

async function print(event: JourneyEvent): Promise<void> {
  if (!ctx) return;
  const from = CITY_BY_ID.get(event.from);
  const to = CITY_BY_ID.get(event.to);
  if (!from || !to) return;

  seq += 1;
  const amount = AMOUNTS[seq % AMOUNTS.length]!;
  const ref = reference(seq);

  // Re-encode for exactly these values with the real bundles.
  const described = tryDescribeRequest({
    payee: ctx.recipient,
    instrumentAdmin: ctx.admin,
    instrumentId: ctx.instrument,
    amount: amount.replace(/,/g, ''),
    reference: ref,
    reason: `Payvol demo invoice ${ref}`,
    label: 'Payvol',
  });
  if (!described) return;
  const uri = described.qr;

  // Materialise: the changed fields fade and lift, the card never blanks.
  ctx.card.dataset.printing = 'true';

  // The row is present from first paint; only its contents change, so the
  // card's height is the same before and after any arrival.
  ctx.corridor.innerHTML = `
    <span class="pv-corridor-end"><span class="pv-corridor-flag">${flagSvg(from.id)}</span>${from.name}</span>
    <svg class="pv-corridor-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5,12 h13 M13,6.5 L18.5,12 L13,17.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <span class="pv-corridor-end"><span class="pv-corridor-flag">${flagSvg(to.id)}</span>${to.name}</span>`;

  if (ctx.amountEl) ctx.amountEl.textContent = amount;
  if (ctx.refEl) ctx.refEl.textContent = ref;
  if (ctx.uriEl) ctx.uriEl.textContent = uri;
  if (ctx.previewEl) ctx.previewEl.textContent = middleTruncate(uri);
  if (ctx.copyBtn) ctx.copyBtn.dataset.uri = uri;
  if (ctx.canvas) {
    await QRCode.toCanvas(ctx.canvas, uri, {
      margin: 0,
      width: 150,
      color: { dark: '#1B1E2E', light: '#FFFFFF' },
    });
    // Only now does the canvas take over from the build time SVG underneath.
    // Marking it before the draw would blank the box for a frame.
    ctx.canvas.dataset.ready = 'true';
  }

  // The Settled pulse is PHASED against the journey clock instead of running
  // on its own 10s loop, which drifted against a 10.2s cycle and landed
  // wherever it happened to land. Arrival is t=0 here, the arc lingers for
  // HOLD_MS, then the gap runs for GAP_MS, so the middle of the quiet stretch
  // is HOLD_MS + GAP_MS / 2 after the landing.
  window.setTimeout(
    () => {
      const settled = document.querySelector<HTMLElement>('.pv-settled-chip');
      if (!settled) return;
      settled.dataset.pulse = 'true';
      window.setTimeout(() => delete settled.dataset.pulse, 1400);
    },
    HOLD_MS + GAP_MS / 2,
  );

  // Destination chip pulses as it lands.
  const chip = document.querySelector<HTMLElement>(`.pv-chip-${to.id}`);
  if (chip) {
    chip.dataset.arrived = 'true';
    window.setTimeout(() => delete chip.dataset.arrived, 700);
  }

  window.setTimeout(() => {
    if (ctx) delete ctx.card.dataset.printing;
  }, 450);
}

/** Wire the mechanic and return the arrival handler for the globe. */
export function initReceipt(): (event: JourneyEvent) => void {
  const card = document.getElementById('hero-artifact');
  const corridor = document.getElementById('hero-corridor');
  if (!card || !corridor) return () => {};

  ctx = {
    card,
    corridor,
    uriEl: card.querySelector('[data-field="uri"]'),
    previewEl: card.querySelector('[data-field="uri-preview"]'),
    copyBtn: card.querySelector('#hero-uri-copy'),
    amountEl: card.querySelector('[data-field="amount"]'),
    refEl: card.querySelector('[data-field="reference"]'),
    canvas: document.getElementById('hero-qr') as HTMLCanvasElement | null,
    admin: card.dataset.admin ?? '',
    instrument: card.dataset.instrument ?? '',
    recipient: 'payvol-demo-recipient',
  };

  // Copy always sends the FULL live-encoded URI, never the preview.
  ctx.copyBtn?.addEventListener('click', () => {
    const btn = ctx?.copyBtn;
    const label = btn?.querySelector('[data-copy-label]');
    const full = btn?.dataset.uri ?? '';
    if (!btn || !label || !full) return;
    void navigator.clipboard.writeText(full).then(
      () => {
        btn.dataset.copied = 'true';
        label.textContent = 'Copied';
        window.setTimeout(() => {
          delete btn.dataset.copied;
          label.textContent = 'Copy';
        }, 250);
      },
      () => {
        label.textContent = 'Press Ctrl C';
        window.setTimeout(() => (label.textContent = 'Copy'), 1200);
      },
    );
  });

  return (event) => void print(event);
}
