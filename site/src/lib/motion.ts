/**
 * Motion tokens, mirrored from the CSS
 * custom properties in styles/global.css so scripted animation and CSS
 * transitions cannot drift apart.
 *
 * Rules that come with them:
 * - reveal runs ONCE per element, never on re-scroll
 * - hover animates color and background only
 * - feature is reserved for at most one expensive moment per section
 * - every animation has a static end state; reduced motion skips straight to it
 */

export const MOTION = {
  reveal: { duration: 0.8, ease: 'cubic-bezier(0.44, 0, 0.13, 0.96)', shiftPx: 16 },
  hover: { duration: 0.25, ease: 'power1.out' },
  feature: { duration: 0.6, ease: 'cubic-bezier(0.77, 0, 0.175, 1)' },
} as const;

/** True when the visitor asked for reduced motion. */
export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Reveal every `.pv-reveal` once as it enters the viewport, with no library:
 * IntersectionObserver plus the CSS transition above. GSAP is reserved for the
 * pinned sequences and the hero loop, so the landing's baseline motion costs
 * no JavaScript payload.
 */
export function initReveals(root: ParentNode = document): void {
  const targets = Array.from(root.querySelectorAll<HTMLElement>('.pv-reveal'));
  if (!targets.length) return;
  if (prefersReducedMotion()) return; // elements already sit at their end state

  for (const el of targets) el.dataset.reveal = 'pending';

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        el.dataset.reveal = 'in';
        observer.unobserve(el); // once, never replayed
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.1 },
  );

  for (const el of targets) observer.observe(el);
}

/**
 * Draw every `.pv-fig` schematic once as it enters the viewport.
 *
 * The same contract as `initReveals` and for the same reason: the figure's
 * FINAL state is its default in CSS, so a visitor with no JavaScript sees the
 * finished schematic rather than an empty box. This function opts an element
 * into animation by marking it `pending`, and only then flips it to `in`.
 *
 * Under reduced motion it returns before marking anything, so every figure
 * stays at its drawn end state. It never removes `in`, so nothing replays and
 * nothing loops: the design system's rule is that a figure draws once on entry,
 * and anything that orbits or marches is a bug.
 */
export function initFigures(root: ParentNode = document): void {
  const figures = Array.from(root.querySelectorAll<HTMLElement>('.pv-schematic'));
  if (!figures.length) return;
  if (prefersReducedMotion()) return; // already at the drawn end state

  for (const el of figures) el.dataset.schematic = 'pending';

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        el.dataset.schematic = 'in';
        observer.unobserve(el); // once, never replayed
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.25 },
  );

  for (const el of figures) observer.observe(el);
}

/**
 * The bento hover spotlight: a radial gradient that follows the cursor.
 *
 * Pointer-driven and purely decorative, so it is skipped entirely under reduced
 * motion and on devices with no fine pointer, where the listener would never
 * fire usefully but would still cost a handler per cell.
 */
export function initSpotlight(root: ParentNode = document): void {
  if (prefersReducedMotion()) return;
  if (!window.matchMedia('(pointer: fine)').matches) return;

  for (const cell of Array.from(root.querySelectorAll<HTMLElement>('.pv-ds-bx'))) {
    cell.addEventListener('pointermove', (event) => {
      const box = cell.getBoundingClientRect();
      cell.style.setProperty('--mx', `${event.clientX - box.left}px`);
      cell.style.setProperty('--my', `${event.clientY - box.top}px`);
    });
  }
}
