/**
 * WHICH REFERENCES THIS BROWSER IS EXPECTING.
 *
 * A Payvol request is stateless until it is paid: it is created here, handed
 * over as a code, and nothing records it anywhere. So the only references this
 * browser can legitimately claim to know are the ones it created, which the
 * Request screen keeps locally.
 *
 * THIS IS WHY "reference not known here" IS NOT AN ERROR. A payment against a
 * request issued on another device, or by a colleague, or by a system that is
 * not Payvol, arrives carrying a reference this browser has never seen. That is
 * the normal case for anyone with more than one device, and Match says so
 * rather than implying the payment is suspect.
 *
 * An empty list is legitimate and means everything reads as unknown, which is
 * the honest rendering of "this browser has issued nothing".
 */
const STORE_KEY = 'payvol:app:issued-references';

export function knownReferences(): readonly string[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((r): r is string => typeof r === 'string') : [];
  } catch {
    /* Private window, blocked storage. Everything then reads as unknown, which
       is accurate rather than degraded. */
    return [];
  }
}

/** Called by Request when an artifact is created, so Match can recognise it later. */
export function rememberReference(reference: string): void {
  if (reference.trim().length === 0) return;
  try {
    const next = [...new Set([...knownReferences(), reference])].slice(-200);
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    /* Not remembering is survivable: the payment shows as unknown-reference. */
  }
}
