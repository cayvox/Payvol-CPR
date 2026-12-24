/* eslint-disable @typescript-eslint/no-unused-expressions */
/*
 * The Observe sample. Everything above the marker is what the reader already
 * has and is not rendered; everything below it is the sample, typechecked
 * against the package by `astro check` like any other source file. No line of it
 * passes 60 characters, which is what its box shows at 1024 without scrolling.
 */
import type { ObservationWindow, RecordFromUpdateInput } from '@payvol/core/draft02';
declare const update: unknown;
declare const later: unknown;
declare const input: RecordFromUpdateInput;
declare const coverage: ObservationWindow;
declare const deadline: string;
// prettier-ignore
// ---- sample ----
import {
  recordFromUpdate,
  resolveOffer,
  windowCovers,
} from '@payvol/core/draft02';

// an update your participant returned;
// `input.trust` is your configuration
const offer = recordFromUpdate(update, input);

if (!offer.ok) {
  // the fields it could not read
  offer.missing;
} else {
  // 'offered': an offer is not a payment
  offer.record.lifecycle;

  // the update that ended it
  const ended = resolveOffer(offer.record, later, input);

  // 'settled', 'rejected' or 'withdrawn'
  if (ended.ok) ended.record.lifecycle;
}

// false when your history no longer
// reaches back to the deadline
windowCovers(coverage, deadline);
