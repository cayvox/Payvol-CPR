/**
 * The three structured-data objects this site is entitled to claim.
 *
 * ONE GRAPH, NOT THREE SCRIPTS. `@graph` with internal `@id` references lets
 * WebSite point at its publisher and SoftwareApplication at its author without
 * repeating the Organization three times. Three separate script tags describing
 * the same organization is three chances to disagree.
 *
 * WHAT IS DELIBERATELY ABSENT, because structured data is the easiest place on
 * a site to assert something nobody checked:
 *
 *   SearchAction     omitted. It tells an engine there is a search endpoint,
 *                    and there is no search on this site. The maintainer's instruction,
 *                    and it would be a lie either way.
 *   aggregateRating  omitted. There are no ratings. This is the single most
 *                    abused property in structured data and it earns a manual
 *                    penalty rather than a rich result.
 *   softwareVersion  PRESENT since 2026-09-08. It was omitted while the packages
 *                    were 0.0.0, and that reason expired when they went to the
 *                    registry. It is read from the manifest, and it is the npm
 *                    version: the profile version is a different number and is
 *                    not claimed here.
 *   sameAs           the four npm package pages and the repository, each of which
 *                    a signed-out visitor can open. The repository joined them
 *                    when it became public (2026-12-17).
 *   downloadUrl      still omitted. `sameAs` says these package pages are this
 *                    product; a downloadUrl would name one tarball as THE
 *                    download, and there are four packages with no single one.
 *   Organization     no `logo`. Google reads that property as the ORGANIZATION's
 *                    mark, and this repository holds no Cayvox Labs mark, only
 *                    Payvol's. Pointing it at the Payvol tile would misattribute
 *                    one brand's logo to another entity. Supply a Cayvox mark
 *                    and this becomes a two line change.
 *   contact email    omitted. Publishing an address in machine-readable form is
 *                    an invitation to scrape it, and the site already offers a
 *                    route to a human.
 *
 * `offers` at price 0 IS included, and is true: everything here is free and the
 * licences are in the repository.
 */
import { ORIGIN, type RouteSeo, ogUrl } from './routes';
import { versionOf } from '../product/publication';
import { REPO_URL } from '../nav-data';
import { trailOf } from '../docs/trail';

const ORG_ID = `${ORIGIN}/#organization`;
const SITE_ID = `${ORIGIN}/#website`;
const APP_ID = `${ORIGIN}/#payvol`;

/** Cayvox Labs. The legal author of everything here. */
const organization = {
  '@type': 'Organization',
  '@id': ORG_ID,
  name: 'Cayvox Labs',
  /* Its own site, not this one: this is a product of theirs. */
  url: 'https://cayvox.com',
  description: 'Open-source infrastructure for programmable payments on the Canton Network.',
};

/** The site itself. No SearchAction: there is no search. */
const website = {
  '@type': 'WebSite',
  '@id': SITE_ID,
  url: ORIGIN,
  name: 'Payvol',
  description: 'The open payment layer for Canton.',
  publisher: { '@id': ORG_ID },
  inLanguage: 'en',
};

/*
 * `sameAs` asserts that two URLs are the same entity, so every entry has to be a
 * page a signed-out visitor can open: the four packages, and the repository.
 */
const PACKAGES = ['core', 'qr', 'conformance', 'cli'] as const;

/** Payvol, the thing a reader would actually adopt. */
const softwareApplication = {
  '@type': 'SoftwareApplication',
  '@id': APP_ID,
  name: 'Payvol',
  url: ORIGIN,
  /* Derived from the manifests through `publication.ts`, so a release moves it
     without an edit here. It is the npm version, not a profile version. */
  softwareVersion: versionOf('@payvol/core'),
  sameAs: [REPO_URL, ...PACKAGES.map((name) => `https://www.npmjs.com/package/@payvol/${name}`)],
  applicationCategory: 'FinanceApplication',
  applicationSubCategory: 'Payment request and reconciliation',
  operatingSystem: 'Any',
  description:
    'An open, session-less payment request format for the Canton Network, with modules that follow a payment from the request through settlement to reconciliation.',
  author: { '@id': ORG_ID },
  publisher: { '@id': ORG_ID },
  license: 'https://www.apache.org/licenses/LICENSE-2.0',
  isAccessibleForFree: true,
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
};

/**
 * The graph for one route.
 *
 * WebPage is included per route so the graph has something that is actually
 * about THIS url, rather than three site-wide objects repeated on every page
 * with nothing tying them to the document they sit in.
 */
export function graphFor(entry: RouteSeo): string {
  const url = entry.route === '/' ? `${ORIGIN}/` : `${ORIGIN}${entry.route}`;

  const webPage = {
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: entry.title,
    description: entry.description,
    isPartOf: { '@id': SITE_ID },
    about: { '@id': APP_ID },
    primaryImageOfPage: { '@type': 'ImageObject', url: ogUrl(entry) },
    inLanguage: 'en',
  };

  /* The trail a documentation page shows above its title, and only there. */
  const trail = trailOf(entry.route);
  const breadcrumb = trail && {
    '@type': 'BreadcrumbList',
    '@id': `${url}#breadcrumb`,
    itemListElement: trail.map((step, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: step.name,
      item: `${ORIGIN}${step.href}`,
    })),
  };

  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      organization,
      website,
      softwareApplication,
      breadcrumb ? { ...webPage, breadcrumb: { '@id': breadcrumb['@id'] } } : webPage,
      ...(breadcrumb ? [breadcrumb] : []),
    ],
  });
}
