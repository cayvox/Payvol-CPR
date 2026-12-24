/**
 * What the docs do beyond their text: the heading being read is marked beside
 * it, a sample or the whole page copies with one press, and the search. Every
 * page is complete without them.
 */
import { find, marked, words, type Entry } from './docs/search';

/** Copying says so on the button and to a screen reader, never by reading the code out. */
function initSamples(): void {
  const said = document.createElement('span');
  said.className = 'sr-only';
  said.setAttribute('role', 'status');
  document.querySelector('.dx, .di')?.append(said);
  document.addEventListener('click', async (e) => {
    const button = (e.target as Element).closest<HTMLElement>('.dx-copy');
    if (!button) return;
    try {
      await navigator.clipboard.writeText(button.dataset.copy!);
    } catch {
      return;
    }
    button.dataset.copied = '';
    said.textContent = 'Copied';
    window.setTimeout(() => {
      delete button.dataset.copied;
      said.textContent = '';
    }, 1600);
  });
}

/** The last heading that has passed the reading line, or the first one. */
export function headingAt(tops: readonly number[], line: number): number {
  let at = 0;
  tops.forEach((top, i) => {
    if (top <= line) at = i;
  });
  return at;
}

function initRail(): void {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-doc-anchor]')];
  const heads = links.map((a) => document.getElementById(a.dataset.docAnchor!));
  if (links.length === 0 || heads.some((h) => !h)) return;
  let asked = 0;
  const look = (): void => {
    asked = 0;
    const tops = heads.map((h) => h!.getBoundingClientRect().top);
    const end = window.innerHeight + window.scrollY >= document.body.scrollHeight - 2;
    const at = end ? links.length - 1 : headingAt(tops, window.innerHeight * 0.25);
    links.forEach((a, i) => a.toggleAttribute('data-on', i === at));
  };
  look();
  window.addEventListener('scroll', () => (asked ||= requestAnimationFrame(look)), {
    passive: true,
  });
  window.addEventListener('resize', look);
}

/** Which characters of two identifiers differ. */
export const changed = (was: string, is: string): number[] =>
  [...is].flatMap((c, i) => (c === was[i] ? [] : [i]));

/** Type another reference, and the identifier is worked out again on this page. */
async function initDigits(): Promise<void> {
  const box = document.querySelector<HTMLElement>('[data-doc-digits]');
  if (!box) return;
  const input = box.querySelector('input')!;
  const out = box.querySelector<HTMLElement>('[data-out]')!;
  const say = box.querySelector<HTMLElement>('[data-say]')!;
  const base = JSON.parse(box.dataset.input!);
  const { runRequest } = await import('./product/request-run');
  const first = out.textContent!;
  const look = (): void => {
    const got = runRequest({ ...base, reference: input.value });
    if (!got.ok) {
      say.textContent = got.message;
      return;
    }
    const { digest } = got.artifact;
    const moved = changed(first, digest);
    out.replaceChildren(
      ...[...digest].map((c, i) => {
        const cell = document.createElement('i');
        cell.textContent = c;
        cell.toggleAttribute('data-new', moved.includes(i));
        return cell;
      }),
    );
    say.textContent =
      moved.length === 0
        ? 'Change one character.'
        : `${moved.length} of ${digest.length} characters are different.`;
  };
  input.addEventListener('input', look);
  look();
}

/**
 * The request on the first page, seen three ways. Pointing at a part marks it
 * in all of them; writing another amount or number writes all of them again.
 */
async function initOne(): Promise<void> {
  const root = document.querySelector<HTMLElement>('[data-doc-one]');
  if (!root) return;
  const [{ made, said }, { followLit }] = await Promise.all([
    import('./landing-request'),
    import('./front-qr'),
  ]);
  type Name = 'payee' | 'asset' | 'amount' | 'number';
  const LIT = { payee: 'payee', asset: null, amount: 'amount', number: 'reference' } as const;
  const base = JSON.parse(root.dataset.input!);
  const say = root.querySelector<HTMLElement>('[data-say]')!;
  const tabs = [...root.querySelectorAll<HTMLElement>('[data-part]')];
  const fields = [...root.querySelectorAll<HTMLInputElement>('input')];
  const [amount, number] = fields as [HTMLInputElement, HTMLInputElement];
  const parts = (name: Name): HTMLElement[] => [
    ...root.querySelectorAll<HTMLElement>(`[data-f="${name}"]`),
  ];
  const qr = followLit(root.querySelector<SVGSVGElement>('[data-code] svg')!, root.dataset.uri!, 0);
  let uri = root.dataset.uri!;
  let chosen: Name = 'number';

  const mark = (name: Name): void => {
    if (root.dataset.on === name) return;
    root.dataset.on = name;
    qr.light(LIT[name]);
    for (const t of tabs) t.setAttribute('aria-pressed', String(t.dataset.part === name));
  };
  const choose = (name: Name): void => mark((chosen = name));
  const write = (): void => {
    for (const f of fields) f.style.setProperty('--ch', String(Math.max(3, f.value.length)));
    const now = made(base, amount.value.trim(), number.value.trim());
    amount.setAttribute('aria-invalid', String(!now.ok && now.field === 'amount'));
    number.setAttribute('aria-invalid', String(!now.ok && now.field === 'reference'));
    root.toggleAttribute('data-refused', !now.ok);
    say.textContent = now.ok ? '' : `${now.code} ${now.why}`.trim();
    if (!now.ok || now.uri === uri) return;
    uri = now.uri;
    qr.show(uri);
    const line = said(uri);
    const text = { amount: now.amount, number: now.reference };
    for (const name of ['amount', 'number'] as const)
      for (const n of parts(name)) {
        if (n.dataset.as === 'line') n.textContent = line[name][1];
        if (n.dataset.as === 'code')
          n.textContent = `'${text[name].replace(/[\\']/g, (c) => `\\${c}`)}'`;
      }
  };

  for (const t of tabs) t.addEventListener('click', () => choose(t.dataset.part as Name));
  root.addEventListener('pointerover', (e) => {
    const on = (e.target as Element).closest<HTMLElement>('[data-f], [data-part]');
    mark(on ? ((on.dataset.f ?? on.dataset.part) as Name) : chosen);
  });
  root.addEventListener('pointerleave', () => mark(chosen));
  amount.addEventListener('focus', () => choose('amount'));
  number.addEventListener('focus', () => choose('number'));
  for (const f of fields) {
    f.readOnly = false;
    f.addEventListener('input', write);
  }
  root.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault());
  /* A browser may bring back what was typed before the page was left. */
  write();
}

/** The whole page as Markdown, for notes or an assistant. */
function initPage(): void {
  const button = document.querySelector<HTMLElement>('[data-doc-md]');
  const label = button?.querySelector('span');
  if (!button || !label) return;
  const says = label.textContent!;
  button.addEventListener('click', async () => {
    const text = fetch(button.dataset.docMd!).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.text();
    });
    try {
      /* Handed over as a promise, because Safari forgets the press while a fetch runs. */
      const plain = text.then((t) => new Blob([t], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': plain })]);
      button.dataset.copied = '';
      label.textContent = 'Copied';
    } catch {
      window.location.href = button.dataset.docMd!;
      return;
    }
    window.setTimeout(() => {
      delete button.dataset.copied;
      label.textContent = says;
    }, 1600);
  });
}

/** Every page, on a screen with no room for the list beside the text. */
function initDrawer(): void {
  const drawer = document.querySelector<HTMLDialogElement>('[data-doc-drawer]');
  const open = document.querySelector<HTMLElement>('[data-doc-menu]');
  if (!drawer || !open) return;
  open.setAttribute('role', 'button');
  open.setAttribute('aria-haspopup', 'dialog');
  open.addEventListener('click', (e) => {
    e.preventDefault();
    drawer.showModal();
    drawer.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
  });
  drawer.addEventListener('click', (e) => {
    const on = e.target as Element;
    if (on === drawer || on.closest('[data-doc-shut]')) drawer.close();
  });
}

function initSearch(): void {
  const box = document.querySelector<HTMLDialogElement>('[data-doc-search]');
  if (!box) return;
  const input = box.querySelector('input')!;
  const list = box.querySelector<HTMLElement>('[role=listbox]')!;
  const none = box.querySelector<HTMLElement>('[data-doc-none]')!;
  const count = box.querySelector<HTMLElement>('[data-doc-count]')!;
  const offered = [...list.children];
  let index: Promise<Entry[]> | undefined;
  let at = 0;
  let asked = 0;

  const options = (): HTMLElement[] => [...list.querySelectorAll<HTMLElement>('[role=option]')];
  const mark = (to: number, scroll = true): void => {
    const all = options();
    at = all.length ? (to + all.length) % all.length : 0;
    all.forEach((o, i) => {
      o.id = `dx-found-${i}`;
      o.setAttribute('aria-selected', String(i === at));
    });
    if (all.length) input.setAttribute('aria-activedescendant', `dx-found-${at}`);
    else input.removeAttribute('aria-activedescendant');
    if (scroll) all[at]?.scrollIntoView({ block: 'nearest' });
  };
  const load = (): Promise<Entry[]> =>
    (index ??= fetch('/docs/search.json')
      .then((r) => (r.ok ? (r.json() as Promise<Entry[]>) : Promise.reject(new Error('search'))))
      .catch((error: unknown) => {
        index = undefined;
        throw error;
      }));

  const look = async (): Promise<void> => {
    const turn = ++asked;
    const query = input.value;
    const wanted = words(query);
    none.hidden = true;
    count.textContent = '';
    if (wanted.length === 0) {
      list.replaceChildren(...offered);
      mark(0);
      return;
    }
    let entries: Entry[];
    try {
      entries = await load();
    } catch {
      if (turn !== asked) return;
      list.replaceChildren();
      none.textContent = 'The search could not be loaded. The index lists every page.';
      none.hidden = false;
      return;
    }
    if (turn !== asked) return;
    const found = find(entries, query);
    list.replaceChildren(
      ...found.map((group) => {
        const part = document.createElement('div');
        part.setAttribute('role', 'group');
        part.setAttribute('aria-label', group.title);
        const name = document.createElement('p');
        name.textContent = group.title;
        part.append(
          name,
          ...group.hits.map((hit) => {
            const link = document.createElement('a');
            link.setAttribute('role', 'option');
            link.href = hit.href;
            const where = document.createElement('small');
            where.textContent = hit.where;
            const line = document.createElement('span');
            for (const piece of marked(hit.line, wanted)) {
              const el = document.createElement(piece.on ? 'mark' : 'span');
              el.textContent = piece.text;
              line.append(el);
            }
            link.append(where, line);
            return link;
          }),
        );
        return part;
      }),
    );
    if (found.length === 0) {
      none.textContent = `Nothing in the docs says “${query.trim()}”.`;
      none.hidden = false;
    }
    count.textContent = `${options().length} results`;
    list.scrollTop = 0;
    mark(0, false);
  };

  const open = (): void => {
    if (box.open) return;
    box.showModal();
    input.select();
    mark(0);
    load().catch(() => undefined);
  };
  for (const b of document.querySelectorAll('[data-doc-find]')) b.addEventListener('click', open);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  for (const k of document.querySelectorAll('[data-doc-key]')) if (!mac) k.textContent = 'Ctrl K';
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      open();
    }
  });
  input.addEventListener('input', () => void look());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      mark(at + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const link = options()[at] as HTMLAnchorElement | undefined;
      if (!link) return;
      if (e.metaKey || e.ctrlKey) window.open(link.href, '_blank', 'noopener');
      else link.click();
    }
  });
  list.addEventListener('pointermove', (e) => {
    const i = options().indexOf((e.target as Element).closest<HTMLElement>('[role=option]')!);
    if (i >= 0 && i !== at) mark(i, false);
  });
  box.addEventListener('click', (e) => {
    if (e.target === box || (e.target as Element).closest('[role=option]')) box.close();
  });
}

export function initDocs(): void {
  void initDigits();
  void initOne();
  initSamples();
  initRail();
  initPage();
  initDrawer();
  initSearch();
}
