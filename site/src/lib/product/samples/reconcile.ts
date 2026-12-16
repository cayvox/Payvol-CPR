/* eslint-disable @typescript-eslint/no-unused-expressions */
/*
 * The Reconcile sample. Everything above the marker is what the reader already
 * has and is not rendered; everything below it is the sample, typechecked
 * against the package by `astro check` like any other source file.
 *
 * It replaced a sample that read `record.amount` and `'requiresReview'`. The
 * record has neither: the amount verdict is `record.status.amount`, and the
 * readiness value is `'requires-review'`.
 */
import type {
  PayvolPayload,
  ReconciliationPolicy,
  SettlementObservation,
} from '@payvol/core/draft02';
declare const payload: PayvolPayload;
declare const requestDigest: string;
declare const observations: SettlementObservation[];
declare const later: SettlementObservation;
declare const policy: ReconciliationPolicy;
// ---- sample ----
import { reconcile } from '@payvol/core/draft02';

const record = reconcile(payload, requestDigest, observations, policy);

record.status.amount; // 'exact' | 'partial' | 'overpaid' | 'unknown'
record.status.timing; // 'on-time' | 'late' | 'unknown'
record.flags; // for example 'duplicate-candidate' or 'missing-evidence'
record.closureReadiness; // 'eligible-for-closure' | 'requires-review' | 'not-satisfied'

// a later payment produces a new record that supersedes this one
const next = reconcile(payload, requestDigest, [...observations, later], policy, record);
next.supersedes; // record.recordId
