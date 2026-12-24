/**
 * The app's pages, in the order the bar draws them.
 *
 * A list of what a person does, not of modules (ADR-0052). The registry still
 * governs what may be claimed: `nav.test.ts` asserts every module an action
 * names exists in `lib/product/modules.ts`. Everything in the bar is a link to a
 * page that exists (ADR-0057).
 *
 * VERIFY STANDS APART. It is for somebody building a wallet, and it sat in the
 * middle of the three things a payer or a payee does. It keeps its page and its
 * place in the bar, after the others.
 */

export interface AppAction {
  readonly id: string;
  readonly label: string;
  /** A name from the app's own drawn glyph set. AppIcon throws on an unknown. */
  readonly icon: string;
  readonly href: string;
  /** Which site modules back this action. Checked against the registry. */
  readonly modules: readonly string[];
  /** For developers rather than for paying or being paid. */
  readonly apart?: true;
}

export const ACTIONS: readonly AppAction[] = [
  { id: 'request', label: 'Request', icon: 'invoice', href: '/app/request', modules: ['request'] },
  { id: 'pay', label: 'Pay', icon: 'send', href: '/app/pay', modules: ['verify', 'connect'] },
  {
    id: 'match',
    label: 'Match',
    icon: 'reconciliation',
    href: '/app/match',
    modules: ['observe', 'reconcile'],
  },
  {
    id: 'verify',
    label: 'Verify',
    icon: 'search',
    href: '/app/verify',
    modules: ['verify'],
    apart: true,
  },
];
