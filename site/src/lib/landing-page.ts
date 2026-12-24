/**
 * Everything the home page's windows show, computed at build by the packages.
 *
 * The page is made of working product windows, so nothing in them is typed: the
 * request is encoded, the calls are run, the rules are broken one by one and the
 * samples in the quickstart are executed. A result that is not what the page
 * says stops the build.
 */
import { PAYEE_SHORT, example, exampleAmount, exampleInput, exampleRequest } from './front';
import { settlement } from './product/settlement';
import { offer, taken } from './product/products-payment';
import { OPENING, grouped, weigh } from './product/reconcile-run';
import { SHAPES, draftOf, fileOf, type PostingColumn } from './product/connect-run';
import { breakPart, readLine, rulesAsked, tagBytes } from './product/request-run';
import { terms, termsDigest } from './product/route-request';
import { readTerms } from './product/route-terms';
import { symbolOf } from './product/request-squares';
import { day } from './product/posting-line';
import type { RequestInput } from './product/request-shape';

export const input = JSON.parse(exampleInput) as RequestInput;
export const uri = exampleRequest.uri;
export { PAYEE_SHORT, example, exampleAmount, exampleInput, exampleRequest, offer, taken };

export const PAYER_SHORT = 'acme-ltd::1220…1111';
export const symbol = symbolOf(uri);

/** The captured DevNet payment, in the page's words. */
export const captured = {
  ...settlement,
  on: day(settlement.recordTime),
  shown: settlement.amount.replace(/0+$/, ''),
  updateShort: `${settlement.updateId.slice(0, 10)}…${settlement.updateId.slice(-4)}`,
};

/** The request as an NFC tag holds it. */
export const tag = tagBytes(uri);

/** The payment the page follows, answered: in full, a day late, both conditions held. */
const asked = {
  payload: terms,
  digest: termsDigest,
  held: (terms.requirementDefs ?? []).map((r) => r.id),
};
export const live = JSON.stringify(asked);
export const weighed = weigh(asked, OPENING);
if (weighed.record.status.timing !== 'late' || weighed.answers.some((a) => a.standing === 'blank'))
  throw new Error('landing: the page says late and nothing else left open.');

/**
 * Acme's four open invoices, all for the same sum and all paid on one day. The
 * other three are made up around the one the page follows, with numbers its
 * books do not show; how late each payment came is the library's own answer.
 */
const OTHERS: Record<string, { due: string; lines: typeof example.lines }> = {
  'INV-0031': {
    due: '2026-08-03',
    lines: [
      { item: 'Shelf uprights, 2 m', qty: 50, price: '18.00' },
      { item: 'Shelf pins', qty: 500, price: '0.30' },
      { item: 'Freight', qty: 1, price: '200.00' },
    ],
  },
  'INV-0038': {
    due: '2026-08-17',
    lines: [
      { item: 'Floor plates, 60 mm', qty: 300, price: '2.50' },
      { item: 'Wood screws, 5 mm', qty: 2000, price: '0.15' },
      { item: 'Freight', qty: 1, price: '200.00' },
    ],
  },
  'INV-0053': {
    due: '2026-09-14',
    lines: [
      { item: 'Hinges, 90 mm', qty: 200, price: '3.75' },
      { item: 'Door handles', qty: 40, price: '7.50' },
      { item: 'Freight', qty: 1, price: '200.00' },
    ],
  },
};
export const fourPayments = Object.entries({
  ...OTHERS,
  [example.invoice]: { due: example.due, lines: example.lines },
})
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([number, { due, lines }]) => {
    const payload = { ...terms, reference: number, dueDate: due };
    const read = readTerms(payload);
    if (!read.ok) throw new Error(`landing: ${number} is refused (${read.message})`);
    const { answers } = weigh({ ...asked, payload, digest: read.digest }, OPENING);
    const of = (axis: string) => answers.find((a) => a.axis === axis)!;
    const rows = lines.map((l) => ({ ...l, sum: l.qty * Number(l.price) }));
    if (of('amount').value !== 'exact' || rows.reduce((n, r) => n + r.sum, 0) !== 1250)
      throw new Error(`landing: ${number} is not a bill for the same sum.`);
    return {
      number,
      due: day(due),
      late: of('timing').value === 'late',
      timing: of('timing').says,
      lines: rows.map((r) => ({ item: r.item, sum: grouped(r.sum.toFixed(2)) })),
    };
  });

/** The same payment as a line for the books, and the three files it is written in. */
export const books = draftOf(asked, OPENING, example.buyer);
export const HOME_COLUMNS: readonly PostingColumn[] = [
  { name: 'Invoice', from: 'reference' },
  { name: 'Paid on', from: 'settledOn' },
  { name: 'Amount', from: 'amount' },
  { name: 'Status', from: 'closureReadiness' },
];
export const files = SHAPES.map(({ id, says, file }) => {
  const wrote = fileOf(books, HOME_COLUMNS, id);
  if (!wrote.ok) throw new Error(`landing: the line for the books is refused (${wrote.why}).`);
  return { id, says, file, text: wrote.text };
});

export const rules = rulesAsked(input);
export const broken = breakPart(input, 'amount');

/* ------------------------------------------------------------- the calls */

const request = readLine(uri);
/** The call behind each part of the way, and what it gave back. */
export const calls = {
  ask: { call: 'encode(request)', gives: `${uri.slice(0, 24)}…` },
  check: { call: 'validate(request).valid', gives: String(request.valid) },
  match: { call: 'reconcile(…).status.timing', gives: `'${weighed.record.status.timing}'` },
};

/** The ways to pay the request allows, and what each asks for. */
export const options = (terms.options ?? []).map((o) => ({
  id: o.id,
  needs: (o.requirementRefs ?? []).map(
    (ref) => terms.requirementDefs?.find((r) => r.id === ref)?.description ?? ref,
  ),
}));

/* -------------------------------------------------------- the quickstart */

const RECIPIENT = `northwind-supply::1220${'0'.repeat(8)}…`;
const ADMIN = `${exampleRequest.instrument.admin.slice(0, 17)}…`;

export interface Sample {
  id: string;
  tab: string;
  file: string;
  code: string;
  returns: string;
}
export const samples: readonly Sample[] = [
  {
    id: 'create',
    tab: 'Create',
    file: 'request.ts',
    code: `import { encode } from '@payvol/core';

const uri = encode({
  version: '0.1',
  type: 'transfer',
  recipient: '${RECIPIENT}',
  instrument: '${ADMIN}/${exampleRequest.instrument.id}',
  amount: '${request.amount}',
  reference: '${request.reference}',
});`,
    returns: `'${uri.slice(0, 27)}…&reference=${request.reference}'`,
  },
  {
    id: 'read',
    tab: 'Read',
    file: 'read.ts',
    code: `import { decode } from '@payvol/core';

// The link, the QR and the tap all carry this one line.
const request = decode(uri);

if (request.type === 'transfer') {
  console.log(request.reference);
}`,
    returns: `'${request.reference}'`,
  },
  {
    id: 'check',
    tab: 'Check',
    file: 'check.ts',
    code: `import { validate } from '@payvol/core';

// Never pay what you have not checked.
const result = validate({ ...request, amount: '${broken.reads}' });

if (!result.valid) {
  console.log(result.code);
}`,
    returns: `'${broken.code}'`,
  },
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const TOKEN =
  /(\/\/[^\n]*)|('[^'\n]*')|\b(import|from|const|if|return|export|new)\b|\b(true|false|null)\b|([A-Za-z_$][\w$]*)(?=\()|([A-Za-z_$][\w$]*)(?=:)/g;
const NAMES = ['c', 's', 'k', 'b', 'f', 'p'] as const;

/** A sample as marked-up lines: comments, strings, words of the language, calls and keys. */
export function colour(code: string): string[] {
  let out = '';
  let at = 0;
  for (const m of code.matchAll(TOKEN)) {
    const kind = NAMES[m.slice(1).findIndex((g) => g !== undefined)];
    out += `${esc(code.slice(at, m.index))}<i class="t-${kind}">${esc(m[0])}</i>`;
    at = m.index + m[0].length;
  }
  return (out + esc(code.slice(at))).split('\n');
}

export { lineParts } from './product/line-parts';
