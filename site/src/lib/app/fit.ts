/**
 * A large figure that is never cut.
 *
 * A cut amount reads as a different amount, so a long one is set smaller until
 * the whole of it fits, and wraps when even the smallest size is too wide.
 */
const SMALLEST = 0.27;

/** Size the `[data-fit]` text in a row. The row's CSS multiplies by `--fit`. */
export function fit(row: HTMLElement | null): void {
  const text = row?.querySelector<HTMLElement>('[data-fit]');
  if (!row || !text) return;
  row.style.setProperty('--fit', '1');
  row.removeAttribute('data-wrap');
  let beside = 0;
  if (getComputedStyle(row).flexWrap === 'nowrap') {
    const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
    for (const other of row.children)
      if (other !== text && other instanceof HTMLElement && other.offsetWidth > 0)
        beside += other.offsetWidth + gap;
  }
  const need = text.scrollWidth;
  const scale = need === 0 ? 1 : Math.min(1, (row.clientWidth - beside) / need);
  row.style.setProperty('--fit', String(Math.max(SMALLEST, Math.floor(scale * 1000) / 1000)));
  row.toggleAttribute('data-wrap', scale < SMALLEST);
}

/** Keep it fitted as the page changes width. */
export function keepFitted(row: HTMLElement | null): void {
  if (row === null) return;
  let width = 0;
  new ResizeObserver(() => {
    if (row.clientWidth === width) return;
    width = row.clientWidth;
    fit(row);
  }).observe(row);
  void document.fonts?.ready.then(() => fit(row));
}
