/**
 * Navbar behaviour: mega dropdowns and the mobile sheet.
 *
 * Hand rolled rather than pulled from a UI kit, per the dependency rule: this
 * is a few hundred bytes and imposes no external look. It follows the
 * WAI-ARIA disclosure pattern (a button with aria-expanded controlling a
 * panel), so it is operable by keyboard and screen reader without arrow-key
 * emulation of a menubar, which would be the wrong pattern for links.
 *
 * Interaction rules from the brief:
 * - open on hover AND on click
 * - 80ms hover intent delay so a pointer passing through does not flicker
 * - close on Escape, on outside click, and when focus leaves the panel
 */

const HOVER_INTENT_MS = 80;
const CLOSE_GRACE_MS = 120;

interface Disclosure {
  root: HTMLElement;
  button: HTMLButtonElement;
  panel: HTMLElement;
}

function collect(root: ParentNode): Disclosure[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-nav-item]')).flatMap((el) => {
    const button = el.querySelector<HTMLButtonElement>('[data-nav-button]');
    const panel = el.querySelector<HTMLElement>('[data-nav-panel]');
    return button && panel ? [{ root: el, button, panel }] : [];
  });
}

export function initNav(root: ParentNode = document): void {
  const items = collect(root);
  const header = root.querySelector<HTMLElement>('[data-header]');

  let openItem: Disclosure | null = null;
  let openTimer: number | undefined;
  let closeTimer: number | undefined;

  const clearTimers = (): void => {
    window.clearTimeout(openTimer);
    window.clearTimeout(closeTimer);
  };

  const close = (item: Disclosure | null): void => {
    if (!item) return;
    item.button.setAttribute('aria-expanded', 'false');
    item.panel.dataset.open = 'false';
    if (openItem === item) openItem = null;
  };

  const open = (item: Disclosure): void => {
    if (openItem && openItem !== item) close(openItem);
    item.button.setAttribute('aria-expanded', 'true');
    item.panel.dataset.open = 'true';
    openItem = item;
  };

  for (const item of items) {
    // Pointer: intent delay in, grace period out.
    item.root.addEventListener('pointerenter', (event) => {
      if ((event as PointerEvent).pointerType === 'touch') return;
      clearTimers();
      openTimer = window.setTimeout(() => open(item), HOVER_INTENT_MS);
    });

    item.root.addEventListener('pointerleave', (event) => {
      if ((event as PointerEvent).pointerType === 'touch') return;
      clearTimers();
      closeTimer = window.setTimeout(() => close(item), CLOSE_GRACE_MS);
    });

    // Click toggles, so touch and deliberate clicks both work.
    item.button.addEventListener('click', (event) => {
      event.preventDefault();
      clearTimers();
      if (item.panel.dataset.open === 'true') close(item);
      else open(item);
    });

    // Focus leaving the whole item closes it.
    item.root.addEventListener('focusout', (event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (next instanceof Node && item.root.contains(next)) return;
      close(item);
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (openItem) {
      const button = openItem.button;
      close(openItem);
      button.focus();
    }
    closeSheet();
  });

  document.addEventListener('click', (event) => {
    if (!openItem) return;
    const target = event.target;
    if (target instanceof Node && openItem.root.contains(target)) return;
    close(openItem);
  });

  // Scrolled state: translucency, blur, and the faint shadow appear only
  // after the page moves, so the bar is flat and honest at rest.
  if (header) {
    const setScrolled = (): void => {
      header.dataset.scrolled = window.scrollY > 8 ? 'true' : 'false';
    };
    setScrolled();
    window.addEventListener('scroll', setScrolled, { passive: true });
  }

  // ── Mobile sheet ──
  const sheet = root.querySelector<HTMLElement>('[data-sheet]');
  const sheetToggle = root.querySelector<HTMLButtonElement>('[data-sheet-toggle]');
  const sheetClose = root.querySelector<HTMLButtonElement>('[data-sheet-close]');

  function closeSheet(): void {
    if (!sheet || !sheetToggle) return;
    sheet.dataset.open = 'false';
    sheetToggle.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }

  function openSheet(): void {
    if (!sheet || !sheetToggle) return;
    sheet.dataset.open = 'true';
    sheetToggle.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden'; // scroll lock
    sheetClose?.focus();
  }

  sheetToggle?.addEventListener('click', () => {
    if (sheet?.dataset.open === 'true') closeSheet();
    else openSheet();
  });
  sheetClose?.addEventListener('click', closeSheet);
  sheet?.addEventListener('click', (event) => {
    if (event.target instanceof HTMLAnchorElement) closeSheet();
  });
}
