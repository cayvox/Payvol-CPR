/**
 * The docs' search: which pages and headings answer a few words. The index is
 * written after the build from the pages themselves
 * (`scripts/markdown-affordance.mjs`) and read once the search is opened, so
 * nothing anybody types leaves the page.
 */
export interface Part {
  /** The heading's id, or nothing for what stands before the first one. */
  id: string;
  heading: string;
  text: string;
  code: string;
}
export interface Entry {
  href: string;
  title: string;
  section: string;
  parts: Part[];
}
export interface Hit {
  href: string;
  /** Where on the page: its section, or the heading. */
  where: string;
  line: string;
}
export interface Group {
  title: string;
  hits: Hit[];
}

export const words = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * Where a word is asked for: at the start of a word, so "cent" does not find
 * "decentralized". `loose` takes it anywhere, for the middle of a function's name.
 */
export function placeOf(text: string, word: string, loose = false, from = 0): number {
  const low = text.toLowerCase();
  for (let i = low.indexOf(word, from); i >= 0; i = low.indexOf(word, i + 1))
    if (loose || i === 0 || !/[\p{L}\p{N}]/u.test(low[i - 1]!)) return i;
  return -1;
}

/** How often a word stands in a text. */
function timesOf(text: string, word: string, loose: boolean): number {
  let times = 0;
  for (let i = placeOf(text, word, loose); i >= 0; i = placeOf(text, word, loose, i + 1))
    times += 1;
  return times;
}

const has = (text: string, asked: readonly string[], loose: boolean): boolean =>
  asked.every((w) => placeOf(text, w, loose) >= 0);

/** The text around the first word that was asked for, cut between words. */
export function around(text: string, asked: readonly string[], loose = false, width = 96): string {
  const places = asked.map((w) => placeOf(text, w, loose)).filter((i) => i >= 0);
  const at = places.length > 0 ? Math.min(...places) : 0;
  const near = text.lastIndexOf(' ', Math.max(0, at - 28));
  const from = at > 28 ? near + 1 : 0;
  let to = Math.min(text.length, from + width);
  if (to < text.length) to = Math.max(text.lastIndexOf(' ', to), at + 1);
  return `${from > 0 ? '…' : ''}${text.slice(from, to).replace(/^[\s.…]+/, '')}${to < text.length ? '…' : ''}`;
}

/** Whole beginnings of words first, and anywhere in a word when there are none. */
export function find(index: readonly Entry[], query: string): Group[] {
  const exact = search(index, query, false);
  return exact.length > 0 ? exact : search(index, query, true);
}

/** At most `pages` pages, the ones named after the words first, three places on each. */
function search(index: readonly Entry[], query: string, loose: boolean, pages = 8): Group[] {
  const asked = words(query);
  if (asked.length === 0) return [];
  return index
    .map((entry) => {
      const hits: Hit[] = [];
      let score = 0;
      if (has(entry.title, asked, loose)) {
        score += entry.title.toLowerCase().startsWith(asked[0]!) ? 200 : 120;
        hits.push({ href: entry.href, where: entry.section, line: entry.title });
      }
      const headed = entry.parts.filter((p) => p.heading && has(p.heading, asked, loose));
      const said = entry.parts.filter((p) => !headed.includes(p) && has(p.text, asked, loose));
      const typed = entry.parts.filter(
        (p) => !headed.includes(p) && !said.includes(p) && has(p.code, asked, loose),
      );
      score += headed.length * 40 + said.length * 4;
      // A name in the code counts as often as it is written there.
      for (const p of typed) score += Math.min(4, timesOf(p.code, asked[0]!, loose));
      const to = (p: Part): string => (p.id ? `${entry.href}#${p.id}` : entry.href);
      for (const p of headed) hits.push({ href: to(p), where: entry.title, line: p.heading });
      for (const p of said)
        hits.push({
          href: to(p),
          where: p.heading || entry.title,
          line: around(p.text, asked, loose),
        });
      for (const p of typed)
        hits.push({
          href: to(p),
          where: p.heading || entry.title,
          line: around(p.code, asked, loose),
        });
      return { title: entry.title, score, hits: hits.slice(0, 3) };
    })
    .filter((g) => g.hits.length > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, pages)
    .map(({ title, hits }) => ({ title, hits }));
}

/** A line cut where the words are, so they can be marked without writing HTML. */
export function marked(line: string, asked: readonly string[]): { text: string; on: boolean }[] {
  const loose = !asked.some((w) => placeOf(line, w) >= 0);
  const out: { text: string; on: boolean }[] = [];
  let at = 0;
  while (at < line.length) {
    let next = -1;
    let size = 0;
    for (const w of asked) {
      const i = placeOf(line, w, loose, at);
      if (i >= 0 && (next < 0 || i < next || (i === next && w.length > size))) {
        next = i;
        size = w.length;
      }
    }
    if (next < 0) break;
    if (next > at) out.push({ text: line.slice(at, next), on: false });
    out.push({ text: line.slice(next, next + size), on: true });
    at = next + size;
  }
  if (at < line.length) out.push({ text: line.slice(at), on: false });
  return out;
}
