/* eslint-disable @typescript-eslint/no-unused-expressions */
/*
 * The Route sample. Everything above the marker is what the reader already has
 * and is not rendered; everything below it is the sample, typechecked against
 * the package by `astro check` like any other source file.
 */
declare const artifact: unknown;
// ---- sample ----
import { validateArtifact } from '@payvol/core/draft02';

const result = validateArtifact(artifact);

if (result.valid) {
  // the ways this request may be settled, and the conditions each one references
  const { options, requirementDefs } = result.artifact.payload;
  options;
  requirementDefs;
} else {
  // a route a payer could not evaluate is refused, for example
  // 'UNRESOLVED_REQUIREMENT_REF' or 'DUPLICATE_REQUIREMENT_ID'
  result.code;
}
