/**
 * `@payvol/core`: the pure, side-effect-free core of the Payvol reference
 * implementation for Canton payment requests.
 *
 * It carries no network or Canton/Ledger-API dependencies (ARCHITECTURE.md §2),
 * so it runs in a browser, in Node and in a worker without touching a network.
 *
 * See `SPEC.md`, shipped in this package, for normative behaviour.
 *
 * @packageDocumentation
 */

export {
  SPEC_VERSION,
  SUPPORTED_VERSIONS,
  MAX_ARTIFACT_LENGTH,
  PayvolReasonCode,
  PayvolError,
  type Payvol,
  type PayvolType,
  type TransferPayvol,
  type TransactionPayvol,
} from './types';

export { encode, decode, percentEncode, percentDecode } from './uri';

export { toCanonical, sha256 } from './canonical';

export { splitInstrument, type InstrumentParts } from './instrument';

export {
  validate,
  type ValidationResult,
  type ValidateOptions,
  type SignatureStatus,
  type PayvolWarning,
  type PayvolWarningCode,
} from './validate';
