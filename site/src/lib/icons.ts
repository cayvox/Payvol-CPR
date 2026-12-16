/**
 * Icon loader: reads the svg straight out of the brand kit at BUILD TIME.
 *
 * The kit at /brand is the source of truth and is never edited or redrawn
 * here (ADR-0018), so icons are inlined verbatim and only given sizing and
 * `currentColor` inheritance by the caller. Inlining rather than <img> keeps
 * them themeable and costs no extra request.
 */

const modules = import.meta.glob<string>('../../../brand/icons/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const byName = new Map<string, string>(
  Object.entries(modules).map(([path, source]) => [
    path.split('/').pop()!.replace('.svg', ''),
    source,
  ]),
);

/** Every icon name available in the kit. */
export const ICON_NAMES: string[] = [...byName.keys()].sort();

/**
 * Inline an icon's markup with the given classes applied to its root svg.
 * Throws at build time on an unknown name, so a typo can never ship as a
 * silently missing icon.
 */
export function iconMarkup(name: string, className = ''): string {
  const source = byName.get(name);
  if (source === undefined) {
    throw new Error(`unknown brand icon "${name}"; available: ${ICON_NAMES.join(', ')}`);
  }
  return source.replace('<svg', `<svg class="${className}" aria-hidden="true" focusable="false"`);
}
