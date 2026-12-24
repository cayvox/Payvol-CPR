/** What is hashed for the docs' sample invoice, measured from the captured run. */
import canonicalRun from '../../content/samples/derive-identifier.json';
import invoice from '../../../public/docs/files/invoice.json';
import { draftIdentity } from '../product/draft-identity';

const { domain, canonical, digest } = draftIdentity(invoice);
if (!canonicalRun.output.includes(digest))
  throw new Error('docs: invoice.json and its captured identifier disagree.');

export const DIGEST_DOMAIN = domain;
const bytes = (s: string) => new TextEncoder().encode(s).length;
export const frame = { domain: bytes(domain), payload: bytes(canonical), digest };
/** A length as its four bytes, big end first. */
export const hexOf = (n: number): string =>
  n
    .toString(16)
    .padStart(8, '0')
    .replace(/(..)(?=.)/g, '$1 ');
