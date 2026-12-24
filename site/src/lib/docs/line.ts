/**
 * The example request cut into the parts the docs explain, each with the page
 * that explains it. Joined again the parts are the request, character for
 * character, or the build stops.
 */
export interface LinePart {
  id: string;
  text: string;
  /** Left out for the signs between the parts. */
  name?: string;
  says?: string;
  href?: string;
}

const KNOWN: Record<string, { name: string; says: string; href: string }> = {
  scheme: {
    name: 'The scheme',
    says: 'Tells a phone or a browser this is a request to pay, and not a web page.',
    href: '/docs/reference/carriers',
  },
  payee: {
    name: 'Who gets paid',
    says: 'A party on Canton: a name, two colons and the fingerprint of its key.',
    href: '/docs/reference/payload#who',
  },
  instrument: {
    name: 'In what',
    says: 'The registry that issues the asset, then the asset. This one is Canton Coin on DevNet.',
    href: '/docs/reference/payload#what',
  },
  amount: {
    name: 'How much',
    says: 'Text, never a number, so nothing on the way can round it.',
    href: '/docs/reference/payload#what',
  },
  reference: {
    name: 'For which invoice',
    says: 'Your own number, so the payment can find its way back to it.',
    href: '/docs/reference/metadata',
  },
};

export function indexParts(uri: string): LinePart[] {
  const q = uri.indexOf('?');
  const parts: LinePart[] = [
    { id: 'scheme', text: uri.slice(0, 7), ...KNOWN.scheme },
    { id: 'payee', text: uri.slice(7, q), ...KNOWN.payee },
  ];
  uri
    .slice(q + 1)
    .split('&')
    .forEach((pair, i) => {
      const key = pair.slice(0, pair.indexOf('='));
      const known = KNOWN[key];
      if (!known) throw new Error(`docs: the example request carries "${key}", which has no page.`);
      parts.push({ id: key, text: `${i ? '&' : '?'}${pair}`, ...known });
    });
  if (parts.map((p) => p.text).join('') !== uri)
    throw new Error('docs: the parts are not the line.');
  return parts;
}
