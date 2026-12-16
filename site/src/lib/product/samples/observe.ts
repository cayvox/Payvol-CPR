/* eslint-disable @typescript-eslint/no-unused-expressions */
/*
 * The Observe sample. Everything above the marker is what the reader already
 * has and is not rendered; everything below it is the sample, typechecked
 * against the package by `astro check` like any other source file.
 */
import type { ObservationWindow, RecordFromUpdateInput } from '@payvol/core/draft02';
declare const offerUpdate: unknown;
declare const acceptUpdate: unknown;
declare const input: RecordFromUpdateInput;
declare const coverage: ObservationWindow;
declare const deadline: string;
// ---- sample ----
import { recordFromUpdate, resolveOffer, windowCovers } from '@payvol/core/draft02';

// an update your participant returned; `input.trust` is your configuration
const offer = recordFromUpdate(offerUpdate, input);

if (!offer.ok) {
  offer.missing; // the fields it could not read, rather than a dropped sighting
} else {
  offer.record.lifecycle; // 'offered': creating a transfer offer is not a payment

  const outcome = resolveOffer(offer.record, acceptUpdate, input);
  if (outcome.ok) outcome.record.lifecycle; // 'settled', 'rejected' or 'withdrawn'
}

// false when your history no longer reaches back to the deadline
windowCovers(coverage, deadline);
