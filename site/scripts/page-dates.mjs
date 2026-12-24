/**
 * The day each page last changed, from the history of the files only it uses.
 *
 * A page file here is often a few lines that put sections together, and the text
 * is in the sections. So the page's own imports are followed. What many pages
 * share, such as the header, an icon or the list of modules, is left out: a change
 * there is not news about any one of them.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(SITE, '..');
const PAGES = join(SITE, 'src', 'pages');

/** Used by more pages than this, a file belongs to the site and not to a page. */
const SHARED = 3;

const isFile = (path) => existsSync(path) && statSync(path).isFile();

/** The file a route is built from. */
export function pageFile(route) {
  const base = join(PAGES, route);
  const found = [`${base}.astro`, join(base, 'index.astro')].find(isFile);
  if (!found) throw new Error(`page-dates: no page file for ${route}`);
  return found;
}

/** Everything a page file reaches by relative import, itself included. Styles are not content. */
export function reach(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  if (!/\.(astro|tsx?|mjs)$/.test(file)) return seen;
  for (const [, from] of readFileSync(file, 'utf8').matchAll(
    /\b(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"?]+)/g,
  )) {
    const target = join(dirname(file), from);
    const found = [target, `${target}.ts`, `${target}.tsx`, join(target, 'index.ts')].find(isFile);
    if (found && !found.endsWith('.css') && found.startsWith(ROOT)) reach(found, seen);
  }
  return seen;
}

/** Route to the files that are its own. */
export function ownFiles(routes) {
  const reached = new Map(routes.map((route) => [route, reach(pageFile(route))]));
  const users = new Map();
  for (const files of reached.values())
    for (const file of files) users.set(file, (users.get(file) ?? 0) + 1);
  return new Map(
    [...reached].map(([route, files]) => [
      route,
      [...files]
        .filter((file) => file === pageFile(route) || users.get(file) <= SHARED)
        .map((file) => relative(ROOT, file).replaceAll('\\', '/')),
    ]),
  );
}

/** Route to `YYYY-MM-DD`; a route whose own files have no commit is missing. */
export function pageDates(routes) {
  const own = ownFiles(routes);
  const newest = new Map();
  let log = '';
  try {
    log = execFileSync(
      'git',
      ['log', '--format=%x00%cs', '--name-only', '--', 'site', 'packages'],
      {
        cwd: ROOT,
        encoding: 'utf8',
        maxBuffer: 1 << 28,
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );
  } catch {
    /* not a git checkout */
  }
  for (const commit of log.split('\0').slice(1)) {
    const [day, ...files] = commit.split('\n').filter(Boolean);
    for (const file of files) if (!(newest.get(file) >= day)) newest.set(file, day);
  }
  const out = new Map();
  for (const [route, files] of own) {
    const days = files
      .map((file) => newest.get(file))
      .filter(Boolean)
      .sort();
    if (days.length) out.set(route, days.at(-1));
  }
  return out;
}
