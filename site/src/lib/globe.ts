/**
 * Hero globe: a dotted sphere carrying one live journey at a time.
 *
 * Library: cobe 2.0.1 (MIT, zero dependencies, 5.8KB gzipped).
 *
 * LIBRARY FINDING (verified in the installed package, not assumed): cobe
 * 2.0.1's README documents an `onRender` per-frame callback, but the SHIPPED
 * JS contains zero references to it and it is absent from the type
 * definitions. It is documentation for an API this version does not
 * implement. Everything here is therefore driven from our own
 * requestAnimationFrame loop calling `globe.update()`, which the shipped code
 * does implement for phi, theta, markers and arcs.
 *
 * ARC PATH DECISION (brief section 2): path (a), cobe's own arcs, extended.
 * cobe cannot animate a travelling head, but it does not need to: the journey
 * arc is GROWN each frame by interpolating its `to` point along the great
 * circle, so the arc's leading end IS the travelling head. Because cobe both
 * draws and projects it, the head and the chips cannot drift out of alignment
 * with the sphere, which an independently projected overlay canvas could.
 * The trail is softened with blue-300 at a thin width; only the head marker
 * carries blue-600.
 *
 * The globe is decorative: it never takes the pointer, renders one static
 * frame under reduced motion, and is removed entirely if WebGL is missing.
 */

import createGlobe from 'cobe';

import { CITIES, CITY_BY_ID, CORRIDORS, isVisible, slerp } from './corridors';
import { prefersReducedMotion } from './motion';

/**
 * Rotation is TIME based, not per frame. v2 incremented phi once per frame,
 * so the globe span faster on a high refresh display: at 120fps it turned in
 * half the intended time. This cannot drift with frame rate.
 */
/**
 * Rotation rate is set from a MEASURED quantity, not a feel: the apparent
 * motion at the disc's centre, as a share of globe width per second. For a
 * sphere of radius r turning at omega rad/s that is (r * omega) / (2r), so
 * omega / 2. Chrome measured the previous 150s revolution at 2.1 percent per
 * second and called it roughly four times the intended resting feel; the
 * target is about 0.5 percent per second, which is omega = 0.0105 rad/s and a
 * revolution near 600s.
 *
 *   plateau  2*pi/600_000 ms  ->  0.52 percent of globe width per second
 *   in flight  x INFLIGHT_FACTOR  ->  0.31 percent per second
 *
 * INFLIGHT_FACTOR rose from 0.3 to 0.6 for the same reason: at a plateau this
 * slow, a further 70 percent cut stops reading as "slower" and starts reading
 * as frozen.
 */
const REVOLUTION_MS = 600_000;
const BASE_RATE = (Math.PI * 2) / REVOLUTION_MS; // radians per millisecond
const INFLIGHT_FACTOR = 0.6; // the transfer stays the most meaningful motion
const EASE_MS = 600; // ramp between the two speeds
const TRAVEL_MS = 6000; // 5 to 7s
/**
 * DEAD AIR. Chrome measured 8 to 9 seconds of a 16 second cycle with nothing
 * in flight. The arc stays on screen for TRAVEL_MS plus HOLD_MS, so the share
 * of the loop carrying something is (TRAVEL + HOLD) / (TRAVEL + HOLD + GAP).
 * At 6000 + 1200 + 3000 that is 70.6 percent, past the two thirds asked for,
 * and the longest dead gap falls from 7.5s to 3.0s.
 */
export const HOLD_MS = 1200; // arc lingers after arrival
export const GAP_MS = 3000;
/** How often the chip labels are checked for collisions. */
const COLLIDE_EVERY_MS = 120;
/**
 * Ambient mode gets its OWN revolution. The hero's 600s plateau is tuned for a
 * page with a headline, a card and five beats competing for attention; on the
 * holding page the world is the only thing on screen, and at 0.52 percent of
 * width per second it does not read as turning at all. 240s is 1.31 percent
 * per second: unmistakably in motion, still calm.
 */
const AMBIENT_REVOLUTION_MS = 240_000;
const AMBIENT_RATE = (Math.PI * 2) / AMBIENT_REVOLUTION_MS;

export interface JourneyEvent {
  from: string;
  to: string;
}

/** Notified when a journey lands, so the card can print its receipt. */
type ArrivalHandler = (event: JourneyEvent) => void;

function hasWebGL(canvas: HTMLCanvasElement): boolean {
  try {
    return Boolean(canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

/**
 * Chip label collision avoidance.
 *
 * Chips ride cobe's own marker anchors, so their positions come from the
 * library's projection and cannot drift, but nothing stopped two of them
 * overlapping: Chrome caught Istanbul's chip sitting on London's label at both
 * 1440 and 390. Priority is CITIES order, which is west to east, so when two
 * labels intersect the later one yields.
 *
 * Runs on a 250ms throttle rather than per frame: it reads layout, and at 60fps
 * that would force a reflow every frame for a decoration.
 */
function resolveChipCollisions(): void {
  const chips = Array.from(document.querySelectorAll<HTMLElement>('.pv-chip'));
  if (chips.length === 0) return;

  const boxes: { el: HTMLElement; rect: DOMRect; flag: DOMRect | null }[] = [];
  for (const chip of chips) {
    delete chip.dataset.collide;
    const label = chip.querySelector<HTMLElement>('.pv-chip-label');
    if (!label) continue;
    const rect = label.getBoundingClientRect();
    if (rect.width === 0 || getComputedStyle(chip).opacity === '0') continue;
    const flagEl = chip.querySelector<HTMLElement>('.pv-chip-flag');
    boxes.push({ el: chip, rect, flag: flagEl ? flagEl.getBoundingClientRect() : null });
  }

  const overlaps = (a: DOMRect, b: DOMRect, pad: number): boolean =>
    a.left - pad < b.right &&
    a.right + pad > b.left &&
    a.top - pad < b.bottom &&
    a.bottom + pad > b.top;

  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i]!;
    if (a.el.dataset.collide) continue; // already yielded: cannot push another
    for (let j = i + 1; j < boxes.length; j += 1) {
      const b = boxes[j]!;
      if (b.el.dataset.collide) continue;
      // 4px of padding on the test. A zero-margin test lets two labels sit
      // one pixel apart and then flip-flop as the sphere turns; padding makes
      // the decision early and stable.
      const pad = 4;
      if (overlaps(a.rect, b.rect, pad)) b.el.dataset.collide = 'true';
    }
  }

  // SECOND PASS: a label covered by another chip's FLAG.
  //
  // The pass above is label against label, which is the right rule when two
  // names crowd each other. It never saw the case that actually made a name
  // unreadable, because a flag is not a label: measured at 390, London's 28px
  // disc covered 434 square pixels of New York's name in twenty samples out of
  // twenty, and no collision was ever recorded.
  //
  // THE RULE IS THE ONE ALREADY AUTHORED, extended: the flag is the position
  // marker and never yields, because losing it would move the city. So the
  // chip that gives way is the COVERED one, and what it gives up is its name.
  for (const box of boxes) {
    if (box.el.dataset.collide) continue;
    for (const other of boxes) {
      if (other === box || other.flag === null) continue;
      // The SAME 4px pad the label test uses, for the same reason. The
      // resolver samples periodically while the sphere keeps turning, so a
      // zero margin test decides only once the overlap already exists: with
      // pad 0 this left eight overlaps across twenty samples, none larger than
      // 12 square pixels, all of them the width of one tick's rotation.
      if (overlaps(box.rect, other.flag, 4)) {
        box.el.dataset.collide = 'true';
        break;
      }
    }
  }
}

export interface GlobeOptions {
  /**
   * Ambient mode: the world turns and nothing else happens. No corridors, no
   * arcs, no arrivals, so the holding page can reuse the signature visual
   * without reusing anything that says what the product does.
   */
  ambient?: boolean;
}

export function initGlobe(onArrival?: ArrivalHandler, options: GlobeOptions = {}): void {
  const canvas = document.getElementById('hero-globe');
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const host = canvas.parentElement;

  if (!hasWebGL(canvas)) {
    host?.remove();
    return;
  }

  const reduced = prefersReducedMotion();
  const size = canvas.clientWidth || 900;
  const theta = 0.22;
  let phi = 4.1;

  // Journey state
  let corridor = 0;
  let travelStart = performance.now() + GAP_MS;
  let arrivedFor = -1;

  const baseMarkers = CITIES.map((c) => ({ location: c.location, size: 0.03, id: c.id }));

  try {
    const globe = createGlobe(canvas, {
      devicePixelRatio: Math.min(window.devicePixelRatio, 2),
      width: size,
      height: size,
      phi,
      theta,
      dark: 0,
      // cobe's land dots are additive, so the body carries a faint tint for
      // them to read against; total presence stays low.
      diffuse: 0.62,
      mapSamples: 16000,
      mapBrightness: 2.4,
      baseColor: [0.86, 0.88, 0.93],
      markerColor: [0.18, 0.32, 0.93],
      glowColor: [1, 1, 1],
      opacity: 0.5,
      markerElevation: 0.01,
      // Softened trail: blue-300 rather than blue-600, thin, low arc.
      arcColor: [0.62, 0.69, 0.98],
      arcWidth: 0.22,
      arcHeight: 0.3,
      // Ambient carries no city markers: they would hint at a network on a
      // page whose whole point is to say nothing.
      markers: options.ambient ? [] : baseMarkers,
      arcs: [],
    });

    // REDUCED MOTION: render exactly one frame and never start a loop. This
    // used to schedule the next frame BEFORE testing `reduced` and only then
    // return, so the loop kept ticking forever doing nothing, and any future
    // edit above that return would have started animating again silently.
    if (reduced) {
      globe.update({ phi, arcs: [], markers: options.ambient ? [] : baseMarkers });
      requestAnimationFrame(() => {
        canvas.style.opacity = '1';
      });
      // RESOLVE ONCE, WITHOUT STARTING THE LOOP. The resolver only ever ran
      // from the frame loop, which this path deliberately never starts, so a
      // reduced motion visitor got the chips exactly as the anchors placed
      // them: measured, forty flag over label overlaps across twenty samples.
      //
      // It cannot run in the same frame as the update. The chips are placed by
      // anchor positioning against markers this frame just drew, and their
      // opacity is driven by custom properties applied with it, so measuring
      // immediately reads boxes that are either stale or still transparent and
      // the resolver skips every chip. This waits for the chips to actually be
      // visible, then resolves once and stops. It is a bounded number of
      // frames, not a loop: nothing animates and nothing is scheduled after.
      if (!options.ambient) {
        let tries = 0;
        const resolveWhenPlaced = (): void => {
          tries += 1;
          const ready = Array.from(document.querySelectorAll<HTMLElement>('.pv-chip')).some(
            (chip) => parseFloat(getComputedStyle(chip).opacity) > 0.99,
          );
          if (ready) {
            resolveChipCollisions();
            return;
          }
          if (tries < 60) requestAnimationFrame(resolveWhenPlaced);
        };
        requestAnimationFrame(resolveWhenPlaced);
      }
      return;
    }

    // Our own frame loop, because this version has no onRender.
    let raf = 0;
    let lastCollide = 0;
    let last = performance.now();
    let speed = 1; // multiplier on BASE_RATE, eased between 1 and INFLIGHT_FACTOR

    const frame = (): void => {
      raf = requestAnimationFrame(frame);

      const now = performance.now();
      if (!options.ambient && now - lastCollide > COLLIDE_EVERY_MS) {
        lastCollide = now;
        resolveChipCollisions();
      }
      const dt = Math.min(now - last, 64); // clamp so a background tab cannot jump the globe
      last = now;
      // Ambient: reuse the `dt` computed above. Recomputing it here would read
      // `now - last` after `last` had already been set to `now`, giving zero
      // every frame and a world that never turns.
      if (options.ambient) {
        phi += AMBIENT_RATE * dt;
        globe.update({ phi, arcs: [], markers: [] });
        return;
      }

      const elapsed = now - travelStart;

      // Ease toward the in-flight speed while a journey is travelling.
      const target = elapsed >= 0 && elapsed <= TRAVEL_MS + 600 ? INFLIGHT_FACTOR : 1;
      speed += (target - speed) * Math.min(dt / EASE_MS, 1);
      phi += BASE_RATE * dt * speed;

      if (elapsed < 0) {
        globe.update({ phi, arcs: [], markers: baseMarkers });
        return;
      }

      const pair = CORRIDORS[corridor % CORRIDORS.length]!;
      const from = CITY_BY_ID.get(pair[0])!;
      const to = CITY_BY_ID.get(pair[1])!;

      // Both endpoints must face the viewer, else move to the next corridor.
      //
      // And they must STILL face it when the journey lands. A corridor with a
      // narrow visibility window can be visible at take-off and gone before
      // touchdown, which lands the arrival — and therefore the receipt print —
      // behind the limb where nobody sees it. That failure mode is a function
      // of rotation speed: at the old 240s revolution every window was wide
      // enough to hide it, and speeding the globe up is what exposes it.
      // `phiEnd` is where phi will be after a full flight at the in-flight
      // speed, plus the ease ramp back down into it.
      const phiEnd = phi + BASE_RATE * (TRAVEL_MS * INFLIGHT_FACTOR + EASE_MS);
      if (
        elapsed < 60 &&
        (!isVisible(from.location, phi, theta) ||
          !isVisible(to.location, phi, theta) ||
          !isVisible(from.location, phiEnd, theta) ||
          !isVisible(to.location, phiEnd, theta))
      ) {
        corridor += 1;
        travelStart = now + 500;
        return;
      }

      const t = Math.min(elapsed / TRAVEL_MS, 1);
      const head = slerp(from.location, to.location, t);

      globe.update({
        phi,
        // Growing arc: its leading end IS the travelling head.
        arcs: [{ from: from.location, to: head, id: 'journey' }],
        markers: [...baseMarkers, { location: head, size: 0.045 }],
      });

      if (t >= 1) {
        if (arrivedFor !== corridor) {
          arrivedFor = corridor;
          onArrival?.({ from: from.id, to: to.id });
        }
        if (elapsed > TRAVEL_MS + HOLD_MS) {
          corridor += 1;
          travelStart = now + GAP_MS;
        }
      }
    };
    raf = requestAnimationFrame(frame);

    requestAnimationFrame(() => {
      canvas.style.opacity = '1';
    });

    // Pause the loop entirely when the tab is hidden. `running` guards against
    // scheduling a second loop: without it, two visibilitychange events in a
    // row would leave two frame chains racing on the same globe.
    let running = true;

    // Reduced motion can be turned ON mid-session, and the preference was only
    // ever read at startup: the world kept turning and the receipt kept
    // swapping for the rest of the visit. Stop and settle on a static frame.
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    calm.addEventListener('change', () => {
      if (!calm.matches || !running) return;
      running = false;
      cancelAnimationFrame(raf);
      globe.update({ phi, arcs: [], markers: options.ambient ? [] : baseMarkers });
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (!running) return;
        running = false;
        cancelAnimationFrame(raf);
      } else {
        if (running || calm.matches) return; // never resume into reduced motion
        running = true;
        last = performance.now();
        travelStart = performance.now() + GAP_MS;
        raf = requestAnimationFrame(frame);
      }
    });

    window.addEventListener(
      'beforeunload',
      () => {
        cancelAnimationFrame(raf);
        globe.destroy();
      },
      { once: true },
    );
  } catch {
    host?.remove();
  }
}
