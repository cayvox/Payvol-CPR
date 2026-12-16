/**
 * 5N Loop, promoted to the top of the kit's own connect modal.
 *
 * WHY THIS IS NOT A PROP. `PartyLayerKit` takes `walletOrder`, and it cannot do
 * this: the modal splits the list into `wallets.filter(isNativeWallet)` and the
 * rest, renders "CIP-0103 Native" then "Available", and `sortByWalletOrder` runs
 * INSIDE each section. Loop is not CIP-0103 native, so it is in the second
 * section behind five wallets and no ordering prop reaches across the boundary.
 * The kit also has no recommended/featured concept at all -- checked against
 * `@partylayer/react@3.0.0`'s type surface and its built bundle, not assumed,
 * and checked again against 3.6.1's source (`orderSection` still sorts inside
 * each section; no prop names a recommended or pinned wallet).
 *
 * THE POPUP STAYS THEIRS, WHICH WAS THE INSTRUCTION. Nothing here forks the
 * modal, restyles it, or moves a node React owns. It CLONES the Loop row into a
 * block above the first section, marks the clone, hides the original, and
 * forwards a press on the clone to the original element. React's tree is exactly
 * what React rendered; the original row is still there, still wired, still
 * handling the click. We add one block and one `display:none`.
 *
 * WHY A CLONE RATHER THAN A MOVE. Moving a node out of the list would put it
 * under a parent React does not expect, and React's next reconciliation of that
 * list can then throw on `removeChild` or silently re-insert it. A clone cannot
 * corrupt a tree it is not in.
 *
 * MATCHED BY NAME, AND THAT IS THE WEAK POINT, SAID PLAINLY. The rendered row
 * carries no wallet id -- no `data-wallet`, no id attribute -- so the only handle
 * is the display name the registry supplies. If the registry renames 5N Loop, the
 * promotion silently stops happening. It fails to the kit's own unmodified modal,
 * which is the right way for this to break, and `recommended-wallet.test.ts`
 * pins the name so a rename fails a test rather than a screen.
 *
 * THE KIT'S CLASS NAMES ARE THE OTHER WEAK POINT, AND THEY DID BREAK (ADR-0129).
 * `@partylayer/react@3.6.0` renamed the row from `.pl-wallet-row` to `.pl-row`.
 * The old selector then matched nothing, so the promotion stopped without an
 * error, and the test passed because it read only this file. The test now reads
 * the installed kit and fails when a class this module needs is not in it.
 */

/** The wallet to promote, by the name the registry renders. */
const RECOMMENDED = /5n\s*loop/i;

/** Marks the block we own, so it is never mistaken for the kit's markup. */
const OURS = 'data-pv-recommended';

/** Every row the modal renders. The class is the kit's (`renderRow`, 3.6.1). */
const ROW = '.pl-row';

/** The wallet's name inside a row: the first span of the kit's name line. */
const ROW_NAME = '.pl-row-name > span';

function isVisible(el: Element): boolean {
  const r = (el as HTMLElement).getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/**
 * Build the promoted block, or return null when there is nothing to promote.
 *
 * Returns null rather than throwing on every branch that is legitimately empty:
 * no modal open, no Loop row (a search filtered it out), or the row is already
 * first. A promotion that cannot happen is not an error.
 */
function build(doc: Document): HTMLElement | null {
  const rows = [...doc.querySelectorAll(ROW)].filter((r) => !r.hasAttribute(OURS));
  const loop = rows.find((r) => RECOMMENDED.test(r.textContent ?? ''));
  if (loop === undefined || !isVisible(loop)) return null;
  /* Already first: the kit lifts the last-used wallet to the top under its own
     "Last used" heading. Hiding that row would leave the heading over nothing. */
  if (loop === rows[0]) return null;

  const clone = loop.cloneNode(true) as HTMLElement;
  clone.setAttribute(OURS, 'row');
  /* The clone is decorative to assistive tech: the original is still in the
     list, still focusable and still the thing that connects. Two rows for one
     wallet in a screen reader's list would be worse than none. */
  clone.setAttribute('aria-hidden', 'true');
  clone.setAttribute('tabindex', '-1');
  /* The wide layout marks the row shown in its side pane. That mark belongs to
     the original, and the silence notice reads it to name the wallet. */
  clone.removeAttribute('data-current');
  clone.removeAttribute('aria-current');
  clone.addEventListener('click', (e) => {
    e.preventDefault();
    (loop as HTMLElement).click();
  });

  const chip = doc.createElement('span');
  chip.setAttribute(OURS, 'chip');
  chip.className = 'pv-rec-chip';
  chip.textContent = 'recommended';

  /*
   * AFTER THE NAME, WHICH IS WHERE THE KIT PUTS ITS OWN BADGES.
   *
   * 3.0.0 had no class naming the title, so this searched for the deepest leaf
   * holding the name. 3.6.1 renders `.pl-row-name` with the name in its first
   * span and the badges after it, so the chip goes after that span. Falling back
   * to the row's end keeps the chip somewhere sensible if the markup changes,
   * rather than in front of the icon.
   */
  const name = clone.querySelector(ROW_NAME);
  if (name === null) clone.append(chip);
  else name.after(chip);

  const block = doc.createElement('div');
  block.setAttribute(OURS, 'block');
  block.className = 'pv-rec';
  const head = doc.createElement('p');
  head.className = 'pv-rec-head';
  head.textContent = 'Recommended';
  block.append(head, clone);
  return block;
}

/** On a section count we changed: `<what the kit wrote>:<what we wrote>`. */
const COUNT = 'data-pv-rec-count';

/**
 * The count in the heading of the section a row sits in, one lower.
 *
 * 3.6.1 shows each section's size beside its heading (`.pl-sec`, a title span
 * and a count span). Hiding the original Loop row left "CIP-0103 Native 6" over
 * five rows. The count's text node is changed in place, never replaced: React
 * keeps a reference to that node and writes the next count into it. A heading
 * whose section is left empty is hidden like the row.
 */
function lowerSectionCount(row: HTMLElement): void {
  let heading = row.previousElementSibling;
  while (heading !== null && !heading.classList.contains('pl-sec')) {
    heading = heading.previousElementSibling;
  }
  const text = heading?.lastElementChild?.firstChild;
  if (heading === null || heading === undefined || text?.nodeType !== Node.TEXT_NODE) return;
  const shown = text.nodeValue ?? '';
  if (!/^\d+$/.test(shown)) return;
  const lowered = String(Number(shown) - 1);
  text.nodeValue = lowered;
  heading.lastElementChild?.setAttribute(COUNT, `${shown}:${lowered}`);
  if (lowered === '0') {
    (heading as HTMLElement).style.display = 'none';
    heading.setAttribute('data-pv-rec-hidden', 'true');
  }
}

/**
 * Undo everything this module wrote. A count goes back only if it still shows
 * what we wrote: if React has written a new count since, that one is right.
 */
function restore(doc: Document): void {
  for (const old of doc.querySelectorAll(`[${OURS}]`)) old.remove();
  for (const hidden of doc.querySelectorAll<HTMLElement>('[data-pv-rec-hidden]')) {
    hidden.style.removeProperty('display');
    hidden.removeAttribute('data-pv-rec-hidden');
  }
  for (const count of doc.querySelectorAll(`[${COUNT}]`)) {
    const [kit, ours] = (count.getAttribute(COUNT) ?? '').split(':');
    const text = count.firstChild;
    if (text?.nodeType === Node.TEXT_NODE && text.nodeValue === ours && kit !== undefined) {
      text.nodeValue = kit;
    }
    count.removeAttribute(COUNT);
  }
}

export function initRecommendedWallet(doc: Document = document): () => void {
  let observer: MutationObserver | null = null;
  let queued = 0;

  const write = (): void => {
    /*
     * THE OBSERVER IS DISCONNECTED ACROSS OUR OWN WRITES, and the first version
     * was not -- it used a synchronous `applying` flag, which does nothing: a
     * MutationObserver callback runs in a microtask AFTER the flag is already
     * back to false, so every write scheduled another callback and the page span
     * at 100% CPU until the run timed out. The flag was checking the wrong
     * moment. Disconnecting is the only thing that drops the records our own
     * mutations produce.
     */
    observer?.disconnect();
    try {
      restore(doc);

      const block = build(doc);
      if (block === null) return;

      const first = doc.querySelector(ROW);
      const list = first?.parentElement;
      if (list === null || list === undefined) return;

      /* In 3.6.1 the rows and their section headings (`.pl-sec`) are siblings in
         one `.pl-list`. The block goes just above that list, inside the same
         pane, so it sits above every heading and keeps the pane's row styles
         (`.pl-pane-l .pl-row` in the wide layout). Nothing is put inside the
         list React renders. */
      const parent = list.parentElement;
      if (parent === null) return;
      parent.insertBefore(block, list);

      const loop = [...doc.querySelectorAll<HTMLElement>(ROW)].find(
        (r) => !r.hasAttribute(OURS) && RECOMMENDED.test(r.textContent ?? ''),
      );
      if (loop !== undefined) {
        loop.style.display = 'none';
        loop.setAttribute('data-pv-rec-hidden', 'true');
        lowerSectionCount(loop);
      }
    } finally {
      if (observer !== null) observer.observe(doc.body, { childList: true, subtree: true });
    }
  };

  /* Coalesced to one write per frame. The kit's modal mounts in a burst of
     mutations and reacting to each one would rebuild the block dozens of times
     for one visible change. */
  const schedule = (): void => {
    if (queued !== 0) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      write();
    });
  };

  observer = new MutationObserver(schedule);
  observer.observe(doc.body, { childList: true, subtree: true });
  schedule();

  return () => {
    if (queued !== 0) cancelAnimationFrame(queued);
    observer?.disconnect();
    observer = null;
    restore(doc);
  };
}
