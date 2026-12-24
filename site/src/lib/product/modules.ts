/**
 * The six modules, and their status, in one place.
 *
 * WHY ONE PLACE. Status was previously a string typed into two page files: the
 * products index and the landing each carried their own `modules` array. Two
 * arrays is two chances to describe the same module differently, and the one
 * thing a reader most needs to trust on a product site is whether a thing
 * exists. So the status lives here, both pages read it, and each module page
 * reads its own.
 *
 * STATUS IS DATA, NOT AN ADJECTIVE. Three values, and the difference between
 * them is a fact the build can check, not how confident anyone feels:
 *
 *   available        the package is published and installable today
 *   in-development   the code exists in the repository and is reachable, but
 *                    is not published
 *   planned          the code does not exist
 *
 * `available` used to mean "the code exists, it ships, and there is evidence of
 * it having run", which let the site claim it while `@payvol/core` was `0.0.0`
 * and npm returned a 404. A visitor reads `available` as "I can use this
 * today", so the word now depends on a registry fact rather than on a judgement
 * about maturity. See `publication.ts`.
 *
 * WHAT `planned` FORBIDS. A planned module's page carries NO measurement: no
 * EvidenceRow, no count, no timing, no code sample of an API that does not
 * exist. `module-status.test.ts` asserts that, because "we have designed this
 * carefully" and "this runs" are the two claims a product site is most tempted
 * to blur, and a page can be completely confident about the first while saying
 * nothing about the second.
 */

import { shippedIn, type Carrier } from './release-record';

export type ModuleStatus = 'available' | 'in-development' | 'planned';

/** A module as written down, before publication is taken into account. */
interface DeclaredModule {
  /** Route segment and stable key. */
  id: string;
  name: string;
  href: string;
  /** A name from brand/icons. `Icon.astro` throws at build on an unknown one. */
  icon: string;
  /**
   * The status this module claims on its own merits. NOT what the site shows:
   * `available` is held back to `in-development` until `pkg` is published.
   */
  declaredStatus: ModuleStatus;
  /**
   * The npm package a visitor would install to use this module. `available`
   * means THIS is installable today, so the claim depends on its version.
   */
  pkg: string;
  /**
   * The entry point that carries this module's code and the exports it is made
   * of, or `null` when no code exists. Checked against the package at build
   * time by `release-record.ts`; whether it has SHIPPED is derived from there,
   * never written here.
   */
  carrier: Carrier | null;
  /** One line, for a card. What it is for, not how it works. */
  line: string;
  /** The sentence a reader could repeat to a colleague from memory. */
  sentence: string;
  /**
   * What this module DOES in the life of one payment, in two or three words.
   *
   * The six are one product, and the thing that makes them read as one is that
   * they are stages of a single payment rather than six things that happen to
   * share a logo. This is the word that says which stage.
   */
  moment: string;
}

/** A module as the site shows it: declared, then checked against publication. */
export interface PayvolModule extends DeclaredModule {
  /** What the site actually renders. Derived, never typed. */
  status: ModuleStatus;
}

const DECLARED: readonly DeclaredModule[] = [
  {
    id: 'request',
    name: 'Request',
    href: '/products/request',
    icon: 'request',
    declaredStatus: 'available',
    pkg: '@payvol/qr',
    carrier: { entry: '@payvol/qr', names: ['qrPayload', 'linkPayload', 'ndefUriRecord'] },
    line: 'Create a request once and share it as a QR, a link or a tap.',
    sentence: 'Ask once, and carry it anywhere.',
    moment: 'asks',
  },
  {
    id: 'verify',
    name: 'Verify',
    href: '/products/verify',
    icon: 'sign',
    pkg: '@payvol/core',
    /*
     * in-development -> available, 2026-08-27. The design package sets this,
     * and it is taken only because the repository's own definition is met, not
     * because a document said so. `available` means the code exists, it ships,
     * and there is evidence of it having run. Checking each clause:
     *
     *   exists     `validate()` in payvol-core and `validateArtifact()` in
     *              draft02, both exported from the package entry point.
     *   ships      NOT on a public registry: @payvol/core is version 0.0.0 and
     *              npm returns 404. It ships in exactly the sense Request
     *              already claimed when it was marked available before this
     *              change, which is that it is exported and usable. The two are
     *              the same package at the same maturity, so holding Verify
     *              below Request could not be justified either.
     *   has run    25 validate vectors and 28 draft02 vectors, 49 unit cases in
     *              validate.test.ts and 45 in draft02.test.ts, and the suite is
     *              runnable with `pnpm conformance`. It was also runnable in a
     *              browser until ADR-0097 deleted that route; the vectors did
     *              not change, only where they can be run.
     *
     * What `available` does NOT claim here, and the page says so: the signing
     * key verdict is permanently `not-checked`, because no key discovery
     * exists. Seven answers, and the one it cannot reach says so.
     */
    declaredStatus: 'available',
    carrier: { entry: '@payvol/core', names: ['decode', 'validate'] },
    line: 'Check a request rule by rule, and say which rule each verdict came from.',
    sentence: 'Say which rule you checked.',
    moment: 'checks',
  },
  {
    id: 'route',
    name: 'Route',
    href: '/products/route',
    icon: 'route',
    pkg: '@payvol/core',
    /*
     * planned -> in-development, 2026-08-27, on evidence rather than on the
     * design package's say-so. `planned` asserts "the design exists, the code
     * does not", and that had stopped being true: the 0.2 draft expresses a
     * route today.
     *
     * `PaymentOption` and `RequirementDef` are exported types, `options` and
     * `requirementDefs` are validated in draft02/validate.ts with closed key
     * sets, and a route that cannot be evaluated is REFUSED rather than
     * ignored: a duplicate option id fails DUPLICATE_REQUIREMENT_ID and a
     * dangling requirementRef fails UNRESOLVED_REQUIREMENT_REF. draft02.test.ts
     * covers accept, duplicate and unresolved.
     *
     * That is precisely what this module claims to be, and no more. The copy
     * deck headline is "Say how a payment settles. Let somebody else run it."
     * Payvol EXPRESSES the route. Nothing here lists holdings, talks to a
     * registry or prepares a transaction, which is why it is in-development
     * rather than available, and why it stays locked in the console: the app
     * table gives it no route and its reason still reads correctly.
     */
    declaredStatus: 'in-development',
    carrier: { entry: '@payvol/core/draft02', names: ['validateArtifact'] },
    line: 'Express how a request may be settled, without naming one way.',
    sentence: 'Payvol expresses the route. Someone else runs the engine.',
    /* It writes the ways down; it never picks one. */
    moment: 'says how',
  },
  {
    id: 'observe',
    name: 'Observe',
    href: '/products/observe',
    icon: 'ledger',
    pkg: '@payvol/core',
    /*
     * planned -> in-development, 2026-08-27, on evidence rather than optimism.
     * `planned` means "the design exists, the code does not", and the code now
     * does: `@payvol/core/draft02` exports `recordFromUpdate`, `windowCovers`,
     * `toSettlementObservation` and `hashSource`, built and reachable, with the
     * observation adapter contract behind them (ADR-0048). What is NOT finished
     * is the product: nothing here runs a participant or ships a view. That is
     * exactly the gap `in-development` names.
     */
    declaredStatus: 'in-development',
    carrier: {
      entry: '@payvol/core/draft02',
      names: ['recordFromUpdate', 'resolveOffer', 'toSettlementObservation', 'windowCovers'],
    },
    line: 'Read what your own participant returned, and record which offers settled.',
    sentence: 'You see your own money arrive, on your own view.',
    moment: 'sees it arrive',
  },
  {
    id: 'reconcile',
    name: 'Reconcile',
    href: '/products/reconcile',
    icon: 'reconcile',
    pkg: '@payvol/core',
    /*
     * planned -> in-development, 2026-08-27. `@payvol/core/draft02` exports
     * `reconcile()`, which computes the five orthogonal axes, the flags and
     * `closureReadiness` over seventeen committed fixture scenarios (ADR-0047).
     * The library exists and runs. What it grows into, and the ERP handover
     * around it, does not.
     */
    declaredStatus: 'in-development',
    carrier: { entry: '@payvol/core/draft02', names: ['reconcile'] },
    line: 'Check a payment against the request it answers.',
    sentence: 'It classifies and hands over. The ERP closes.',
    moment: 'matches it',
  },
  {
    id: 'connect',
    name: 'Connect',
    href: '/products/connect',
    icon: 'bridge',
    pkg: '@payvol/core',
    /*
     * planned -> in-development, 2026-12-23 (ADR-0131), on code rather than on
     * a decision to say so. `draftPosting()` joins the request, the settlement
     * and the record into one line, and `writePostings()` writes lines in the
     * columns the reader names. It reaches no vendor's API and posts nothing,
     * and no page may say that it does.
     */
    declaredStatus: 'in-development',
    carrier: {
      entry: '@payvol/core/draft02',
      names: ['draftPosting', 'writePostings'],
      since: '0.5.0',
    },
    line: 'Write each payment as a line your own books can import.',
    sentence: 'It writes in your columns. You post it.',
    moment: 'carries it onward',
  },
];

/**
 * The six, as the site shows them.
 *
 * THE COPY READS AS IT WILL AT LAUNCH. Both packages are published and the
 * repository is made public before the site goes live, so `available` is written
 * now rather than hedged and rewritten later.
 *
 * THE GATE DID NOT DISAPPEAR, IT MOVED. Until pass 8b this file held `available`
 * back to `in-development` whenever the package was unpublished, which made it a
 * writing block. It is now a RELEASE block: `scripts/assert-release-ready.mjs`
 * refuses a release build while `RELEASE.packagesPublished` is false, and
 * cross-checks that boolean against the workspace package versions so it cannot
 * be set optimistically. Ordinary builds, dev and preview are unaffected.
 *
 * The distinction matters. Holding the status back made the site tell the truth
 * about today and required an edit on the day it changed. Declaring it and
 * refusing to publish tells the truth about the launch and requires no edit at
 * all, while still making it impossible to ship the claim early.
 */
export const MODULES: readonly PayvolModule[] = DECLARED.map((m) => ({
  ...m,
  status: m.declaredStatus,
}));

/**
 * NO PAGE STATES A STAGE (ADR-0122).
 *
 * `status` above is internal: it decides which pages may carry evidence and
 * which app screens are locked. It is never rendered. It used to be, three
 * ways: a chip ("Available", "In development", "Planned"), a mark in the
 * `/solutions` matrix, and a maturity line on each module page. A visitor who
 * came to see a product needs two facts about a module, and both are derived:
 *
 *   whether it exists   `isBuilt()`, from whether any code carries it
 *   what to install     `installLine()` and `versionsFor()`, from the release
 *                       record and the package manifests
 *
 * A module that is not built says so in one short line, `NOT_BUILT`, and
 * offers nothing to install. A module that is built says nothing about itself
 * beyond what to install.
 */

/** The only words a page uses about a module that does not exist. */
export const NOT_BUILT = 'Not built yet';

/** One short line for the page of a module that does not exist. */
export const NOT_BUILT_LINE = 'Not built yet. There is nothing to install.';

/** Whether any code carries this module. Derived from the declared carrier. */
export function isBuilt(module: PayvolModule): boolean {
  return module.carrier !== null;
}

/** What the module does, in the tense the module has earned: "carries it onward"
 *  for one that is built, "will carry it onward" for one that is not. */
export function momentOf(module: PayvolModule): string {
  return isBuilt(module) ? module.moment : module.moment.replace(/^carries\b/, 'will carry');
}

/**
 * The manifest version of each package that carries these modules, to sit
 * beside the install line: `version 0.4.0` when every package it installs is at
 * that version, and `@payvol/core version 0.4.0 · @payvol/qr version 0.5.0`
 * only when they differ.
 *
 * NEVER `@payvol/core@0.4.0`. Cloudflare's email obfuscation reads a
 * `name@version` string as an address and rewrites it into a
 * `/cdn-cgi/l/email-protection` link at the edge, which is what it did to the
 * documentation samples until `Sample.astro` separated the two. The built HTML
 * would be right and the live page wrong.
 */
export function versionsFor(modules: readonly PayvolModule[]): string | null {
  const seen = new Map<string, string>();
  for (const m of modules) {
    const ships = shippedIn(m);
    if (ships) seen.set(ships.pkg, ships.version);
  }
  if (seen.size === 0) return null;
  const versions = new Set(seen.values());
  if (versions.size === 1) return `version ${[...versions][0]}`;
  return [...seen.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([pkg, version]) => `${pkg} version ${version}`)
    .join(' \u00b7 ');
}

/**
 * The install line for one or more modules, from the packages that carry them.
 * `null` when none of them ships, so a page cannot print an install for code
 * that no release carries.
 */
export function installLine(modules: readonly PayvolModule[]): string | null {
  const pkgs = [...new Set(modules.map((m) => shippedIn(m)?.pkg).filter((p): p is string => !!p))];
  return pkgs.length === 0 ? null : `npm i ${pkgs.sort().join(' ')}`;
}

/** Look a module up, or fail the build naming what was asked for. */
export function moduleById(id: string): PayvolModule {
  const found = MODULES.find((m) => m.id === id);
  if (!found) {
    throw new Error(`no Payvol module "${id}". Known: ${MODULES.map((m) => m.id).join(', ')}`);
  }
  return found;
}

/** Whether a module may show measurements at all. */
export function mayShowEvidence(module: PayvolModule): boolean {
  return module.status !== 'planned';
}

/** The next module in the chain, for a page footer. Wraps at the end. */
export function nextModule(id: string): PayvolModule {
  const index = MODULES.findIndex((m) => m.id === id);
  if (index === -1) return moduleById('request');
  return MODULES[(index + 1) % MODULES.length] as PayvolModule;
}
