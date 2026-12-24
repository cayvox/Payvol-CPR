/**
 * The conformance suite in words: what each kind of vector checks, and one
 * sentence for each vector, made from its own input and expected answer. The
 * vectors' written descriptions cite reviews and decisions a visitor has not
 * read, so they are not printed.
 */
import type { ConformanceVector } from '@payvol/conformance';

/** What each kind of vector asks of an implementation, in the order the page lists them. */
const GROUPS = [
  'Writing a link',
  'Reading a link',
  'An NFC tag',
  'One exact spelling',
  'Accepting or refusing',
  'Reading the ledger',
  'Following an offer',
  'Matching a payment',
] as const;
type Group = (typeof GROUPS)[number];

const GROUP_OF: Partial<Record<ConformanceVector['category'], Group>> = {
  'uri-encode': 'Writing a link',
  'uri-decode': 'Reading a link',
  'percent-decode': 'Reading a link',
  'ndef-uri': 'An NFC tag',
  'json-canonical': 'One exact spelling',
  'draft02-canonical': 'One exact spelling',
  'draft02-digest': 'One exact spelling',
  'draft02-signature-input': 'One exact spelling',
  validate: 'Accepting or refusing',
  'draft02-validate': 'Accepting or refusing',
  'cross-profile': 'Accepting or refusing',
  'draft02-observe': 'Reading the ledger',
  'draft02-resolve': 'Following an offer',
  'draft02-reconcile': 'Matching a payment',
};

/**
 * The suite by what it checks. A category nobody has named stops the build, so
 * a new kind of vector is never left out of the picture without a word.
 */
export function groupVectors(
  vectors: readonly ConformanceVector[],
): { name: Group; vectors: ConformanceVector[] }[] {
  for (const v of vectors)
    if (!GROUP_OF[v.category]) throw new Error(`suite: category "${v.category}" has no group.`);
  return GROUPS.map((name) => ({
    name,
    vectors: vectors.filter((v) => GROUP_OF[v.category] === name),
  }));
}

type Json = Record<string, unknown>;
const isJson = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

const LONGEST = 34;
/** A value on one line, cut in the open. Characters nobody can see are spelled out. */
function brief(value: unknown): string {
  const text = (typeof value === 'string' ? value : (JSON.stringify(value) ?? '')).replace(
    /[\p{Cc}\p{Cf}\p{Cs}]/gu,
    (c) => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`,
  );
  const letters = [...text];
  return letters.length > LONGEST ? `${letters.slice(0, LONGEST - 1).join('')}…` : text;
}

/** The plainest 0.1 request in the suite. A vector is told by where it departs from it. */
const PLAIN: Json = {
  version: '0.1',
  type: 'transfer',
  recipient: 'payee::1220aabbcc',
  instrument: 'coin-xyz',
};
/** The fields every 0.2 draft request in the suite carries. */
const PLAIN_DRAFT = [
  'version',
  'type',
  'executionScope',
  'payee',
  'requestedReceive',
  'securityRequirement',
  'expiry',
];

/** The request a vector is about, by the fields that make it a case. */
function requestIn(json: Json): string {
  if (isJson(json['payload'])) return requestIn(json['payload']);
  const draft = 'payee' in json || 'executionScope' in json || json['version'] === '0.2-draft';
  const lacks = draft
    ? PLAIN_DRAFT.filter((k) => !(k in json))
    : json['type'] === 'transfer'
      ? ['recipient', 'instrument'].filter((k) => !(k in json))
      : json['type'] === 'transaction' && !('url' in json)
        ? ['url']
        : [];
  const own = Object.entries(json).filter(([k, v]) =>
    draft ? !PLAIN_DRAFT.includes(k) : PLAIN[k] !== v && !(k === 'type' && 'url' in json),
  );
  const parts = own.map(([k, v]) =>
    typeof v === 'string' ? `${k} "${brief(v)}"` : `${k} ${brief(v)}`,
  );
  const absent = lacks.map((k) => `no ${k}`);
  /* A draft request builds up to the field that matters, so its last one is told. */
  const said = draft
    ? [parts.at(-1) ?? absent[0]].filter(Boolean)
    : [...absent, ...parts].slice(0, 2);
  const which = draft ? 'A 0.2 draft request' : 'A request';
  return said.length ? `${which} with ${said.join(' and ')}` : which;
}

function askedOf({ category, input }: ConformanceVector): string {
  const i = isJson(input) ? input : {};
  switch (category) {
    case 'uri-encode':
      return requestIn(i);
    case 'draft02-signature-input':
      return 'The bytes a payee signs';
    case 'draft02-observe':
      return 'One ledger update';
    case 'draft02-resolve':
      return 'An offer and the update that ended it';
    case 'draft02-reconcile': {
      const payload = isJson(i['payload']) ? i['payload'] : {};
      const wants = isJson(payload['requestedReceive']) ? payload['requestedReceive'] : {};
      const seen = (Array.isArray(i['observations']) ? i['observations'] : []).map((o) =>
        isJson(o) && o['amount'] !== undefined ? brief(o['amount']) : 'no amount',
      );
      return `${brief(wants['amount'])} asked and ${seen.join(' + ') || 'nothing'} seen`;
    }
  }
  for (const key of ['uri', 'hex', 'text']) if (typeof i[key] === 'string') return brief(i[key]);
  if (isJson(i['artifact'])) {
    const request = requestIn(i['artifact']);
    return typeof i['reader'] === 'string'
      ? `${request}, given to a ${i['reader'].replace('-', ' ')} reader,`
      : request;
  }
  if (isJson(i['json'])) return requestIn(i['json']);
  return requestIn(i);
}

function answerOf({ expect }: ConformanceVector): string {
  const e = isJson(expect) ? expect : {};
  if (typeof e['error'] === 'string') return `must be refused with ${e['error']}`;
  if (e['valid'] === true) return 'must be accepted';
  if (e['ok'] === false) {
    const why = Array.isArray(e['missingIncludes']) ? e['missingIncludes'].join(', ') : '';
    return why ? `must be refused, saying "${brief(why)}"` : 'must be refused';
  }
  if (typeof e['lifecycle'] === 'string') return `must read as ${e['lifecycle']}`;
  if (typeof e['closureReadiness'] === 'string') return `must come back ${e['closureReadiness']}`;
  if (isJson(e['status'])) {
    const [axis, value] = Object.entries(e['status'])[0] ?? [];
    if (axis) return `must come back ${axis} ${brief(value)}`;
  }
  if (Array.isArray(e['flags']) && e['flags'].length)
    return `must be flagged ${e['flags'].join(', ')}`;
  for (const key of ['uri', 'text', 'digest', 'hex', 'sha256'])
    if (typeof e[key] === 'string') return `must give ${brief(e[key])}`;
  if (typeof e['canonical'] === 'string') return `must be spelled ${brief(e['canonical'])}`;
  if (typeof e['type'] === 'string')
    return `must read as ${e['type'] === 'transfer' ? 'a transfer' : 'a link to a server'}`;
  throw new Error('suite: a vector expects something this page cannot say.');
}

/** One vector in a sentence: what goes in, and the answer every implementation owes. */
export const tellVector = (v: ConformanceVector): string => `${askedOf(v)} ${answerOf(v)}.`;
