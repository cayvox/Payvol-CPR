/**
 * Drives the pinned sequence's ACTIVE BEAT and the diagram that pairs with it.
 *
 * The pin is CSS `position: sticky`, so this module never reads or writes the
 * scroll position: no hijack is possible, and the pin releases when the
 * browser says it does. The tick schedule is CSS too, derived from the pin
 * travel. That leaves script three jobs:
 *
 *   1. observe five sentinels and write which one holds the viewport centre
 *   2. PAIR the diagram to the active beat's vertical position, because a
 *      diagram anchored at the stage centre drifted from +236px to -115px
 *      against the beat it belonged to and read as misalignment
 *   3. SNAP the outgoing diagram when a change lands while the previous exit
 *      is still in flight, so fast scrolling cannot leave two layers
 *      cross-dissolving at 0.85 each
 */
import { prefersReducedMotion } from './motion';
import { parseUri, tryDescribeRequest } from './product/request-shape';
import QRCode from 'qrcode';
import { decorative } from './qr-markup';

/** Matches the leaving transition in CSS. */
const EXIT_MS = 300;

/**
 * Figure 01 shows one object four ways. This recomputes all four in the
 * browser from a single request and reports whether they agree, which is the
 * only way the claim on that panel can be checked rather than asserted.
 */
export async function verifyRequestFigure(root: ParentNode = document): Promise<void> {
  const uriEl = root.querySelector<HTMLElement>('#how-it-works [data-field="uri"]');
  const digestEl = root.querySelector<HTMLElement>('#how-it-works [data-field="digest"]');
  const qrHolder = root.querySelector<HTMLElement>('#how-it-works .pv-qr[data-qr]');
  if (!uriEl || !digestEl || !qrHolder) return;

  const shown = uriEl.textContent?.trim() ?? '';
  /*
   * `parseUri` carries EVERY field the URI holds, `expiry` included. An earlier
   * hand-rolled parse here dropped it, so the browser recomputed a DIFFERENT
   * object, and the digest and URI disagreed with what the build had rendered.
   * The panel's own claim failed. One parser is how that stays fixed.
   */
  const parsed = parseUri(shown);
  const described = parsed ? tryDescribeRequest(parsed) : null;
  if (!described) return;

  const uri = described.uri;
  const canonical = described.canonical;
  const payload = described.qr;
  const shortDigest = described.shortDigest;

  for (const holder of root.querySelectorAll<HTMLElement>('#how-it-works .pv-qr[data-qr]')) {
    holder.innerHTML = decorative(
      await QRCode.toString(payload, {
        type: 'svg',
        margin: 0,
        color: { dark: '#161A2B', light: '#0000' },
      }),
    );
    holder.dataset.live = 'true';
  }

  (window as unknown as { __payvolRequestFigure?: unknown }).__payvolRequestFigure = {
    uriShownEqualsReencoded: shown === uri,
    digestShownEqualsSha256: (digestEl.textContent?.trim() ?? '') === shortDigest,
    qrPayloadEqualsUri: payload === uri,
    canonicalLength: canonical.length,
  };
}

export function initHowItWorks(root: ParentNode = document): void {
  const found = root.querySelector<HTMLElement>('[data-hiw]');
  if (!found) return;
  /*
   * Narrowed once into its own const, deliberately.
   *
   * The arrow-form helpers below (scaleFigures, pair, sync, setBeat) inherit the
   * `if (!found) return` narrowing, but `paintRail` is a hoisted `function`
   * declaration, and TypeScript will not carry a closure narrowing into one
   * because a hoisted function could in principle run before the guard. Typing
   * the alias non-null states the fact once instead of asserting it four times.
   */
  const container: HTMLElement = found;
  if (prefersReducedMotion()) return; // stacked list is the resting state

  const ticks = Array.from(container.querySelectorAll<HTMLElement>('.pv-hiw-tick'));
  if (ticks.length === 0) return;

  const stage = container.querySelector<HTMLElement>('.pv-hiw-stage');
  const beats = Array.from(container.querySelectorAll<HTMLElement>('.pv-hiw-beat'));
  const figures = Array.from(container.querySelectorAll<HTMLElement>('.pv-hiw-figure'));
  const canvases = Array.from(container.querySelectorAll<HTMLElement>('[data-fig]'));

  /**
   * The figures are authored on the reference's 900x400 canvas. Scale each one
   * to fit the stage column it landed in, so every panel keeps the exact
   * coordinate the reference gives it.
   */
  const scaleFigures = (): void => {
    // Measured against the SECTION's available width, not the figure's own
    // parent: below the breakpoint the parent is sized by the 720px canvas
    // itself, so asking it for the space available always answered 720 and the
    // page scrolled sideways.
    const available = container.getBoundingClientRect().width;
    if (available === 0) return;
    let scale = Math.min(available / 720, 1);

    // HEIGHT is the other binding constraint, and only on short viewports. The
    // figure's LAYOUT box is 566 whatever the transform does, so once the stage
    // is shorter than that the box overflows it and grid centring top-aligns
    // it: the figure runs past the fold, 17px of it at 1280x645. The stage sits
    // 24px above the fold, so the room from the figure's top down to the fold
    // is (stage + 24) and the factor that fits is (stage + 16) / 566, leaving
    // 8px. Measured from the stage rather than the figure's own position,
    // because that position depends on where the sticky pin currently is and
    // this runs before the section is ever pinned.
    if (wide.matches && stage) {
      const stageHeight = stage.getBoundingClientRect().height;
      if (stageHeight > 0) scale = Math.min(scale, (stageHeight + 16) / 566);
    }

    for (const canvas of canvases) {
      canvas.style.setProperty('--pv-fig-scale', String(Math.round(scale * 1000) / 1000));
    }
  };

  /**
   * Keep the active beat's centre line INSIDE the diagram, rather than moving
   * the diagram's centre onto it.
   *
   * Centre-matching was right when the diagram was 242px tall: it was shorter
   * than one beat's share of the list, so it had to travel to stay beside the
   * beat it belonged to. At the reference's native 566px it is taller than the
   * whole beat list, and centre-matching would need +/-210px of travel against
   * the 99px the stage has at 1440x900. The clamp then bound on the outer
   * beats and left up to 219px of residual drift, which reads as a diagram
   * that tried to follow and gave up. A resting diagram already brackets every
   * beat's centre line with room to spare, so it stays put and only moves if a
   * beat would fall outside it.
   */
  const pair = (): void => {
    if (!stage || container.dataset.hiwMode !== 'stage') return;
    const index = Number(container.dataset.beat ?? 0);
    const beat = beats[index];
    const figure = figures[index];
    if (!beat || !figure) return;

    const stageRect = stage.getBoundingClientRect();
    const beatRect = beat.getBoundingClientRect();
    const inner = figure.firstElementChild as HTMLElement | null;
    const figHeight = inner?.getBoundingClientRect().height ?? 0;

    // Measured from REST, so the shift is absolute rather than cumulative.
    const wanted = beatRect.top + beatRect.height / 2 - (stageRect.top + stageRect.height / 2);
    const slack = figHeight / 2 - 24; // 24px so a beat never grazes the edge
    const overflow = Math.abs(wanted) - slack;
    const needed = overflow <= 0 ? 0 : Math.sign(wanted) * overflow;
    const limit = Math.max(0, (stageRect.height - figHeight) / 2 - 8);
    const shift = Math.max(-limit, Math.min(limit, needed));
    container.style.setProperty('--pv-hiw-fig-shift', `${Math.round(shift)}px`);
  };

  // `data-hiw` is the HOOK and is never removed; `data-hiw-mode` is the STATE.
  // Keeping them separate matters: the stage layout only exists at >=64rem, so
  // the mode has to agree with the breakpoint, and if the hook itself were the
  // thing being removed then the element would become unfindable on a phone.
  const wide = window.matchMedia('(min-width: 64rem)');
  const sync = (): void => {
    if (wide.matches) {
      container.dataset.hiwMode = 'stage';
      // AFTER the mode is set, never before: the stage only takes its
      // (100vh - nav - 48) height under `data-hiw-mode="stage"`, so measuring
      // first would have sized the figure against a box that did not exist yet.
      scaleFigures();
      if (container.dataset.beat === undefined) container.dataset.beat = '0';
      pair();
      paintRail();
      playOnce(Number(container.dataset.beat ?? 0));
    } else {
      delete container.dataset.hiwMode;
      container.style.removeProperty('--pv-hiw-fig-shift');
      scaleFigures();
    }
  };

  let lastChange = 0;

  const setBeat = (index: string): void => {
    const previous = container.dataset.beat;
    if (previous === index) return;

    const now = performance.now();
    // TWO ways to end up mushing two diagrams together, not one. The exit
    // being in flight is the obvious one. The other is a SINGLE change that
    // skips beats: one wheel tick can carry the centre line from beat 0 to
    // beat 3, and because that is the first change in a while it took the
    // normal crossfade path and put two unrelated diagrams on screen at 0.658
    // and 0.646. A jump of more than one beat is never a dissolve worth
    // watching, so it is cut too.
    const skipped = previous !== undefined && Math.abs(Number(index) - Number(previous)) > 1;
    if (previous !== undefined && (skipped || now - lastChange < EXIT_MS)) {
      // Cut BOTH layers, not just the outgoing one. Cutting only the outgoing
      // leaves the area empty for the incoming figure's whole fade, which
      // measured as a real blank frame on a skip. A cut should look like a
      // cut: the old one goes, the new one is already there.
      const leaving = figures[Number(previous)];
      const entering = figures[Number(index)];
      const snap = (el: HTMLElement | undefined, opacity: string): void => {
        if (!el) return;
        el.style.transition = 'none';
        el.style.opacity = opacity;
        requestAnimationFrame(() => {
          el.style.transition = '';
          el.style.opacity = '';
        });
      };
      snap(leaving, '0');
      snap(entering, '1');
    }
    lastChange = now;
    container.dataset.beat = index;
    pair();
    paintRail();
    playOnce(Number(index));
  };

  /**
   * The rail's fill reaches the ACTIVE NODE, measured. A hardcoded fraction
   * would drift the moment a beat's copy wraps to another line.
   */
  function paintRail(): void {
    const list = container.querySelector<HTMLElement>('.pv-hiw-beats');
    if (!list || container.dataset.hiwMode !== 'stage') return;
    const index = Number(container.dataset.beat ?? 0);
    const node = beats[index]?.querySelector<HTMLElement>('.pv-hiw-node');
    if (!node) return;
    // The track starts 10px down the list's own box, which is where the
    // background layer starts, so the fill is measured from the same origin.
    const listBox = list.getBoundingClientRect();
    const nodeBox = node.getBoundingClientRect();
    const height = Math.max(0, nodeBox.top + nodeBox.height / 2 - listBox.top - 10);
    container.style.setProperty('--pv-hiw-fill', `${Math.round(height)}px`);
  }

  /** Each figure's motion runs the first time its beat becomes active. */
  function playOnce(index: number): void {
    const figure = figures[index];
    if (!figure || figure.dataset.played === 'true') return;
    figure.dataset.played = 'true';
    if (index === 3) countElapsed(figure);
  }

  /** Beat 04's number counts to the value the fixture actually carries. */
  function countElapsed(figure: HTMLElement): void {
    const el = figure.querySelector<HTMLElement>('[data-count-to]');
    if (!el) return;
    const target = Number(el.dataset.countTo);
    if (!Number.isFinite(target)) return;
    const decimals = (el.dataset.countTo ?? '').split('.')[1]?.length ?? 0;
    const from = performance.now();
    const tick = (now: number): void => {
      const t = Math.min((now - from) / 700, 1);
      const eased = 1 - (1 - t) ** 3;
      el.textContent = (target * eased).toFixed(decimals);
      if (t < 1) requestAnimationFrame(tick);
      else el.textContent = target.toFixed(decimals);
    };
    requestAnimationFrame(tick);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const index = (entry.target as HTMLElement).dataset.tick;
        if (index !== undefined) setBeat(index);
      }
    },
    // A one pixel band at the viewport's centre: the active beat is whichever
    // tick the centre line is currently inside.
    { rootMargin: '-50% 0px -50% 0px', threshold: 0 },
  );

  for (const tick of ticks) observer.observe(tick);

  sync();
  wide.addEventListener('change', sync);
  // The pairing is measured, so it has to be remeasured when the box changes.
  window.addEventListener(
    'resize',
    () => {
      pair();
      scaleFigures();
      paintRail();
    },
    { passive: true },
  );

  // Reduced motion can be turned ON mid-session. Without this the stage stays
  // pinned and the diagrams keep swapping for the rest of the visit, because
  // the preference was only ever read once at startup.
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  calm.addEventListener('change', () => {
    if (!calm.matches) return;
    observer.disconnect();
    wide.removeEventListener('change', sync);
    window.removeEventListener('resize', pair);
    delete container.dataset.hiwMode;
    container.style.removeProperty('--pv-hiw-fig-shift');
    for (const figure of figures) {
      figure.style.transition = '';
      figure.style.opacity = '';
    }
  });
}
