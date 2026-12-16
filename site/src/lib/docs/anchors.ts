/**
 * Highlight the on-page anchor for the section currently on screen.
 *
 * PROGRESSIVE, not required. The rail is rendered complete and every anchor is a
 * working link with no JavaScript at all; this only adds the current-section
 * marker. That ordering matters here more than usual, because a table of
 * contents that needs a script to exist is a table of contents that is missing
 * for anyone the script fails for.
 */
export function initDocAnchors(): void {
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-doc-anchor]'));
  if (!links.length) return;

  const byId = new Map(links.map((a) => [a.dataset.docAnchor as string, a]));
  const targets = [...byId.keys()]
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => el !== null);
  if (!targets.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        for (const a of links) a.removeAttribute('data-current');
        byId.get(entry.target.id)?.setAttribute('data-current', 'true');
      }
    },
    /* A band near the top: the heading that has just passed under the header is
       the one a reader considers themselves to be in. */
    { rootMargin: '-88px 0px -70% 0px', threshold: 0 },
  );

  for (const el of targets) observer.observe(el);
}
