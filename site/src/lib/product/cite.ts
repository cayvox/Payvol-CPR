/**
 * Citations that name a value, not a file.
 *
 * A page that says "27 conformance vectors" is not claiming that a file called
 * validate.json exists. It is claiming that 27 is in it. So a citation is a
 * triple: the file, the path within it, and the value shown. `cite()` reads the
 * path and refuses to hand back a value that disagrees with the one the page
 * states.
 *
 * The old check asked only whether the named file existed, and two false
 * citations shipped past it: /products/verify cited a devnet capture for counts
 * that come from a vector file, and the landing showed 27 while citing a file
 * containing 12. Both were real files. Neither contained the number.
 *
 * A computed value cites every reading that fed it, so a cross-file derivation
 * stays exact: the 5.7 seconds on the landing reads `requestedAt` from the
 * reconciliation capture and `recordTime` from the execute capture, and the
 * function that subtracts them is part of the citation.
 *
 * WHY `import.meta.glob`. Resolved by the bundler against THIS source file, so
 * it cannot drift when Astro hoists a component into `dist/chunks/`. A relative
 * walk from `import.meta.url` did exactly that and climbed out of the
 * repository (DESIGN-CONTRACT rule 9.5).
 */
const FIXTURES = import.meta.glob('../../../../packages/payvol-conformance/fixtures/*.json', {
  eager: true,
  import: 'default',
});
const VECTORS = import.meta.glob('../../../../packages/payvol-conformance/vectors/*.json', {
  eager: true,
  import: 'default',
});

interface Committed {
  /** Repository-relative path, for display. */
  resolved: string;
  /** The parsed contents. */
  data: unknown;
}

const COMMITTED = new Map<string, Committed>();
for (const [dir, group] of [
  ['fixtures', FIXTURES],
  ['vectors', VECTORS],
] as const) {
  for (const [path, data] of Object.entries(group)) {
    const file = path.split('/').pop() as string;
    COMMITTED.set(file, { resolved: `packages/payvol-conformance/${dir}/${file}`, data });
  }
}

// A verification that cannot fail is worse than none (DESIGN-CONTRACT rule 7.6).
// An empty glob would make every citation below resolve to nothing and pass.
if (COMMITTED.size === 0) {
  throw new Error(
    'cite: no committed evidence resolved, so every citation would pass unchecked. ' +
      'Check the glob paths in src/lib/product/cite.ts.',
  );
}

/** Every file a page may cite, sorted. */
export const EVIDENCE_FILES: readonly string[] = [...COMMITTED.keys()].sort();

/** Repository-relative path of a committed file, for the footer. */
export function resolvedPath(from: string): string {
  const found = COMMITTED.get(from);
  if (!found) {
    throw new Error(
      `cite: no such committed file "${from}".\n  available: ${EVIDENCE_FILES.join(', ')}`,
    );
  }
  return found.resolved;
}

/**
 * Read a value out of a committed file by dotted path.
 *
 * Array indices are plain segments (`matches.0.createArgument`), and `length`
 * works on an array, which is how a vector file's case count is cited. The
 * single path `$` is the whole document, for a value computed over a file.
 *
 * @throws if the file is not committed evidence, or the path does not resolve.
 * A path that runs off the end of the data is a broken citation, not an
 * absent value, so it throws rather than returning undefined.
 */
export function readAt(from: string, path: string): unknown {
  const found = COMMITTED.get(from);
  if (!found) {
    throw new Error(
      `cite: no such committed file "${from}".\n  available: ${EVIDENCE_FILES.join(', ')}`,
    );
  }

  /*
   * `$` is the whole document, for a value computed OVER a file rather than
   * read out of one place in it: "how many of these vectors expect a reason
   * code" is a real, checkable claim about validate.json, and there is no
   * single path that holds it. The `show` function that does the counting is
   * visible in the page source and is re-run against the committed file on
   * every build, so the number still cannot drift from the evidence.
   */
  if (path === '$') return found.data;

  let cursor: unknown = found.data;
  const segments = path.split('.');
  for (let i = 0; i < segments.length; i += 1) {
    const key = segments[i] as string;
    if (cursor === null || cursor === undefined) {
      throw new Error(
        `cite: path "${path}" does not resolve in ${found.resolved}; ` +
          `"${segments.slice(0, i).join('.')}" is ${cursor === null ? 'null' : 'undefined'}`,
      );
    }
    if (Array.isArray(cursor) && key === 'length') {
      cursor = cursor.length;
      continue;
    }
    if (typeof cursor !== 'object') {
      throw new Error(
        `cite: path "${path}" does not resolve in ${found.resolved}; ` +
          `"${segments.slice(0, i).join('.')}" is a ${typeof cursor}, not an object`,
      );
    }
    const record = cursor as Record<string, unknown>;
    if (!(key in record)) {
      throw new Error(
        `cite: path "${path}" does not resolve in ${found.resolved}; ` +
          `no key "${key}" at "${segments.slice(0, i).join('.') || '(root)'}"`,
      );
    }
    cursor = record[key];
  }

  if (cursor === undefined) {
    throw new Error(`cite: path "${path}" resolves to undefined in ${found.resolved}`);
  }
  return cursor;
}

/** One reading: a committed file and a path within it. */
export interface Source {
  from: string;
  path: string;
}

/** A source after resolution, carrying the repository path for display. */
export interface ResolvedSource extends Source {
  resolved: string;
}

/** A citation: what is shown, and every reading that produced it. */
export interface Citation {
  label: string;
  value: string;
  sources: ResolvedSource[];
  note?: string;
}

export interface CiteInput {
  label: string;
  /** What the page shows. Checked against what the sources actually read. */
  value: string;
  /** One reading, or several when the value is computed from more than one. */
  sources: readonly Source[];
  /**
   * Turn the raw reading(s) into the shown form, in source order.
   *
   * Without it the value must equal `String(raw)` exactly. With it, the check
   * runs against the formatted result, so a page can trim trailing zeros or
   * subtract two timestamps and still be checked rather than trusted.
   */
  show?: (...raw: unknown[]) => string;
  note?: string;
}

/**
 * Check a citation and return it.
 *
 * @throws if a file is unknown, a path does not resolve, or the value the page
 * shows is not the value the sources produce.
 */
export function cite(input: CiteInput): Citation {
  if (input.sources.length === 0) {
    throw new Error(`cite: "${input.label}" has no sources, so it cites nothing`);
  }

  const raws = input.sources.map((s) => readAt(s.from, s.path));
  const shown = input.show ? input.show(...raws) : String(raws[0]);

  if (shown !== input.value) {
    const where = input.sources
      .map((s, i) => `    ${s.from} at "${s.path}" -> ${JSON.stringify(raws[i])}`)
      .join('\n');
    throw new Error(
      `cite: "${input.label}" shows "${input.value}" but its sources read "${shown}".\n` +
        `${where}\n` +
        `  Either the page is wrong, or the citation points at the wrong value.`,
    );
  }

  return {
    label: input.label,
    value: input.value,
    sources: input.sources.map((s) => ({ ...s, resolved: resolvedPath(s.from) })),
    ...(input.note === undefined ? {} : { note: input.note }),
  };
}
