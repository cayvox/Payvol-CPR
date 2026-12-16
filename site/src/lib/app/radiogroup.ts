/**
 * Make a `role="radiogroup"` behave like one for the keyboard.
 *
 * A filter chip row looks like a segmented control and is announced as a
 * radiogroup, and the WAI-ARIA pattern for that is roving tabstop plus arrow
 * keys: Tab moves to the group, arrows move within it, and only the checked
 * item is in the tab order. Without this the markup claims a pattern the page
 * does not implement, which is worse for a screen reader user than plain
 * buttons would have been.
 *
 * BUILD-PROMPT section 7: "the segmented controls operable by arrow keys as
 * radiogroups".
 */
export function wireRadioGroups(root: ParentNode = document): void {
  for (const group of root.querySelectorAll<HTMLElement>('[role="radiogroup"]')) {
    const radios = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
    if (radios.length === 0) continue;

    const select = (next: HTMLElement): void => {
      for (const r of radios) {
        const on = r === next;
        r.setAttribute('aria-checked', String(on));
        // roving tabstop: only the checked radio is reachable by Tab
        r.tabIndex = on ? 0 : -1;
      }
      next.focus();
      next.click();
    };

    // set the initial roving tabstop from whatever is already checked
    const checked = radios.find((r) => r.getAttribute('aria-checked') === 'true') ?? radios[0];
    for (const r of radios) r.tabIndex = r === checked ? 0 : -1;

    group.addEventListener('keydown', (event) => {
      const index = radios.indexOf(event.target as HTMLElement);
      if (index === -1) return;

      let next = -1;
      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          next = (index + 1) % radios.length;
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          next = (index - 1 + radios.length) % radios.length;
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = radios.length - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      select(radios[next] as HTMLElement);
    });
  }
}
