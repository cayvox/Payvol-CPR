/**
 * What the docs shell does to a page's own markup: it reads the headings for
 * the list beside the text, and lets a wide table scroll instead of the page.
 */
export interface Anchor {
  id: string;
  label: string;
}

/** The page's own h2 headings, in order. */
export function anchorsOf(html: string): Anchor[] {
  return [...html.matchAll(/<h2\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => ({
    id: m[1]!,
    label: m[2]!
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
  }));
}

/**
 * Tables that a phone can read. A narrow screen sets each row as a block of its
 * own, so a cell carries its column's name, and the roles are written out
 * because `display: block` takes them away.
 */
export function readyTables(html: string): string {
  return html.replace(/<table\b[\s\S]*?<\/table>/g, (table) => {
    const names = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) =>
      m[1]!.replace(/<[^>]*>/g, '').trim(),
    );
    return table
      .replace(/<table\b/, '<table role="table"')
      .replace(/<(thead|tbody)\b/g, '<$1 role="rowgroup"')
      .replace(/<th\b/g, '<th role="columnheader"')
      .replace(/<tr\b[\s\S]*?<\/tr>/g, (row) => {
        let at = 0;
        return row
          .replace(/<tr\b/, '<tr role="row"')
          .replace(/<td\b/g, () => `<td role="cell" data-th="${names[at++] ?? ''}"`);
      });
  });
}
