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
record.flags; // for example 'duplicate-candidate'

// 'eligible-for-closure' | 'requires-review' | 'not-satisfied'
record.closureReadiness;

// a later payment: a new record, which names this one
const all = [...observations, later];
const next = reconcile(payload, requestDigest, all, policy, record);
next.supersedes; // record.recordId
