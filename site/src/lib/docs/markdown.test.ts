/**
 * Every documentation URL also serves its source, and the two cannot drift.
 *
 * THE MECHANISM SHIPPED IN PASS 8B; this is the gate that was missing. A
 * post-build script converts what actually rendered, which is the only version
 * that cannot go stale against the page, but nothing asserted that it ran, that
 * it covered every route, or that what it produced still says the same things.
 *
 * HEADINGS ARE THE THING COMPARED, not the whole text. Prose differs
 * legitimately: a link becomes `[text](url)`, a callout becomes a blockquote. If
 * the HEADINGS drift, the two documents have stopped being the same document,
 * and that is the failure worth catching.
 *
 * Reads `site/dist`, and skips itself with a reason when there is no build,
 * because a test that silently passes on a missing build is worse than one that
 * says why it could not run.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'dist');
const built = existsSync(DIST);

/** Every built documentation route. */
function docRoutes(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry === 'index.html') {
        const rel = relative(DIST, dirname(full)).replaceAll('\\', '/');
        if (rel === 'docs' || rel.startsWith('docs/')) out.push(`/${rel}`);
      }
    }
  };
  walk(DIST);
  return out.sort();
}

const ROUTES = built ? docRoutes() : [];

const htmlOf = (route: string) => readFileSync(join(DIST, route.slice(1), 'index.html'), 'utf8');
const mdPathOf = (route: string) => `${join(DIST, route.slice(1))}.md`;

const strip = (s: string) =>
  s
    .replace(/<[^>]*>/g, '')
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replace(/\s+/g, ' ')
    .trim();

/** Headings inside `<main>`, which is the page's own content. */
function renderedHeadings(route: string): string[] {
  const html = htmlOf(route);
  const main = /<main[^>]*>([\s\S]*?)<\/main>/.exec(html);
  const region = main ? main[1] : html;
  return [...(region as string).matchAll(/<h([123])\b[^>]*>([\s\S]*?)<\/h\1>/g)]
    .map((m) => strip(m[2] as string))
    .filter((t) => t.length > 0);
}

/**
 * Headings, ignoring fenced code blocks.
 *
 * A NAIVE SCAN COUNTS SHELL COMMENTS AS HEADINGS, and this one did: the evidence
 * page's command block opens with `# the same commands we run`, which matched and
 * made the markdown look like it had one heading more than the page. The
 * converter was fine; the test was wrong, which is worth a line because a test
 * that miscounts is a test that will be "fixed" by changing the code.
 */
function markdownHeadings(route: string): string[] {
  const md = readFileSync(mdPathOf(route), 'utf8');
  const out: string[] = [];
  let fenced = false;
  for (const line of md.split('\n')) {
    if (line.startsWith('```')) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const m = /^#{1,3} (.+)$/.exec(line);
    if (m) out.push((m[1] as string).trim());
  }
  return out;
}

describe.skipIf(!built)('the markdown affordance', () => {
  it('found documentation routes, so these assertions are not vacuous', () => {
    expect(ROUTES.length).toBeGreaterThan(0);
    expect(ROUTES).toContain('/docs');
  });

  it('serves a .md source for every documentation route', () => {
    const missing = ROUTES.filter((r) => !existsSync(mdPathOf(r)));
    expect(
      missing,
      `these documentation routes serve no .md source:\n  ${missing.join('\n  ')}`,
    ).toEqual([]);
  });

  it('serves markdown without navigation or styling', () => {
    for (const route of ROUTES) {
      const md = readFileSync(mdPathOf(route), 'utf8');
      expect(md, `${route}.md carries HTML`).not.toMatch(/<(nav|header|footer|div|span)\b/);
      expect(md, `${route}.md carries a stylesheet`).not.toContain('<style');
      expect(md.length, `${route}.md is empty`).toBeGreaterThan(80);
    }
  });

  it('carries one llms.txt covering every route', () => {
    const file = join(DIST, 'llms.txt');
    expect(existsSync(file), 'no llms.txt was produced').toBe(true);
    const txt = readFileSync(file, 'utf8');
    for (const route of ROUTES) {
      expect(txt, `llms.txt does not list ${route}`).toContain(route);
    }
    expect(txt).toContain('.md');
  });

  /*
   * THE ONE THAT MATTERS. Same headings, in the same order. Prose differs
   * legitimately between the two forms; headings drifting means they have stopped
   * being the same document.
   */
  it.each(ROUTES.map((r) => [r]))('%s says the same things in both forms', (route) => {
    const rendered = renderedHeadings(route);
    const markdown = markdownHeadings(route);
    expect(rendered.length, `${route} renders no headings`).toBeGreaterThan(0);
    expect(markdown, `${route} and ${route}.md have drifted`).toEqual(rendered);
  });
});
