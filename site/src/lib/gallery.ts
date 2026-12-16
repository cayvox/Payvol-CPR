/**
 * The gallery island. Two jobs, both of which exist so nothing on these cards
 * is a picture of a thing rather than the thing.
 *
 *   1. Re-encode every QR in the browser from the fields its own card shows,
 *      with the real @payvol/core and @payvol/qr. The build already rendered
 *      the same payload as inline SVG, so the cards are complete with no
 *      script; this proves they are live rather than drawn.
 *
 *   2. Draw the connector fan on card six from MEASURED positions: the
 *      artifact panel's right edge and vertical centre, and each chip's left
 *      edge and centre. The reference's numbers (198 / 79.5, chips at 64, 115,
 *      166, 217) were measured on a 405px column; ours is measured on ours, and
 *      recomputed whenever the box changes.
 */
import { parseUri, tryDescribeRequest } from './product/request-shape';
import QRCode from 'qrcode';
import { decorative } from './qr-markup';

const FAN_STROKE = '#B9C6FB';

/** Rebuild the request a card's QR encodes, from the URI already in the DOM. */
function reencode(uri: string): string | null {
  const parsed = parseUri(uri);
  if (!parsed) return null;
  return tryDescribeRequest(parsed)?.qr ?? null;
}

async function paintQrs(root: ParentNode): Promise<void> {
  const holders = Array.from(root.querySelectorAll<HTMLElement>('.pv-qr[data-qr]'));
  for (const holder of holders) {
    const uri = holder.dataset.qr;
    if (!uri) continue;
    // If the browser cannot reproduce the build's payload, leave the build's
    // SVG in place rather than replacing a correct code with a worse one.
    const payload = reencode(uri);
    if (payload === null) continue;
    // `decorative` matters here as much as at build: replacing the holder's
    // markup with an unmarked svg reintroduces the second, unnamed image node
    // that the holder's own role and label exist to prevent.
    const svg = decorative(
      await QRCode.toString(payload, {
        type: 'svg',
        margin: 0,
        color: { dark: '#161A2B', light: '#0000' },
      }),
    );
    holder.innerHTML = svg;
    holder.dataset.live = 'true';
  }
}

function drawFan(root: ParentNode): void {
  const stage = root.querySelector<HTMLElement>('[data-fan]');
  const svg = stage?.querySelector<SVGSVGElement>('[data-fan-svg]');
  const source = stage?.querySelector<HTMLElement>('[data-fan-source]');
  const targets = Array.from(stage?.querySelectorAll<HTMLElement>('[data-fan-target]') ?? []);
  if (!stage || !svg || !source || targets.length === 0) return;

  // Hidden below the mobile breakpoint, where the chips stack under the panel.
  if (getComputedStyle(svg).display === 'none') return;

  const stageBox = stage.getBoundingClientRect();
  const from = source.getBoundingClientRect();
  const startX = from.right - stageBox.left;
  const startY = from.top + from.height / 2 - stageBox.top;

  const ends = targets.map((chip) => {
    const box = chip.getBoundingClientRect();
    return { x: box.left - stageBox.left, y: box.top + box.height / 2 - stageBox.top };
  });

  const right = Math.max(...ends.map((e) => e.x));
  const top = Math.min(startY, ...ends.map((e) => e.y));
  const bottom = Math.max(startY, ...ends.map((e) => e.y));
  const pad = 6;

  // The typed fallback's inline size and viewBox are replaced wholesale, so a
  // measured fan never inherits a stale coordinate from it.
  svg.style.left = `${startX}px`;
  svg.style.top = `${top - pad}px`;
  svg.setAttribute('width', `${right - startX}`);
  svg.setAttribute('height', `${bottom - top + pad * 2}`);
  svg.setAttribute('viewBox', `0 0 ${right - startX} ${bottom - top + pad * 2}`);

  const y0 = startY - top + pad;
  const width = right - startX;
  const bend = width * 0.48;
  const paths = ends
    .map((e) => {
      const y1 = e.y - top + pad;
      return `<path d="M0,${y0} C ${bend},${y0} ${bend},${y1} ${width},${y1}" />`;
    })
    .join('');

  svg.innerHTML =
    `<g stroke="${FAN_STROKE}" stroke-width="1.5" fill="none">${paths}</g>` +
    `<circle cx="1" cy="${y0}" r="3.2" fill="#2F51ED" />`;

  // Reported back for the measured table, and handy in the console.
  (window as unknown as { __payvolFan?: unknown }).__payvolFan = {
    sourceRightEdge: Math.round(startX * 10) / 10,
    sourceCentreY: Math.round(startY * 10) / 10,
    chipLeftEdge: Math.round(ends[0]!.x * 10) / 10,
    chipCentres: ends.map((e) => Math.round(e.y * 10) / 10),
  };
}

export async function initGallery(root: ParentNode = document): Promise<void> {
  if (!root.querySelector('#scenarios')) return;
  await paintQrs(root);
  drawFan(root);
  let frame = 0;
  window.addEventListener(
    'resize',
    () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => drawFan(root));
    },
    { passive: true },
  );
}
