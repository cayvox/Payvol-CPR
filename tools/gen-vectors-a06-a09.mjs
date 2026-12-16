/**
 * One-shot generator for the A06 / A06-b / A09 conformance vectors.
 *
 * Written as a script rather than hand-edited JSON because the inputs carry
 * characters that are invisible or unpaired in a source file, and a vector
 * nobody can read is a vector nobody can check.
 */
import { readFileSync, writeFileSync } from 'node:fs';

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

const LONE_HIGH = '\ud800';
const DEL = '\u007f';

// --- validate.json (profile 0.1) --------------------------------------------
{
  const vectors = read('validate.json');
  const id = nextId(vectors, 'validate-');
  if (vectors.some((v) => v.description.includes('audit-2026-09-c'))) {
    throw new Error('validate.json already carries this review’s vectors');
  }
  vectors.push(
    {
      id: id(1),
      category: 'validate',
      description: `${REVIEW}, A06). A lone UTF-16 surrogate has no UTF-8 encoding, so the canonicalizer refuses it (RFC 8785 §3.2.2.2) — and the validator did not, calling an artifact valid that could not then be canonicalized, hashed or signed.`,
      specVersion: '0.1',
      input: {
        json: {
          version: '0.1',
          type: 'transfer',
          recipient: 'payee::1220aabbcc',
          instrument: 'coin-xyz',
          amount: '125.00',
          message: LONE_HIGH,
        },
      },
      expect: { error: 'MALFORMED' },
      unverified: false,
      status: 'deprecated',
    },
    {
      id: id(2),
      category: 'validate',
      description: `${REVIEW}, A09). The transaction url is the one field emitted verbatim into the URI, so a raw control character reaches the wire. RFC 3986 §2 admits none unescaped; refusing is correct where rewriting would change bytes a signature covers.`,
      specVersion: '0.1',
      input: {
        json: {
          version: '0.1',
          type: 'transaction',
          url: `https://pay.example.com/a${DEL}b`,
        },
      },
      expect: { error: 'MALFORMED' },
      unverified: false,
      status: 'deprecated',
    },
    {
      id: id(3),
      category: 'validate',
      description: `${REVIEW}, A09). The same url percent-escaped is an ordinary URI and stays valid: the rule is about raw control bytes, not about the characters they encode.`,
      specVersion: '0.1',
      input: {
        json: { version: '0.1', type: 'transaction', url: 'https://pay.example.com/a%7Fb' },
      },
      expect: { valid: true },
      unverified: false,
      status: 'deprecated',
    },
  );
  write('validate.json', vectors);
  console.log('validate.json →', vectors.length);
}

// --- uri-encode.json (A06-b) -------------------------------------------------
{
  const vectors = read('uri-encode.json');
  const id = nextId(vectors, 'uri-encode-');
  vectors.push({
    id: id(1),
    category: 'uri-encode',
    description: `${REVIEW}, A06-b). percentEncode handed the string to TextEncoder, which substitutes U+FFFD for an unpaired surrogate, so encode() produced %EF%BF%BD and decode(encode(x)) came back a DIFFERENT artifact with a different digest — silently. The same corruption F02 fixed on the decode side. Refuse, never replace.`,
    specVersion: '0.1',
    input: {
      json: {
        version: '0.1',
        type: 'transfer',
        recipient: 'payee::1220aabbcc',
        instrument: 'coin-xyz',
        amount: '125.00',
        message: LONE_HIGH,
      },
    },
    expect: { error: 'MALFORMED' },
    unverified: false,
    status: 'deprecated',
  });
  write('uri-encode.json', vectors);
  console.log('uri-encode.json →', vectors.length);
}

// --- ndef-uri.json (A09, write direction) ------------------------------------
{
  const vectors = read('ndef-uri.json');
  const id = nextId(vectors, 'ndef-uri-');
  vectors.push({
    id: id(1),
    category: 'ndef-uri',
    description: `${REVIEW}, A09). The parser refuses 0x00..0x1f and 0x7f; the encoder checked only <= 0x1f, so a URI carrying a DEL was written into a record this package could not read back. One rule, both directions.`,
    specVersion: '0.1',
    input: { uri: `canton:https://pay.example.com/a${DEL}b` },
    expect: { error: 'MALFORMED' },
    unverified: false,
    status: 'deprecated',
  });
  write('ndef-uri.json', vectors);
  console.log('ndef-uri.json →', vectors.length);
}

// --- draft02.json (A06, draft profile) ---------------------------------------
{
  const vectors = read('draft02.json');
  const id = nextId(vectors, 'draft02-validate-');
  vectors.push({
    id: id(1),
    category: 'draft02-validate',
    description: `${REVIEW}, A06). Both profiles read the well-formed-Unicode rule from one place, so the draft cannot drift from 0.1 the way its date parser did (N04).`,
    specVersion: '0.2-draft',
    status: 'active',
    input: {
      artifact: {
        payload: {
          version: '0.2-draft',
          type: 'transfer',
          executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
          payee: { party: 'payvol-demo-recipient::1220ffff' },
          requestedReceive: {
            instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
            amount: '100',
            destination: {
              owner: 'payvol-demo-recipient::1220ffff',
              provider: 'DSO::1220be58',
              id: '',
            },
          },
          securityRequirement: { mode: 'unsignedAllowed', allowedSuites: ['ed25519-raw'] },
          expiry: '2027-01-01T00:00:00Z',
          reference: LONE_HIGH,
        },
      },
    },
    expect: { error: 'MALFORMED' },
    unverified: false,
  });
  write('draft02.json', vectors);
  console.log('draft02.json →', vectors.length);
}
