/**
 * A citation into a repository this one does not control names a SYMBOL, not a line.
 *
 * THE MAINTAINER'S RULE, 2026-09-01, and the reasoning is the same one `site/README` records
 * for design sources: a line number in a repository that moves on its own schedule
 * is a citation that rots without anyone noticing. It was not hypothetical. The M0
 * gate cited six positions in PartyLayer, verified at `bdb49ea`, and that repository
 * had already moved to a different branch and head before the entry was finished.
 *
 * A symbol is the better citation on both counts: it survives a refactor that moves
 * code, and when it stops existing it fails loudly rather than quietly pointing at
 * whatever now occupies that line.
 *
 * HOW "FOREIGN" IS DECIDED, and it is decided rather than listed: a `path:line`
 * citation is foreign when the path does not exist in THIS repository. Our own line
 * citations are fine, because our lines move with our own commits and a reader has
 * the file in front of them. `packages/core/src/adapters.ts` is PartyLayer's;
 * `packages/payvol-core/src/types.ts` is ours. The filesystem tells them apart, so
 * no list has to be maintained.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

/**
 * No document is exempt.
 *
 * The list is asserted to be exactly this, so an exemption is a decision somebody
 * has to make rather than a line somebody adds.
 */
const EXEMPT: string[] = [];

/** Markdown we govern: the spec, the README and the top-level docs. */
function governed(): string[] {
  const out = [join(REPO, 'SPEC.md'), join(REPO, 'README.md')];
  const docs = join(REPO, 'docs');
  if (existsSync(docs)) {
    for (const entry of readdirSync(docs)) {
      if (entry.endsWith('.md')) out.push(join(docs, entry));
    }
  }
  return out.filter((f) => existsSync(f)).filter((f) => !EXEMPT.some((e) => f.endsWith(e)));
}

/**
 * Is this path one of ours?
 *
 * A full path is resolved against the repository root. **A bare filename is
 * resolved by basename**, because this repository cites its own files that way
 * constantly and legitimately: `canonical.ts:81` means
 * `packages/payvol-core/src/canonical.ts` and a reader knows it. Treating the
 * shorthand as foreign would have reported nine of our own citations and taught
 * whoever hit it that the check cries wolf.
 *
 * The index is built once, over source and documentation, skipping the
 * directories a citation never points into.
 */
const SKIP = new Set(['node_modules', '.git', 'dist', 'coverage', '.astro', 'review']);
const basenames = new Set<string>();
const paths = new Set<string>();
(function index(dir: string, rel = ''): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name) || entry.name.startsWith('.')) continue;
    const next = join(dir, entry.name);
    const nextRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
    if (entry.isDirectory()) index(next, nextRel);
    else {
      basenames.add(entry.name);
      paths.add(nextRel);
    }
  }
})(REPO);

function ours(path: string): boolean {
  if (path.includes('/')) return paths.has(path) || existsSync(join(REPO, path));
  return basenames.has(path);
}

/** Every `some/path.ext:123` citation in a document. */
function citations(text: string): string[] {
  return [...text.matchAll(/(?:^|[\s`([])([a-zA-Z0-9][a-zA-Z0-9/_.-]*\.[a-z]{2,4}):(\d+)/g)].map(
    (m) => `${m[1]}:${m[2]}`,
  );
}

const FILES = governed();

describe('a citation into another repository names a symbol, not a line', () => {
  it('found documents to check', () => {
    expect(FILES.length).toBeGreaterThan(3);
  });

  it('no document is exempt', () => {
    expect(EXEMPT).toEqual([]);
  });

  it('the matcher can actually fail', () => {
    expect(citations('see `packages/core/src/adapters.ts:432` for it')).toEqual([
      'packages/core/src/adapters.ts:432',
    ]);
    // and it does not fire on a bare path, which is the form the rule asks for
    expect(citations('see `packages/core/src/adapters.ts` for it')).toEqual([]);
  });

  it('every path:line citation names a file that exists here', () => {
    const foreign: string[] = [];
    for (const file of FILES) {
      for (const cite of citations(readFileSync(file, 'utf8'))) {
        const path = cite.slice(0, cite.lastIndexOf(':'));
        if (!ours(path)) {
          foreign.push(`${file.replace(`${REPO}/`, '')} cites ${cite}, which is not a file here`);
        }
      }
    }
    expect(
      [...new Set(foreign)],
      'A line number in a repository this one does not control rots without anyone ' +
        'noticing. Name the symbol and the revision instead.\n  ' +
        [...new Set(foreign)].join('\n  '),
    ).toEqual([]);
  });
});
