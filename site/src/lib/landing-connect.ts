/**
 * The reader names the columns, and the library writes the file again.
 */
import {
  fileOf,
  shapeOf,
  type PostingColumn,
  type PostingDraft,
  type PostingField,
} from './product/connect-run';

/** The text cut around the invoice number, which every page sets in its own blue. */
export function around(text: string, number: string): string[] {
  const at = number ? text.indexOf(number) : -1;
  return at === -1 ? [text] : [text.slice(0, at), number, text.slice(at + number.length)];
}

function print(out: HTMLElement, text: string, number: string): void {
  out.replaceChildren(
    ...around(text, number).map((part, i) => {
      if (i !== 1) return part;
      const b = document.createElement('b');
      b.textContent = part;
      return b;
    }),
  );
}

/** The home page's square: three shapes of the same line. */
export function initShapes(root: HTMLElement): void {
  const buttons = [...root.querySelectorAll<HTMLElement>('[data-shape]')];
  const files = [...root.querySelectorAll<HTMLElement>('[data-file]')];
  const name = root.querySelector<HTMLElement>('[data-name]')!;
  for (const b of buttons)
    b.addEventListener('click', () => {
      for (const o of buttons) o.setAttribute('aria-pressed', String(o === b));
      for (const f of files) f.hidden = f.dataset.file !== b.dataset.shape;
      name.textContent = shapeOf(b.dataset.shape!).file;
    });
}

/** Connect's own page: every column is the reader's to name, or to leave out. */
export function initColumns(): void {
  const root = document.querySelector<HTMLFormElement>('[data-columns]');
  if (!root) return;
  const draft = JSON.parse(root.dataset.draft!) as PostingDraft;
  const out = document.querySelector<HTMLElement>('[data-out]')!;
  const name = document.querySelector<HTMLElement>('[data-name]')!;
  const copy = document.querySelector<HTMLButtonElement>('[data-copy-file]')!;
  const save = document.querySelector<HTMLAnchorElement>('[data-save]')!;
  const rows = [...root.querySelectorAll<HTMLElement>('[data-row]')];
  let url = '';

  /** The same columns, as a spreadsheet lays them out. */
  const lay = (columns: readonly PostingColumn[], shape: string): void => {
    const grid = document.querySelector<HTMLElement>('[data-grid]')!;
    const wrote = fileOf(draft, columns, 'json');
    grid.hidden = !wrote.ok || shape === 'json';
    if (!wrote.ok) return;
    const [line] = JSON.parse(wrote.text) as Record<string, string | null>[];
    const [names, values] = [...grid.querySelectorAll('tr')];
    if (!names || !values) return;
    const fill = (row: HTMLElement, tag: string, texts: string[]): void =>
      row.replaceChildren(
        ...texts.map((text) => {
          const cell = document.createElement(tag);
          print(cell, text, tag === 'td' ? (draft.reference ?? '') : '');
          return cell;
        }),
      );
    fill(
      names,
      'th',
      columns.map((c) => c.name),
    );
    fill(
      values,
      'td',
      columns.map((c) => {
        const text = line?.[c.name] ?? '';
        return shape === 'semi' && 'from' in c && c.from === 'amount'
          ? text.replace('.', ',')
          : text;
      }),
    );
  };

  const run = (): void => {
    const columns = rows.flatMap((row): PostingColumn[] => {
      const keep = row.querySelector<HTMLInputElement>('[type=checkbox]')!.checked;
      row.toggleAttribute('data-out-of-it', !keep);
      if (!keep) return [];
      const column = row.querySelector<HTMLInputElement>('[data-name-of]')!.value;
      const own = row.querySelector<HTMLInputElement>('[data-own]');
      return [
        own
          ? { name: column, value: own.value }
          : { name: column, from: row.dataset.row as PostingField },
      ];
    });
    const shape = String(new FormData(root).get('shape'));
    const wrote = fileOf(draft, columns, shape);
    const file = shapeOf(shape).file;
    lay(columns, wrote.ok ? shape : 'json');
    name.textContent = wrote.ok ? file : 'Nothing was written';
    out.toggleAttribute('data-refused', !wrote.ok);
    copy.disabled = !wrote.ok;
    save.toggleAttribute('data-off', !wrote.ok);
    URL.revokeObjectURL(url);
    if (!wrote.ok) {
      out.textContent = `${wrote.why.charAt(0).toUpperCase()}${wrote.why.slice(1)}.`;
      save.removeAttribute('href');
      return;
    }
    print(out, wrote.text, draft.reference ?? '');
    copy.dataset.copy = wrote.text;
    url = URL.createObjectURL(new Blob([wrote.text], { type: 'text/plain' }));
    save.href = url;
    save.download = file;
  };
  root.addEventListener('input', run);
  root.addEventListener('submit', (e) => e.preventDefault());
  run();
}
