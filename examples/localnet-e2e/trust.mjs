/**
 * What THIS LocalNet has deployed, and what each of its choices proves.
 *
 * `@payvol/core` ships no trust policy and no package ids (ADR-0113). Which
 * packages a network runs is an external fact that differs between networks and
 * that core cannot discover, so it lives here, in the integration layer, beside
 * the network it describes.
 *
 * Every value below was READ FROM A REAL UPDATE, not written from documentation:
 *
 * | value | read from |
 * |---|---|
 * | offer template package | `CreatedEvent.templateId` of update `1220b8af…` |
 * | interface | `ExercisedEvent.interfaceId` of update `12206ec4…` |
 * | `TransferInstruction_Accept` | `ExercisedEvent.choice` of update `12206ec4…` |
 * | `TransferInstruction_Reject` | `ExercisedEvent.choice` of update `122017b9…` |
 * | `TransferInstruction_Withdraw` | `ExercisedEvent.choice` of update `12207fb4…` |
 * | `TransferInstructionResult_Completed` | `exerciseResult.output.tag` of `12206ec4…` |
 *
 * Those updates are checked in under `tools/audit-2026-09-c/artifacts/`, from
 * the September 12 review's run on Canton/Splice 0.6.11.
 *
 * `withdraw` was EMPTY until 2026-09-12: no withdraw update had been captured on
 * any network we had run, so there was no measured choice name and a name
 * nobody has seen is not a fact (CONTRIBUTING.md, "Zero assumptions"). `negative-paths.mjs` then
 * withdrew a real offer and READ the name out of the resulting update
 * (`12207fb4…`), which is where the entry below comes from. A withdrawal under
 * a policy that does not name the choice still reads `lifecycle: 'unknown'`,
 * which cannot close anything — the safe reading of a name we do not know.
 */
export const LOCALNET_TRUST = {
  offerTemplates: [
    {
      packageId: '73e9ffdb6b0bc19a5f67372b118103926da11547ab9109eccae47e4e4cc35d6f',
      module: 'Splice.AmuletTransferInstruction',
      entity: 'AmuletTransferInstruction',
    },
  ],
  offerInterfaces: [
    {
      packageId: '55ba4deb0ad4662c4168b39859738a0e91388d252286480c7331b3f71a517281',
      module: 'Splice.Api.Token.TransferInstructionV1',
      entity: 'TransferInstruction',
    },
  ],
  choices: {
    accept: ['TransferInstruction_Accept'],
    reject: ['TransferInstruction_Reject'],
    withdraw: ['TransferInstruction_Withdraw'],
  },
  /*
   * The token standard's Holding interface, as THIS ledger reports it.
   *
   * `718a0f77…` was read out of a real `CreatedEvent.interfaceViews` entry, not
   * from a library constant: the wallet SDK's own constant for the same
   * interface is `b4189e44…`, a different package id, which is exactly why a
   * constant is not evidence. The view it carries is where a credited holding's
   * owner, instrument and amount come from — the standard's own shape, not one
   * registry's private `createArgument`.
   */
  holdingInterfaces: [
    {
      packageId: '718a0f77e505a8de22f188bd4c87fe74101274e9d4cb1bfac7d09aec7158d35b',
      module: 'Splice.Api.Token.HoldingV1',
      entity: 'Holding',
    },
  ],
  completedResultTag: 'TransferInstructionResult_Completed',
};

/**
 * The interface filter that makes the ledger return that view.
 *
 * A `WildcardFilter` alone returns `interfaceViews: []`, which is how the first
 * capture came back and why the resolver could only check contract ids. The
 * filter wants a **package name** with a leading `#`, not a package id: with the
 * id the Ledger API answers `INVALID_FIELD … expected a package name`.
 */
export const HOLDING_INTERFACE_FILTER =
  '#splice-api-token-holding-v1:Splice.Api.Token.HoldingV1:Holding';

/**
 * A LocalNet started from a different Splice image deploys different package
 * ids, and this script will then refuse every update with `contractId (this
 * update consumes no trusted transfer contract …)`. That refusal is the policy
 * working. Read the ids out of `artifacts/localnet-transfer-update.json` and
 * add them here rather than loosening the check.
 */
export const PACKAGE_ID_MISMATCH_HINT =
  'No trusted transfer template matched. This LocalNet may run a different Splice ' +
  'image: read templateId out of artifacts/localnet-transfer-update.json and add ' +
  'its package id to examples/localnet-e2e/trust.mjs.';
