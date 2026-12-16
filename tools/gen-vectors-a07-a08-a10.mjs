/** One-shot generator for the A07 / A08 / A10 conformance vectors. */
import { readFileSync, writeFileSync } from 'node:fs';

import { payloadDigest } from '../packages/payvol-core/dist/draft02/index.js';

const DIR = new URL('../packages/payvol-conformance/vectors/', import.meta.url);
const REVIEW = 'Lifted from the September 2026 third independent review (tools/audit-2026-09-c';

const read = (file) => JSON.parse(readFileSync(new URL(file, DIR), 'utf8'));
const write = (file, data) =>
  writeFileSync(new URL(file, DIR), JSON.stringify(data, null, 2) + '\n');

const nextId = (vectors, prefix) => {
  const used = vectors
    .map((v) => v.id)
    .filter((id) => id.startsWith(prefix))
    .map((id) => Number(id.slice(prefix.length)))
    .filter((n) => Number.isFinite(n));
  return (n) => `${prefix}${String(Math.max(0, ...used) + n).padStart(4, '0')}`;
};

const payload = (instrument, extra = {}) => ({
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
  payee: { party: 'payvol-demo-recipient::1220ffff' },
  requestedReceive: {
    instrument,
    amount: '100',
    destination: {
      owner: 'payvol-demo-recipient::1220ffff',
      provider: 'DSO::1220be58',
      id: '',
    },
  },
  securityRequirement: { mode: 'unsignedAllowed', allowedSuites: ['ed25519-raw'] },
  expiry: '2027-01-01T00:00:00Z',
  ...extra,
});

const observation = (digest, over = {}) => ({
  observationId: 'obs-a',
  updateId: 'update-a',
  digest,
  profile: '0.2-draft',
  instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
  amount: '100',
  receiver: 'payvol-demo-recipient::1220ffff',
  effectiveAt: '2026-09-01T10:00:00Z',
  ...over,
});

const reconcileVector = (id, description, p, obsOver, expect) => {
  const digest = payloadDigest(p);
  return {
    id,
    category: 'draft02-reconcile',
    description: `${REVIEW}, ${description}`,
    specVersion: '0.2-draft',
    status: 'active',
    input: {
      payload: p,
      requestDigest: digest,
      observations: [observation(digest, obsOver)],
      policy: { allowPartial: false },
    },
    expect,
    unverified: false,
  };
};

{
  const vectors = read('reconcile.json');
  const id = nextId(vectors, 'draft02-reconcile-');
  vectors.push(
    reconcileVector(
      id(1),
      'A07). Instruments were compared by `${admin}/${id}`, and `/` occurs inside both fields it separated, so {admin:"registry/asset",id:"USD"} and {admin:"registry",id:"asset/USD"} were the same key and reconciled as a match. A separator that can appear inside its own operands is not an identity.',
      payload({ admin: 'registry/asset', id: 'USD' }),
      { instrument: { admin: 'registry', id: 'asset/USD' } },
      { closureReadiness: 'not-satisfied', status: { instrument: 'mismatch' } },
    ),
    reconcileVector(
      id(2),
      'A07). The control: an instrument whose own fields contain the old separator still matches itself.',
      payload({ admin: 'registry/asset', id: 'USD' }),
      { instrument: { admin: 'registry/asset', id: 'USD' } },
      { closureReadiness: 'eligible-for-closure', status: { instrument: 'match' } },
    ),
    reconcileVector(
      id(3),
      'A08). A due date is a DAY, and its bound is the start of the next day, exclusive. It was approximated as the instant 23:59:59Z, so a payment settling at 23:59:59.500Z on the due date was late and its record went to requires-review — the last 999 milliseconds of the day were outside the day.',
      payload({ admin: 'DSO::1220be58', id: 'Amulet' }, { dueDate: '2026-09-13' }),
      { effectiveAt: '2026-09-13T23:59:59.999Z' },
      { closureReadiness: 'eligible-for-closure', status: { timing: 'on-time' } },
    ),
    reconcileVector(
      id(4),
      'A08). The other side of the same bound: the first instant of the following day is late. The day is read as UTC, which is what the profile documents; a payee’s own business day needs a field carrying a zone, and this profile has none.',
      payload({ admin: 'DSO::1220be58', id: 'Amulet' }, { dueDate: '2026-09-13' }),
      { effectiveAt: '2026-09-14T00:00:00.000Z' },
      { status: { timing: 'late' } },
    ),
    reconcileVector(
      id(5),
      'A08). `expiry` is an INSTANT, not a day, and settling exactly at it has always counted as on time. Fixing the due date must not move this boundary, so it is pinned: the comparison is `>` here and `>=` there, and the kind travels with the number.',
      payload({ admin: 'DSO::1220be58', id: 'Amulet' }, { expiry: '2026-09-13T12:00:00.000Z' }),
      { effectiveAt: '2026-09-13T12:00:00.000Z' },
      { status: { timing: 'on-time' } },
    ),
  );
  write('reconcile.json', vectors);
  console.log('reconcile.json →', vectors.length);
}

{
  const vectors = read('validate.json');
  const id = nextId(vectors, 'validate-');
  vectors.push(
    {
      id: id(1),
      category: 'validate',
      description: `${REVIEW}, A10). Every entry in \`domains\` carries the field's own type contract. The membership test was the only check the list ever got, so a scheme, a port, a wildcard and an empty string all validated — never a bypass, since a url whose host is absent still fails DOMAIN_MISMATCH, but an allow-list entry that could never match and no error saying so.`,
      specVersion: '0.1',
      input: {
        json: {
          version: '0.1',
          type: 'transaction',
          url: 'https://pay.example.com/cpr/abc123',
          domains: ['pay.example.com', 'https://evil.example:443', '*.example.com', ''],
        },
      },
      expect: { error: 'MALFORMED' },
      unverified: false,
      status: 'deprecated',
    },
    {
      id: id(2),
      category: 'validate',
      description: `${REVIEW}, A10). The membership check is unchanged: a url whose host is absent from a well-formed list still fails DOMAIN_MISMATCH, and the entries here are hostnames.`,
      specVersion: '0.1',
      input: {
        json: {
          version: '0.1',
          type: 'transaction',
          url: 'https://evil.example.com/pay',
          domains: ['pay.example.com'],
        },
      },
      expect: { error: 'DOMAIN_MISMATCH' },
      unverified: false,
      status: 'deprecated',
    },
  );
  write('validate.json', vectors);
  console.log('validate.json →', vectors.length);
}
