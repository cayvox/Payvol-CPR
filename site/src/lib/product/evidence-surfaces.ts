/**
 * What counts as evidence on a page, as a list rather than a special case.
 *
 * THE PROBLEM THIS SOLVES. The parity check asked "does this page render an
 * `EvidenceRow`", and reported `/products/verify` and `/app/verify` as available
 * modules showing no evidence. Both show seven verdicts computed over a captured
 * devnet payload, which is evidence by any reading. The mismatch was between a
 * COMPONENT NAME and a FACT, and the fact side is the one worth fixing.
 *
 * A LIST, NOT AN EXEMPTION. Adding "except these two pages" would have made the
 * check weaker every time a surface was added. A surface registers itself here
 * and emits `data-evidence="<id>"`, so the next one is a registration rather than
 * an exception.
 *
 * KEYED ON THE RENDERED MARKER, NOT THE COMPONENT NAME, and that matters:
 * `/app/verify` renders its seven verdicts inline rather than through a named
 * component, so a component-name registry would have exempted it by accident
 * while looking like it covered everything.
 *
 * WHAT MAKES SOMETHING AN EVIDENCE SURFACE. It shows a value the build DERIVED,
 * from a committed artifact or by running the packages. A schematic is not one: a
 * figure restates the prose beside it and computes nothing.
 */
export interface EvidenceSurface {
  /** The value of `data-evidence` the surface emits. */
  id: string;
  /** What a reader sees. */
  what: string;
  /** Why it counts, which is always "what it computes". */
  derivedFrom: string;
}

export const EVIDENCE_SURFACES: readonly EvidenceSurface[] = [
  {
    id: 'citation-row',
    what: 'A row of figures, each with the file and path it was read from.',
    derivedFrom: 'cite(), which refuses a value that disagrees with its source.',
  },
  /*
   * `verdict-panel` WAS HERE AND ITS SURFACE IS GONE (ADR-0102).
   *
   * The seven questions were the third column of Verify, then a full-width
   * section under it, and they were neither: Verify is a tool a reader uses on a
   * request they hold, and the seven are the profile it is checked against.
   * They are generated into `docs/WALLET-CONTRACT.md` now, digest cross-check and
   * all, exactly where ADR-0099 sent the reconciliation scenarios.
   *
   * The entry is deleted rather than repointed. This registry is a list of
   * surfaces THE APP renders; a row naming a document would make it a list of two
   * different things, and the parity check that reads it would start comparing
   * app routes against a markdown file.
   */
  {
    id: 'observed',
    what: "What actually arrived at the payee, and the matcher's verdict on the awkward cases.",
    derivedFrom:
      "recordFromUpdate() and reconcile() run over the committed devnet capture and the conformance cases, so the screen shows the engine's own verdicts rather than a description of them.",
  },
  {
    id: 'derived-artifact',
    what: 'A request with its URI, its canonical form and its identifier.',
    derivedFrom:
      'encode() and payloadDigest() run at build time, so the page cannot show an artifact the packages would reject.',
  },
];

/** Does this rendered HTML carry any evidence surface at all. */
export function evidenceSurfacesIn(html: string): string[] {
  return EVIDENCE_SURFACES.filter((s) => html.includes(`data-evidence="${s.id}"`)).map((s) => s.id);
}

/**
 * A marker that is not in the registry, including a VALUELESS one.
 *
 * `Developers.astro` carried `<div class="pv-glass" data-evidence>` with no
 * value, on a panel headed "Settlement evidence". `evidenceSurfacesIn` looks for
 * `data-evidence="<id>"`, so the registry could not see it and every parity
 * check passed over the largest evidence surface on `/products/request`. An
 * attribute with no value is falsy, which is the same trap that hid
 * `data-create-submit` in an earlier pass.
 *
 * So an unregistered marker is now its own finding: register it or remove it.
 */
export function unregisteredEvidenceMarkers(html: string): string[] {
  const ids = new Set(EVIDENCE_SURFACES.map((s) => s.id));
  const found = new Set<string>();
  for (const m of html.matchAll(/data-evidence(?:="([a-z-]*)")?/g)) {
    const id = m[1] ?? '';
    if (id === '' || !ids.has(id)) found.add(id === '' ? '(no value)' : id);
  }
  return [...found];
}

/* A verification that cannot fail is worse than none: an empty registry would
   make every "renders no evidence" assertion pass vacuously. */
if (EVIDENCE_SURFACES.length === 0) {
  throw new Error('evidence-surfaces: the registry is empty, so every parity check is vacuous.');
}

/**
 * WHICH ROUTES ARE ALLOWED TO CARRY ANY OF THIS.
 *
 * A visitor deciding whether to care does not want a claim ledger, a citation
 * row, a measurement scope line, or a chip saying how many calls something took.
 * Those belong to a reader who has already decided to evaluate, which is the
 * documentation and `/spec`. The app is neither: it is a tool, and a tool showing
 * what it computed is not a marketing claim, so it keeps every surface it has.
 */
export type RouteKind = 'marketing' | 'documentation' | 'app';

export function routeKind(route: string): RouteKind {
  if (route === '/docs' || route.startsWith('/docs/')) return 'documentation';
  if (route === '/app' || route.startsWith('/app/')) return 'app';
  return 'marketing';
}

/**
 * A DERIVED METRIC, BY SHAPE.
 *
 * This is the half that is easy to miss. Our rule has always been that a number
 * is derived, asserted or cited. If a page drops the citation row but keeps the
 * number, it has quietly moved to the fourth category, which is the one the
 * whole discipline exists to prevent. So the check looks for the NUMBERS too,
 * not only for the surfaces that used to carry them.
 *
 * Patterns rather than a list of strings, because the next number will be a new
 * sentence rather than one of these.
 */
export const METRIC_PATTERNS: readonly { pattern: RegExp; what: string }[] = [
  { pattern: /\b\d+\s+(?:conformance\s+)?vectors?\b/i, what: 'a conformance vector count' },
  { pattern: /\b\d+\s+calls?\b/i, what: 'a call count' },
  { pattern: /measured on\b/i, what: 'a measurement scope line' },
  { pattern: /no query store/i, what: 'a measurement scope' },
  { pattern: /\bdevnet,?\s+20\d\d-\d\d-\d\d/i, what: 'a dated measurement' },
  { pattern: /\brequest to record\b/i, what: 'a latency figure' },
];

/**
 * Rendered copy only: no stylesheet, no script, and no HTML comment.
 *
 * The comments matter. `Scenarios.astro` carries a source note reading "replaced
 * at runtime by the measured one", which is a sentence about the code and not a
 * claim to a reader, and it made this check report a page that was already
 * clean.
 */
export function renderedCopy(html: string): string {
  return (
    html
      .replace(/<style[\s\S]*?<\/style>/g, ' ')
      .replace(/<script[\s\S]*?<\/script>/g, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      /* Entities, because a scope containing an apostrophe ships as `payee&#39;s`
         and comparing it to the source string reported a page that renders its
         scope perfectly as a page that does not. */
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
  );
}

/** Every derived metric visible in this rendered HTML. */
export function metricsIn(html: string): string[] {
  const copy = renderedCopy(html);
  return METRIC_PATTERNS.filter((m) => m.pattern.test(copy)).map((m) => m.what);
}
