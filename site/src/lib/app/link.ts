/**
 * A request as a link that opens in a browser.
 *
 * A browser cannot be taught to open `canton:` (only `web+…` names can be
 * registered by a page), so a request sent as text could not be opened by
 * tapping it. This link can. The request sits after the `#`, which a browser
 * keeps to itself: the server that hands out the page is never sent it.
 */
export const PAY_PATH = '/app/pay';

/** `https://payvol.xyz/app/pay#canton:…` */
export const payLink = (uri: string, origin: string): string => `${origin}${PAY_PATH}#${uri}`;

const SCHEME = /^(?:web\+)?canton:/i;

/** The request in an address's fragment, or '' when there is none. */
export function requestInHash(hash: string): string {
  const held = hash.replace(/^#/, '');
  return SCHEME.test(held) ? held : '';
}

/**
 * What was pasted, with a link to our own Pay page opened up to the request in
 * it. Only the part after `#` is taken, so the site the link names is not
 * believed for anything: the request is read and checked like any other.
 */
export function pastedRequest(text: string): string {
  const t = text.trim();
  if (!/^https?:\/\//i.test(t)) return t;
  const at = t.indexOf('#');
  const held = at === -1 ? '' : requestInHash(t.slice(at));
  return held === '' ? t : held;
}
