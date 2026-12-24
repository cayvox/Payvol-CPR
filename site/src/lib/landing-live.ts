/** Copy buttons, on every page with the site's footer: one listener, and it is said aloud. */
export function initSmall(): void {
  const live = document.createElement('span');
  live.className = 'sr-only';
  live.setAttribute('role', 'status');
  document.body.append(live);
  document.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-copy]');
    if (!button) return;
    try {
      await navigator.clipboard.writeText(button.dataset.copy!);
      button.dataset.copied = '';
      live.textContent = 'Copied';
      window.setTimeout(() => {
        delete button.dataset.copied;
        live.textContent = '';
      }, 1600);
    } catch {
      /* Without the clipboard the line is still there to select. */
    }
  });
}
