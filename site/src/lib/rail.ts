/**
 * The rail's one motion moment: the gauge number counts to its real value
 * while the trail draws. The trail itself is CSS; this only owns the number,
 * because a number that animates has to end on the exact value the fixture
 * carries, not on a rounded approximation of it.
 *
 * The element already CONTAINS the final value in the HTML, so with no script
 * or with reduced motion the reader sees the real figure and nothing counts.
 */
import { prefersReducedMotion } from './motion';

const DURATION_MS = 700;

export function initRail(root: ParentNode = document): void {
  const value = root.querySelector<HTMLElement>('.pv-gauge-value[data-count-to]');
  if (!value) return;
  if (prefersReducedMotion()) return; // the final figure is already rendered

  const target = Number(value.dataset.countTo);
  if (!Number.isFinite(target)) return;
  const decimals = (value.dataset.countTo ?? '').split('.')[1]?.length ?? 0;

  const cell = value.closest<HTMLElement>('.pv-cell-02');
  if (!cell) return;

  let started = false;
  const run = (): void => {
    if (started) return;
    started = true;
    const from = performance.now();
    const tick = (now: number): void => {
      const t = Math.min((now - from) / DURATION_MS, 1);
      // Same ease as the trail, so the digits and the line finish together.
      const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      value.textContent = (target * eased).toFixed(decimals);
      if (t < 1) requestAnimationFrame(tick);
      else value.textContent = target.toFixed(decimals);
    };
    requestAnimationFrame(tick);
  };

  // The reveal observer owns when the cell is "in"; this just follows it.
  if (cell.dataset.reveal === 'in') {
    run();
    return;
  }
  const observer = new MutationObserver(() => {
    if (cell.dataset.reveal === 'in') {
      observer.disconnect();
      run();
    }
  });
  observer.observe(cell, { attributes: true, attributeFilter: ['data-reveal'] });
}
