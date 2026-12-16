/**
 * The app's navigation: six actions, and two named as not yet built.
 *
 * WHY THIS IS A LIST OF ACTIONS AND NOT A LIST OF MODULES. The old shell
 * derived its nav from the site's module registry, which was right when the app
 * was a screen per module. It is not right now. ADR-0052 reshaped the app around
 * what a person DOES: ask to be paid, pay, and see what came in. Match alone
 * reads two modules, Observe and Reconcile, and Pay's terminal step belongs to
 * Connect, which is `planned`. A one to one mapping would have to lie about at
 * least two of those.
 *
 * The registry still governs what may be CLAIMED: `nav.test.ts` asserts that
 * every module an action names exists in `lib/product/modules.ts`, so the app
 * cannot describe a module the site does not.
 *
 * NOTHING IN THE BAR IS A NON-LINK (ADR-0057). The two unbuilt entries used to
 * sit in the nav as `<span>`s, which made the bar a promise board: seven of the
 * eight things in it were places you could go and two were not, told apart only
 * by a faint label. They now live in the page, under `NOT_BUILT`, where a
 * roadmap belongs. `everyBarEntryIsALink()` below fails the build if a bar
 * entry ever loses its href, so the rule is checked rather than remembered.
 *
 * THEY SAY THEY ARE NOT BUILT, NOT THAT THEY ARE COMING. "Soon" is a date we
 * have not got, and the old label made one. The wording is "not built yet",
 * which is a fact about today rather than a promise about a month.
 */

export interface AppAction {
  readonly id: string;
  readonly label: string;
  /** A name from the app's own drawn glyph set. AppIcon throws on an unknown. */
  readonly icon: string;
  /**
   * Absent only for an entry that is NOT in the bar. Everything the bar renders
   * is a link, asserted by `everyBarEntryIsALink()` and by `nav.test.ts`.
   */
  readonly href?: string;
  /** Which site modules back this action. Checked against the registry. */
  readonly modules: readonly string[];
}

/**
 * In the order the design source draws them.
 *
 * The glyphs are the ones the source itself draws, which are already in
 * `AppIcon`: Request takes the artifact rectangle with the descending chevron,
 * Pay the send mark, Match the rectangle with the settled check.
 */
export const ACTIONS: readonly AppAction[] = [
  { id: 'request', label: 'Request', icon: 'requests', href: '/app/request', modules: ['request'] },
  { id: 'pay', label: 'Pay', icon: 'send', href: '/app/pay', modules: ['verify', 'connect'] },
  {
    id: 'match',
    label: 'Match',
    icon: 'reconciliation',
    href: '/app/match',
    modules: ['observe', 'reconcile'],
  },
  { id: 'verify', label: 'Verify', icon: 'verify', href: '/app/verify', modules: ['verify'] },
  /* Proof and Spec were here and their routes are deleted, not hidden. A bar
     entry whose page still exists but is unreachable from the bar is the worst
     of both: the page rots because nobody opens it, and the sitemap still
     offers it. See ADR-0097. */
];

/**
 * Named in the page, not in the bar, and not built.
 *
 * These carry no href because the app has no screen for them. That is the whole
 * reason they are not in the navigation: a bar is a set of destinations, and
 * something with no destination is not one of them. Whether the CODE exists is a
 * separate fact, and `not-built.ts` reads it from the release record rather than
 * letting this list imply it.
 */
export const NOT_BUILT: readonly AppAction[] = [
  { id: 'receipts', label: 'Receipts', icon: 'invoice', modules: [] },
  { id: 'reconcile', label: 'Reconcile', icon: 'reconciliation', modules: ['reconcile'] },
];

/**
 * Every entry the bar renders has somewhere to go.
 *
 * Exported so `nav.test.ts` asserts it rather than trusting the module having
 * been imported. The build calls it too, because a bar entry that lost its href
 * should stop the build, not wait for a reader to notice a dead tab.
 */
export function everyBarEntryIsALink(): true {
  const dead = ACTIONS.filter((a) => a.href === undefined).map((a) => a.id);
  if (dead.length > 0) {
    throw new Error(
      `app/nav: ${dead.join(', ')} in the top bar with no href. ` +
        'Everything in the bar is a link: give it a route, or move it to NOT_BUILT.',
    );
  }
  return true;
}

/* A nav that resolved to nothing would render as a design choice rather than a
   fault, which is the failure site/README names. */
if (ACTIONS.length === 0) {
  throw new Error('app/nav: the action list is empty, so the app would render no navigation.');
}

everyBarEntryIsALink();
