/**
 * A toast: the result of an action, gone on its own.
 *
 * Extracted from the console's overlay module, which went with the console in
 * ADR-0052. This is the only part of it the three action screens still need,
 * and copying an artifact is the only thing that raises one.
 *
 * `role="status"` and `aria-live="polite"` live on the host element, so a result
 * is announced without stealing focus. A toast that took focus would interrupt
 * whatever the action it is reporting on was part of.
 *
 * Safe to call on a page with no host: it returns rather than throwing, so a
 * screen that has no toast is not a screen that breaks.
 */
export function toast(message: string, ms = 3200): void {
  const host = document.querySelector<HTMLElement>('[data-toast-host]');
  if (!host) return;
  host.textContent = message;
  host.hidden = false;
  window.clearTimeout(Number(host.dataset.timer ?? '0'));
  host.dataset.timer = String(window.setTimeout(() => (host.hidden = true), ms));
}
