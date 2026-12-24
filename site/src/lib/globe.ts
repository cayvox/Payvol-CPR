/**
 * The world on the holding page: a dotted sphere that turns, and nothing else.
 *
 * Library: cobe 2.0.1 (MIT, zero dependencies). Its README documents an
 * `onRender` callback that the shipped JS does not implement, so the turning is
 * driven from our own requestAnimationFrame loop calling `globe.update()`.
 *
 * It is decorative: it never takes the pointer, renders one still frame under
 * reduced motion, and is removed entirely if WebGL is missing.
 */
import createGlobe from 'cobe';

/**
 * Time based, not per frame, so the speed does not follow the display's refresh
 * rate. One turn in 240 seconds is 1.31 percent of the globe's width a second
 * at its centre: unmistakably in motion, still calm.
 */
const RATE = (Math.PI * 2) / 240_000;

function hasWebGL(canvas: HTMLCanvasElement): boolean {
  try {
    return Boolean(canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

export function initGlobe(): void {
  const canvas = document.getElementById('holding-globe');
  if (!(canvas instanceof HTMLCanvasElement)) return;
  const host = canvas.parentElement;
  if (!hasWebGL(canvas)) {
    host?.remove();
    return;
  }

  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const size = canvas.clientWidth || 900;
  let phi = 4.1;

  try {
    const globe = createGlobe(canvas, {
      devicePixelRatio: Math.min(window.devicePixelRatio, 2),
      width: size,
      height: size,
      phi,
      theta: 0.22,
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
      // No city markers: they would hint at a network on a page whose whole
      // point is to say nothing.
      markers: [],
      arcs: [],
    });
    requestAnimationFrame(() => {
      canvas.style.opacity = '1';
    });

    let raf = 0;
    let last = 0;
    const frame = (now: number): void => {
      // Clamped, so a tab that slept cannot make the world jump.
      if (last) phi += RATE * Math.min(now - last, 64);
      last = now;
      globe.update({ phi });
      raf = requestAnimationFrame(frame);
    };
    /** Turn, or stand still: a hidden tab and reduced motion both stop the loop. */
    const settle = (): void => {
      cancelAnimationFrame(raf);
      last = 0;
      if (still.matches) globe.update({ phi });
      else if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    settle();
    still.addEventListener('change', settle);
    document.addEventListener('visibilitychange', settle);
    window.addEventListener('beforeunload', () => {
      cancelAnimationFrame(raf);
      globe.destroy();
    });
  } catch {
    host?.remove();
  }
}
