/**
 * Section 4's island. Three jobs, and none of them is layout.
 *
 *   1. PROVE the section's own claim. The three layers say they are one
 *      object. This parses the URI off the middle layer, rebuilds the request
 *      from it, re-canonicalizes, and checks the result against the canonical
 *      the back layer carries, against the digest on the hash tile, and
 *      against the QR's payload. Four values, one object, or the assertion
 *      fails and says so.
 *   2. POSITION the spine nodes and their captions from each layer's MEASURED
 *      centre. Typed offsets drift the moment a value wraps: the design
 *      source's own third node sits 28px above its layer's centre. Recomputed
 *      on resize.
 *   3. PLAY the layer rise once, when the stage reveals. The resting state in
 *      CSS is the final composition, so nothing here is required for the
 *      section to be complete.
 */
import { prefersReducedMotion } from './motion';
import { parseUri, tryDescribeRequest, uriRoundTrips } from './product/request-shape';

export interface SurfaceProof {
  /** The URI on the middle layer re-encodes to itself after a round trip. */
  uriRoundTrips: boolean;
  /** Re-canonicalizing that URI reproduces the canonical the back layer holds. */
  canonicalMatchesJsonLayer: boolean;
  /** sha256 of that canonical is the digest printed on the hash tile. */
  digestMatchesHashTile: boolean;
  /** The QR encodes exactly the URI, not a lookalike. */
  qrPayloadMatchesUri: boolean;
  canonicalLength: number;
}

export function initSurface(root: ParentNode = document): void {
  const section = root.querySelector<HTMLElement>('[data-surface]');
  if (!section) return;
  const stage = section.querySelector<HTMLElement>('[data-surf-stage]');
  if (!stage) return;

  /* ---- 1. the assertion ---- */

  const jsonLayer = stage.querySelector<HTMLElement>('[data-layer="json"]');
  const uriLayer = stage.querySelector<HTMLElement>('[data-layer="uri"]');
  const digestEl = stage.querySelector<HTMLElement>('[data-field="digest"]');
  const qrEl = stage.querySelector<HTMLElement>('[data-qr]');

  if (jsonLayer && uriLayer && digestEl && qrEl) {
    // The URI comes off the LAYER's data attribute, not its rendered text: the
    // visible line elides the 68 character admin party so it stays two lines,
    // and an assertion run against a shortened string would prove nothing.
    const shown = uriLayer.dataset.uri ?? '';
    const rebuilt = parseUri(shown);
    const described = rebuilt ? tryDescribeRequest(rebuilt) : null;
    if (described) {
      const proof: SurfaceProof = {
        uriRoundTrips: uriRoundTrips(shown),
        canonicalMatchesJsonLayer: (jsonLayer.dataset.canonical ?? '') === described.canonical,
        digestMatchesHashTile: (digestEl.textContent?.trim() ?? '') === described.shortDigest,
        qrPayloadMatchesUri: (qrEl.dataset.qr ?? '') === described.qr,
        canonicalLength: described.canonical.length,
      };
      (window as unknown as { __payvolSurface?: SurfaceProof }).__payvolSurface = proof;
    }
  }

  /* ---- 2. the spine, measured ---- */

  const nodes = Array.from(stage.querySelectorAll<HTMLElement>('[data-node]'));
  const tags = Array.from(stage.querySelectorAll<HTMLElement>('[data-tag]'));

  const placeSpine = (): void => {
    const stageBox = stage.getBoundingClientRect();
    if (stageBox.height === 0) return;
    for (const node of nodes) {
      const id = node.dataset.node;
      const layer = stage.querySelector<HTMLElement>(`[data-layer="${id}"]`);
      const tag = tags.find((t) => t.dataset.tag === id);
      if (!layer) continue;
      // The layers are rotated in three dimensions, so the visual centre is the
      // centre of the TRANSFORMED box. getBoundingClientRect already reports
      // that; the untransformed offsetTop would be wrong by up to 30px.
      const box = layer.getBoundingClientRect();
      const centre = box.top + box.height / 2 - stageBox.top;
      node.style.top = `${Math.round(centre - node.offsetHeight / 2)}px`;
      if (tag) tag.style.top = `${Math.round(centre - tag.offsetHeight / 2)}px`;
    }
  };

  placeSpine();
  window.addEventListener('resize', placeSpine, { passive: true });
  // Web fonts change every layer's height when they land, and the spine is
  // measured, so it has to be measured again once they have.
  if (document.fonts?.ready) void document.fonts.ready.then(placeSpine);

  /* ---- 3. the rise, once ---- */

  if (prefersReducedMotion()) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        stage.dataset.surfPlayed = 'true';
        observer.disconnect();
        // The rise translates the layers, so the measured centres are only
        // final once it has finished. 1.5s covers the last layer's 0.46s delay
        // plus its 0.9s run.
        window.setTimeout(placeSpine, 1500);
      }
    },
    { rootMargin: '0px 0px -25% 0px', threshold: 0.15 },
  );
  observer.observe(stage);
}
