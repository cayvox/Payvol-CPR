/**
 * What the app says about a tool it does not have, read from the release record.
 *
 * WHY THIS EXISTS. The shell said "There is no code behind these two" under
 * Receipts and Reconcile, while `reconcile()` shipped in
 * `@payvol/core/draft02`. What the app lacks is a screen, and for Reconcile the
 * library it would call is already on npm. A sentence typed into the component
 * could not tell those apart, so the note is built from the modules each item
 * names and what `release-record.ts` concludes about them.
 */
import { MODULES } from '../product/modules';
import { shippedIn } from '../product/release-record';
import type { AppAction } from './nav';

export function notBuiltNote(item: AppAction): string {
  const shipping = MODULES.filter((m) => item.modules.includes(m.id)).flatMap((m) => {
    const s = shippedIn(m);
    return s ? [{ module: m, shipped: s }] : [];
  });
  if (shipping.length === 0) return `${item.label}: not built.`;
  const where = shipping
    .map(({ shipped }) => {
      const entry = shipped.entry === shipped.pkg ? '' : `, under ${shipped.entry}`;
      return `${shipped.names.join(', ')} ships in ${shipped.pkg} ${shipped.version}${entry}`;
    })
    .join('; ');
  return `${item.label}: ${where}. The app has no screen for it yet.`;
}
