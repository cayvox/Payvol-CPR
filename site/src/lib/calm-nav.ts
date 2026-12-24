/**
 * The home page's bar, its three menus and the phone menu.
 *
 * The menus are the WAI-ARIA disclosure pattern: a button with aria-expanded
 * beside the panel it opens. The phone menu is a modal `<dialog>`, so the
 * browser itself keeps the focus inside and the page behind out of reach.
 *
 * The markup works without any of this. Every trigger is a link to its section
 * and "Menu" is a link to the footer; this file turns them into buttons.
 */

/** From nothing to the first menu: long enough that crossing the bar opens none. */
const OPEN_MS = 90;
/** From an open menu to its neighbour. */
const SWITCH_MS = 70;
/** After the pointer has left the bar and the panel. */
const LEAVE_MS = 200;
/** While the hand is on its way into the panel, look again this often. */
const AGAIN_MS = 70;
/** Page scroll that puts an open menu away. */
const SCROLL_CLOSE = 32;
/** Above this the bar never leaves: it is still the top of the page. */
const STAY_ABOVE = 480;
/** Scroll smaller than this is a resting hand, not a direction. */
const JITTER = 4;

/** Where the menus are menus; below it they are the phone menu. In styles/landing/nav.css too. */
export const WIDE = '(min-width: 56.3125em)';

export interface Point {
  x: number;
  y: number;
}

/** The edge a hand crosses to enter the panel, as wide as what is in it. */
export interface Edge {
  y: number;
  left: number;
  right: number;
}

/**
 * Whether a hand that went `from` one point `to` another is on its way into the
 * panel: carried on, its line meets the panel's edge within what the panel
 * holds. A hand moving along the bar drifts a pixel or two, and its line meets
 * that edge far outside.
 */
export function isEntering(from: Point, to: Point, edge: Edge): boolean {
  const down = to.y - from.y;
  if (down < 1) return false;
  if (to.y >= edge.y) return true;
  const meets = to.x + ((to.x - from.x) * (edge.y - to.y)) / down;
  return meets > edge.left && meets < edge.right;
}

/**
 * Whether the bar is out of the way: it leaves as the reader reads down, and
 * comes back at the first move up. A resting hand changes nothing.
 */
export function isAway(was: boolean, y: number, lastY: number): boolean {
  if (y < STAY_ABOVE) return false;
  if (Math.abs(y - lastY) < JITTER) return was;
  return y > lastY;
}

/** The place `step` further along a list, or none past either end. */
export function stepTo<T>(list: readonly T[], from: T, step: number): T | undefined {
  const at = list.indexOf(from);
  return at === -1 ? undefined : list[at + step];
}

/** Put a real button in the place of a no-script link. */
function toButton(link: HTMLAnchorElement, controls: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = link.className;
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', controls);
  button.append(...link.childNodes);
  link.replaceWith(button);
  return button;
}

const linkIn = (event: Event): HTMLAnchorElement | null =>
  event.target instanceof Element ? event.target.closest('a') : null;

/** A link to the page already open would leave the menu standing over it. */
const staysHere = (link: HTMLAnchorElement | null): boolean =>
  link !== null && link.host === location.host && link.pathname === location.pathname;

/* --------------------------------------------------------------- the menus */

interface Menu {
  item: HTMLElement;
  button: HTMLButtonElement;
  panel: HTMLElement;
}

interface Menus {
  isOpen(): boolean;
}

function initMenus(header: HTMLElement, wide: MediaQueryList): Menus {
  const menus: Menu[] = [];
  for (const item of header.querySelectorAll<HTMLElement>('[data-calm-item]')) {
    const link = item.querySelector('a');
    const panel = item.querySelector<HTMLElement>('[data-calm-panel]');
    if (link && panel) menus.push({ item, panel, button: toButton(link, panel.id) });
  }

  let open: Menu | null = null;
  /** Asked for with a click or a key, so a pointer wandering off leaves it. */
  let held = false;
  let openedAt = 0;

  const show = (menu: Menu, hold: boolean): void => {
    held = held || hold;
    if (open === menu || !wide.matches) return;
    if (open) {
      const onward = menus.indexOf(menu) > menus.indexOf(open);
      header.style.setProperty('--dir', onward ? '1' : '-1');
      open.button.setAttribute('aria-expanded', 'false');
      delete open.panel.dataset.open;
      header.dataset.moved = '';
      /* The one that was open stays under the one that covers it. */
      for (const { panel } of menus) panel.toggleAttribute('data-was', panel === open.panel);
    }
    open = menu;
    openedAt = window.scrollY;
    menu.button.setAttribute('aria-expanded', 'true');
    menu.panel.dataset.open = '';
    header.dataset.menu = '';
    delete header.dataset.away;
  };

  const hide = (focusBack = false): void => {
    window.clearTimeout(timer);
    if (!open) return;
    const { button, panel } = open;
    /* The panel is about to be hidden, and the focus must not go with it. */
    const inside = panel.contains(document.activeElement);
    delete header.dataset.moved;
    for (const menu of menus) delete menu.panel.dataset.was;
    /* The change of rule above has to be seen before the panel shuts. */
    void panel.offsetWidth;
    open = null;
    held = false;
    button.setAttribute('aria-expanded', 'false');
    delete panel.dataset.open;
    delete header.dataset.menu;
    if (inside || focusBack) button.focus({ preventScroll: true });
  };

  /* ---- the pointer ---- */
  type Zone = Menu | 'bar' | 'away';
  let zone: Zone = 'away';
  let timer = 0;
  let from: Point = { x: 0, y: 0 };
  let last: Point = from;

  const edgeOf = (menu: Menu): Edge => {
    const { top } = menu.panel.getBoundingClientRect();
    const { left, right } = (menu.panel.firstElementChild ?? menu.panel).getBoundingClientRect();
    return { y: top, left, right };
  };

  const arrive = (): void => {
    if (zone === open) return;
    if (open && zone !== 'away' && isEntering(from, last, edgeOf(open))) {
      from = last;
      timer = window.setTimeout(arrive, AGAIN_MS);
    } else if (typeof zone === 'object') show(zone, false);
    else if (!held) hide();
  };

  const enter = (next: Zone, event: PointerEvent): void => {
    if (event.pointerType === 'touch' || next === zone) return;
    from = last;
    zone = next;
    last = { x: event.clientX, y: event.clientY };
    window.clearTimeout(timer);
    const wait = typeof next === 'string' ? LEAVE_MS : open ? SWITCH_MS : OPEN_MS;
    timer = window.setTimeout(arrive, wait);
  };

  header.addEventListener('pointerover', (event) => {
    const target = event.target as Node;
    enter(menus.find((m) => m.item.contains(target)) ?? 'bar', event);
  });
  header.addEventListener('pointermove', (event) => {
    last = { x: event.clientX, y: event.clientY };
  });
  header.addEventListener('pointerleave', (event) => enter('away', event));

  for (const menu of menus) {
    menu.button.addEventListener('click', () => {
      window.clearTimeout(timer);
      /* The first click on a menu that hover opened means "yes, this one". */
      if (open === menu && held) hide();
      else show(menu, true);
    });
    menu.panel.addEventListener('click', (event) => {
      if (staysHere(linkIn(event))) hide();
    });
  }

  document.addEventListener('pointerdown', (event) => {
    if (open && !header.contains(event.target as Node)) hide();
  });

  /* ---- the keyboard ---- */
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open) hide(held);
  });

  /* Focus moving on closes the menu. Focus going nowhere does not: that is a
     click on the panel's own paper. */
  header.addEventListener('focusout', (event) => {
    const next = event.relatedTarget;
    if (open && next instanceof Node && !open.item.contains(next)) {
      if (!menus.some((m) => m.button === next)) hide();
      else if (open.panel.contains(event.target as Node)) hide();
    }
  });

  const bar = [...header.querySelectorAll<HTMLElement>('[data-calm-bar] > li > :is(a, button)')];
  header.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const here = document.activeElement;
    if (!(here instanceof HTMLElement)) return;
    const along = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const down = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const menu = menus.find((m) => m.button === here);
    let to: HTMLElement | undefined;

    if (along && bar.includes(here)) {
      to = stepTo(bar, here, along);
      const next = menus.find((m) => m.button === to);
      /* An open menu follows the focus along the bar. */
      if (open && next) show(next, true);
    } else if (down === 1 && menu) {
      show(menu, true);
      to = menu.panel.querySelector('a') ?? undefined;
    } else if (down && open?.panel.contains(here)) {
      const links = [...open.panel.querySelectorAll<HTMLElement>('a')];
      to = stepTo(links, here, down) ?? (down === -1 ? open.button : undefined);
    } else return;

    event.preventDefault();
    to?.focus();
  });

  window.addEventListener(
    'scroll',
    () => {
      if (open && Math.abs(window.scrollY - openedAt) > SCROLL_CLOSE) hide();
    },
    { passive: true },
  );
  wide.addEventListener('change', () => hide());

  /* The photographs come once the page itself has arrived, and before the first
     menu is asked for. A phone, which never shows them, never fetches them. */
  const fetchPictures = (): void => {
    if (!wide.matches) return;
    for (const { panel } of menus) {
      const picture = panel.querySelector('img');
      if (picture) picture.loading = 'eager';
    }
  };
  if (document.readyState === 'complete') fetchPictures();
  else window.addEventListener('load', fetchPictures, { once: true });

  /* A page restored by the back button comes back with its menu shut. */
  window.addEventListener('pagehide', () => hide());

  return { isOpen: () => open !== null };
}

/* ---------------------------------------------------------- the phone menu */

function initSheet(header: HTMLElement, sheet: HTMLDialogElement, wide: MediaQueryList): void {
  const link = header.querySelector<HTMLAnchorElement>('[data-calm-menu]');
  const shut = sheet.querySelector<HTMLButtonElement>('[data-calm-close]');
  if (!link || !shut) return;
  const button = toButton(link, sheet.id);
  const groups = [...sheet.querySelectorAll('details')];

  button.addEventListener('click', () => {
    groups.forEach((group, i) => (group.open = i === 0));
    sheet.showModal();
    shut.focus();
    button.setAttribute('aria-expanded', 'true');
    document.documentElement.dataset.calmLocked = '';
  });
  shut.addEventListener('click', () => sheet.close());
  /* Escape closes a dialog by itself; both ways end here. */
  sheet.addEventListener('close', () => {
    button.setAttribute('aria-expanded', 'false');
    delete document.documentElement.dataset.calmLocked;
    if (!wide.matches) button.focus({ preventScroll: true });
  });
  sheet.addEventListener('click', (event) => {
    if (staysHere(linkIn(event))) sheet.close();
  });

  /* A dialog lets Tab out into the browser's own controls. Here it goes round. */
  sheet.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const stops = [...sheet.querySelectorAll<HTMLElement>('a, button, summary')].filter((el) =>
      el.checkVisibility(),
    );
    const [first, last] = event.shiftKey ? [stops.at(-1), stops[0]] : [stops[0], stops.at(-1)];
    if (document.activeElement !== last) return;
    event.preventDefault();
    first?.focus();
  });

  wide.addEventListener('change', () => sheet.close());
  window.addEventListener('pagehide', () => sheet.close());
}

/* ----------------------------------------------------------------- the bar */

function initBar(header: HTMLElement, menus: Menus): void {
  let lastY = window.scrollY;
  const update = (): void => {
    const y = window.scrollY;
    header.toggleAttribute('data-stuck', y > 0);
    /* Never while a menu is open or the keyboard is in the bar. */
    const busy = menus.isOpen() || header.querySelector(':focus-visible') !== null;
    const away = !busy && isAway('away' in header.dataset, y, lastY);
    header.toggleAttribute('data-away', away);
    if (Math.abs(y - lastY) >= JITTER) lastY = y;
  };
  update();
  window.addEventListener('scroll', update, { passive: true });
  header.addEventListener('focusin', () => delete header.dataset.away);
}

export function initCalmNav(root: ParentNode = document): void {
  const header = root.querySelector<HTMLElement>('[data-calm-nav]');
  const sheet = root.querySelector<HTMLDialogElement>('[data-calm-sheet]');
  if (!header) return;
  const wide = window.matchMedia(WIDE);
  initBar(header, initMenus(header, wide));
  if (sheet) initSheet(header, sheet, wide);
}
