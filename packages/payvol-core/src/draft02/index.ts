/**
 * **DRAFT** profile `0.2-draft` (ADR-0037…ADR-0046).
 *
 * Exported from a subpath, not merged into the v0.1 surface: both profiles exist
 * at once, and v0.1 is unchanged. Nothing here is canonical, final, stable, or
 * 1.0, and the bytes may move until the profile is frozen.
 *
 * @packageDocumentation
 */

export {
  DRAFT_VERSION,
  Draft02ReasonCode,
  type Account,
  type CommercialAmount,
  type EnvelopeContext,
  type ExecutionScope,
  type InstrumentId,
  type PayeeRef,
  type PaymentOption,
  type PayvolArtifact,
  type PayvolPayload,
  type RequestedReceive,
  type RequirementDef,
  type SecurityEnvelope,
  type SecurityRequirement,
} from './types';

export {
  DIGEST_DOMAIN,
  SIGNATURE_DOMAIN,
  payloadDigest,
  signatureInput,
  signatureInputHex,
  toCanonicalPayload,
} from './canonical';

export {
  OBSERVATION_SOURCES,
  REQUIRED_OBSERVATION_FIELDS,
  hashSource,
  migrateLegacyRecord,
  recordFromUpdate,
  resolveOffer,
  toSettlementObservation,
  windowCovers,
  type CreditedHolding,
  type ObservationLifecycle,
  type ObservationRecord,
  type ObservationResult,
  type ObservationSource,
  type ObservationWindow,
  type RecordFromUpdateInput,
  type ResolutionProof,
  type SettlementProof,
  type TemplateId,
  type TransferTrustPolicy,
} from './observe';

export {
  reconcile,
  type AcceptedConversion,
  type AmountStatus,
  type ClosureReadiness,
  type InstrumentStatus,
  type PolicyStatus,
  type ReceiverStatus,
  type ReconciliationFlag,
  type ReconciliationPolicy,
  type ReconciliationRecord,
  type ReconciliationStatus,
  type SettlementObservation,
  type TimingStatus,
} from './reconcile';

export {
  draftPosting,
  writePostings,
  type PostingColumn,
  type PostingDraft,
  type PostingField,
  type PostingFormat,
  type PostingInput,
} from './connect';

export {
  validateArtifact,
  type Draft02Code,
  type Draft02Options,
  type Draft02Result,
} from './validate';
