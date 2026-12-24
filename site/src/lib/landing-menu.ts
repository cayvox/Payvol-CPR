/**
 * What the scenes in the menus show, computed at build.
 *
 * Each scene is one moment of a payment. The modules follow the site's one
 * invoice; the situations use small invented payments of their own, and each of
 * those is run through `validate()` and `encode()` here, so a scene can never
 * show a request the library would refuse.
 */
import QRCode from 'qrcode';
import {
  captured,
  colour,
  example,
  exampleRequest,
  input,
  samples,
  tag,
  uri,
} from './landing-page';
import { runRequest } from './product/request-run';
import { REASON_CODES } from './product/reason-codes';
import { sampleFor } from './product/samples';
import { MODULES, installLine, versionsFor } from './product/modules';

/** The dark squares of a line's code, a run to a row. */
function squares(line: string): { size: number; d: string } {
  const { size, data } = QRCode.create(line, { errorCorrectionLevel: 'M' }).modules;
  let d = '';
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!data[y * size + x]) continue;
      let run = 1;
      while (x + run < size && data[y * size + x + run]) run++;
      d += `M${x} ${y}h${run}v1h-${run}z`;
      x += run;
    }
  return { size, d };
}

function made(
  amount: string,
  reference: string,
): { line: string; amount: string; reference: string } {
  const out = runRequest({ ...input, amount, reference });
  if (!out.ok) throw new Error(`menu: ${reference} is refused with ${out.code}.`);
  return { line: out.artifact.uri, amount, reference: out.artifact.reference };
}

export const invoiceQr = squares(uri);
export const counter = made('4.80', 'ORDER-118');
export const counterQr = squares(counter.line);
export const internal = made('250000.00', 'TREASURY-0917');
export const job = made('2.40', 'JOB-7781');
export const nodeBills = ['07', '08', '09'].map((m) => made('900.00', `NODE-2026-${m}`));
export const payouts = [
  ['312.50', 'PAYOUT-301'],
  ['84.00', 'PAYOUT-302'],
  ['1090.00', 'PAYOUT-303'],
  ['47.25', 'PAYOUT-304'],
].map(([a, r]) => made(a!, r!));

export const lines = example.lines.map((l) => ({
  ...l,
  sum: (l.qty * Number(l.price)).toFixed(2),
}));
if (lines.reduce((n, l) => n + Number(l.sum), 0) !== Number(example.total))
  throw new Error('menu: the invoice does not add up.');

const party = (p: string) => p.replace(/^(.*::\w{4})\w+(\w{4})$/, '$1…$2');
/** The request read field by field, with what is checked about each. */
export const fields = [
  { key: 'canton:', value: party(exampleRequest.payee), says: 'A full party id' },
  {
    key: 'instrument=',
    value: `${party(exampleRequest.instrument.admin)}/${exampleRequest.instrument.id}`,
    says: 'Names its registry',
  },
  { key: 'amount=', value: exampleRequest.amount ?? '', says: 'An exact decimal' },
  { key: 'reference=', value: exampleRequest.reference ?? '', says: '' },
];

export const install = { line: installLine(MODULES) ?? '', version: versionsFor(MODULES) ?? '' };
/** From the call on: the import above it says nothing about what the page is for. */
const observe = sampleFor('observe').split('\n');
const call = observe.findIndex((l) => l.startsWith('const offer'));
export const code = {
  first: colour(samples[0]!.code),
  observe: colour(observe.slice(call, call + 12).join('\n')),
  observeFrom: call,
};
export const carriers = [
  { call: 'qrPayload(request)', gives: `${uri.slice(0, 58)}…` },
  { call: 'linkPayload(request)', gives: `${uri.slice(0, 58)}…` },
  { call: 'ndefUriRecord(request)', gives: `${tag.slice(0, 18).join(' ')} …` },
];
const SHOWN = ['BAD_AMOUNT', 'EXPIRED', 'UNKNOWN_VERSION', 'MISSING_RECIPIENT', 'INPUT_TOO_LARGE'];
export const codes = SHOWN.map((c) => {
  const found = REASON_CODES.find((r) => r.code === c);
  if (!found) throw new Error(`menu: no reason code "${c}".`);
  return found;
});
export { captured, example, tag, uri };
