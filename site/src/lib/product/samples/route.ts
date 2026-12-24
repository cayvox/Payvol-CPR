/*
 * The Route sample. It is rendered from the marker down, typechecked against
 * the package by `astro check` like any other source file, and RUN: the page
 * prints `returned`, so what stands beside the code is what the code gave.
 */
import { terms } from '../route-request';
const request = { payload: terms };
// ---- sample ----
import { validateArtifact } from '@payvol/core/draft02';

export function readTerms(artifact: unknown, now = new Date()) {
  const result = validateArtifact(artifact, { now });
  // for example 'EXPIRED', once the request's last day has passed
  if (!result.valid) return result.code;

  // the ways to pay, and the conditions they name
  const { options, requirementDefs } = result.artifact.payload;
  return { options, requirementDefs };
}

// request: INV-0045 as JSON, read as of 22 Aug 2026
export const returned = readTerms(request, new Date('2026-08-22'));
