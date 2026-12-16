/**
 * Hero artifact island.
 *
 * Everything here is progressive enhancement: the card is already readable at
 * first paint from the server-rendered shell. This script only
 *  1. encodes a REAL request with the actual @payvol/core bundle,
 *  2. renders the scannable QR from the @payvol/qr payload,
 *  3. adds the grab and tilt interaction.
 *
 * Hardcoded pretend-output strings are forbidden by the brief, so the URI and
 * the QR are always computed, never pasted.
 */

import { tryDescribeRequest, uriRoundTrips } from './product/request-shape';
import type { RequestInput } from './product/request-shape';
import QRCode from 'qrcode';

import { MOTION, prefersReducedMotion } from './motion';

/** Build the request from the shell's data attributes: one source of values. */
function requestFrom(el: HTMLElement): RequestInput {
  return {
    payee: 'payvol-demo-recipient',
    // The two instrument parts stay separate here; how v0.1 packs them into one
    // opaque string is the adaptor's problem, not this island's (ADR-0011).
    instrumentAdmin: el.dataset.admin ?? '',
    instrumentId: el.dataset.instrument ?? '',
    amount: el.dataset.amount ?? '',
    reference: el.dataset.reference ?? '',
    reason: `Payvol demo invoice ${el.dataset.reference ?? ''}`,
    label: 'Payvol',
  };
}

/** Grab and tilt. Pointer driven, capped, and released back to flat. */
function initTilt(card: HTMLElement): void {
  if (prefersReducedMotion()) return;
  const MAX_DEG = 4; // premium pass: subtler than the first cut
  let dragging = false;
  let startX = 0;
  let startY = 0;

  const apply = (rx: number, ry: number): void => {
    card.style.transform = `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg)`;
  };

  card.addEventListener('pointerdown', (event: PointerEvent) => {
    dragging = true;
    startX = event.clientX;
    startY = event.clientY;
    card.setPointerCapture(event.pointerId);
    card.style.transition = 'none';
    card.dataset.grabbing = 'true';
  });

  card.addEventListener('pointermove', (event: PointerEvent) => {
    if (!dragging) return;
    const dx = (event.clientX - startX) / 18;
    const dy = (event.clientY - startY) / 18;
    apply(Math.max(-MAX_DEG, Math.min(MAX_DEG, -dy)), Math.max(-MAX_DEG, Math.min(MAX_DEG, dx)));
  });

  const release = (event: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    delete card.dataset.grabbing;
    card.style.transition = `transform ${MOTION.hover.duration}s ease-out`;
    apply(0, 0);
    if (card.hasPointerCapture(event.pointerId)) card.releasePointerCapture(event.pointerId);
  };
  card.addEventListener('pointerup', release);
  card.addEventListener('pointercancel', release);
}

export async function initHeroArtifact(): Promise<void> {
  const card = document.getElementById('hero-artifact');
  if (!card) return;

  // Validate before display: our own output is untrusted input too (SPEC 10).
  // `tryDescribeRequest` returns null rather than throwing, so a card that
  // cannot be re-derived keeps the markup the build served.
  const described = tryDescribeRequest(requestFrom(card));
  if (!described) {
    const uriEl = card.querySelector<HTMLElement>('[data-field="uri"]');
    if (uriEl) uriEl.textContent = 'Could not encode this request';
    return;
  }

  const uri = described.qr;

  // Round trip proof: what the QR carries decodes back to what we displayed.
  if (!uriRoundTrips(uri)) return;

  // The URI is already in the HTML from the build-time encode. Assert the
  // browser bundle agrees with it rather than overwriting the text.
  const uriEl = card.querySelector<HTMLElement>('[data-field="uri"]');
  if (uriEl && uriEl.textContent?.trim() !== uri) uriEl.textContent = uri;

  const canvas = document.getElementById('hero-qr');
  if (canvas instanceof HTMLCanvasElement) {
    await QRCode.toCanvas(canvas, uri, {
      margin: 0,
      width: 150, // brief floor is 150; keeps the slimmer card short
      color: { dark: '#1B1E2E', light: '#FFFFFF' },
    });
    // Only now does the canvas take over from the build time SVG underneath.
    // Marking it before the draw would blank the box for a frame.
    canvas.dataset.ready = 'true';
  }

  initTilt(card);
}
