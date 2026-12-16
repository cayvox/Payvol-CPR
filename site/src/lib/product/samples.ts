/**
 * The code samples on module pages, read from source files the typecheck runs.
 *
 * WHY FILES AND NOT STRINGS. The samples were template strings inside the
 * pages. `code-samples.test.ts` checks that every function a sample calls is
 * exported, and that is all a string can be checked for: the Reconcile sample
 * called the real `reconcile()` and then read `record.amount` and compared the
 * readiness to `'requiresReview'`. Neither exists. A reader copying it would
 * have got `undefined` and a comparison that is never true.
 *
 * So each sample is a `.ts` file in `samples/`, typechecked by `astro check`
 * against the packages' own types. What the reader already holds (a scanned
 * URI, an update from their participant) is declared above a marker line and is
 * not rendered; the page shows what follows the marker.
 */
const RAW = import.meta.glob<string>('./samples/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const SAMPLE_MARKER = '// ---- sample ----';

/** The rendered part of a sample file: everything after the marker. */
export function renderedSample(source: string): string {
  const at = source.indexOf(SAMPLE_MARKER);
  if (at === -1) throw new Error('samples: a sample file has no marker line.');
  return source.slice(at + SAMPLE_MARKER.length).trim();
}

/** The sample for a module, or fail the build naming it. */
export function sampleFor(id: string): string {
  const source = RAW[`./samples/${id}.ts`];
  if (source === undefined) {
    throw new Error(`samples: no sample for "${id}". Known: ${Object.keys(RAW).join(', ')}.`);
  }
  return renderedSample(source);
}

/** The package specifiers a sample imports from, in the order it imports them. */
export function importsOf(sample: string): string[] {
  return [...sample.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]!);
}
