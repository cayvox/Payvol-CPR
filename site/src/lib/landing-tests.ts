/**
 * Run the committed conformance vectors in this tab. The code and the vectors
 * are fetched when the button is pressed, a bar takes the colour of what its own
 * vector returned, and the line underneath reads out what that vector asks.
 */

/** One bar a frame, so the run can be watched; all at once where motion is unwelcome. */
const A_FRAME = 1;
const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initSuite(): void {
  const root = document.querySelector<HTMLElement>('[data-suite]');
  const button = root?.querySelector<HTMLButtonElement>('[data-suite-run]');
  const said = root?.querySelector<HTMLElement>('[data-suite-said]');
  const now = root?.querySelector<HTMLElement>('[data-suite-now]');
  if (!root || !button || !said || !now) return;
  const label = button.querySelector('span')!;
  const cells = new Map(
    [...root.querySelectorAll<HTMLElement>('[data-id]')].map((c) => [c.dataset.id, c]),
  );
  const asks = new Map<Element, string>();

  button.addEventListener('click', async () => {
    if (button.ariaDisabled === 'true') return;
    button.ariaDisabled = 'true';
    label.textContent = 'Running';
    said.textContent = 'Running.';
    try {
      const [{ loadVectors, runVector }, { groupVectors, tellVector }] = await Promise.all([
        import('./product/suite'),
        import('./product/suite-words'),
      ]);
      const groups = groupVectors(await loadVectors());
      for (const c of cells.values()) delete c.dataset.is;
      let passed = 0;
      let run = 0;
      for (const group of groups)
        for (const vector of group.vectors) {
          const { status } = runVector(vector, 'L2');
          if (status === 'passed') passed++;
          const cell = cells.get(vector.id);
          if (cell) {
            cell.dataset.is = status;
            asks.set(cell, tellVector(vector));
          }
          now.textContent = tellVector(vector);
          if (!still() && ++run % A_FRAME === 0) await new Promise(requestAnimationFrame);
        }
      said.textContent = `${passed} of ${cells.size} passed, just now, in your browser.`;
      now.textContent = 'Pick a bar to read what it asks.';
      label.textContent = 'Run them again';
    } catch {
      said.textContent = 'The tests could not be loaded. Nothing was run.';
      now.textContent = '';
      label.textContent = 'Try again';
    } finally {
      button.ariaDisabled = null;
    }
  });

  root.addEventListener('pointerover', (e) => {
    const says = asks.get(e.target as Element);
    if (says && button.ariaDisabled !== 'true') now.textContent = says;
  });
}
