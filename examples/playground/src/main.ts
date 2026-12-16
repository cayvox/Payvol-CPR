/**
 * Payvol playground (ADR-0012 layer 1): fully client-side. Runs the built
 * `@payvol/core` and `@payvol/qr` ESM bundles in the browser; no backend, no
 * keys, no network calls beyond static assets.
 */

import { decode, sha256, toCanonical, validate } from '@payvol/core';
import type { Payvol, TransferPayvol } from '@payvol/core';
import { qrPayload } from '@payvol/qr';
import QRCode from 'qrcode';
// Build-time import of the Q4 capture fixture: the ONLY source of real
// instrument identities on this page (hard rule: values never hand-typed).
import ccFixture from '../../../packages/payvol-conformance/fixtures/registry-devnet-scan-cc.json';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (node === null) throw new Error(`missing element #${id}`);
  return node as T;
}

const fields = [
  'recipient',
  'instrument',
  'amount',
  'reason',
  'reference',
  'expiry',
  'dueDate',
  'label',
  'message',
] as const;

type FieldName = (typeof fields)[number];

const inputs = Object.fromEntries(
  fields.map((name) => [name, el<HTMLInputElement>(`f-${name}`)]),
) as Record<FieldName, HTMLInputElement>;

const createStatus = el<HTMLDivElement>('create-status');
const outUri = el<HTMLPreElement>('out-uri');
const outCanonical = el<HTMLPreElement>('out-canonical');
const outSha = el<HTMLPreElement>('out-sha256');
const outQr = el<HTMLCanvasElement>('out-qr');
const copyButton = el<HTMLButtonElement>('copy-uri');

const decodeInput = el<HTMLTextAreaElement>('decode-input');
const decodeStatus = el<HTMLDivElement>('decode-status');
const decodeOutput = el<HTMLPreElement>('decode-output');

function buildObject(): TransferPayvol {
  const request: TransferPayvol = {
    version: '0.1',
    type: 'transfer',
    recipient: inputs.recipient.value.trim(),
    instrument: inputs.instrument.value.trim(),
  };
  for (const name of fields) {
    if (name === 'recipient' || name === 'instrument') continue;
    const value = inputs[name].value.trim();
    if (value !== '') request[name] = value;
  }
  return request;
}

function setStatus(node: HTMLDivElement, kind: 'ok' | 'error' | 'empty', text: string): void {
  node.dataset.kind = kind;
  node.textContent = text;
}

function clearOutputs(): void {
  outUri.textContent = '';
  outCanonical.textContent = '';
  outSha.textContent = '';
  const context = outQr.getContext('2d');
  if (context !== null) context.clearRect(0, 0, outQr.width, outQr.height);
  outQr.width = 0;
  outQr.height = 0;
}

function refreshCreate(): void {
  const request = buildObject();
  if (request.recipient === '' && request.instrument === '') {
    setStatus(createStatus, 'empty', 'Fill in recipient and instrument to build a request.');
    clearOutputs();
    return;
  }
  // Validate first: form input is untrusted input like any other (SPEC 10).
  const result = validate(request);
  if (!result.valid) {
    setStatus(createStatus, 'error', `Invalid: ${result.code}. ${result.message}`);
    clearOutputs();
    return;
  }
  const uri = qrPayload(result.payvol);
  const canonical = toCanonical(result.payvol);
  setStatus(createStatus, 'ok', 'Valid request.');
  outUri.textContent = uri;
  outCanonical.textContent = canonical;
  outSha.textContent = sha256(canonical);
  QRCode.toCanvas(outQr, uri, { margin: 1, scale: 4 }).catch((error: unknown) => {
    setStatus(createStatus, 'error', `QR rendering failed: ${String(error)}`);
  });
}

function refreshDecode(): void {
  const raw = decodeInput.value.trim();
  if (raw === '') {
    setStatus(decodeStatus, 'empty', 'Paste a URI or JSON above.');
    decodeOutput.textContent = '';
    return;
  }
  // validate() accepts both a URI string and an object; parse JSON ourselves
  // first so a JSON paste is handled as the object form.
  let subject: unknown = raw;
  if (raw.startsWith('{')) {
    try {
      subject = JSON.parse(raw);
    } catch {
      setStatus(decodeStatus, 'error', 'Invalid: not parseable as JSON.');
      decodeOutput.textContent = '';
      return;
    }
  }
  const result = validate(subject);
  if (!result.valid) {
    setStatus(decodeStatus, 'error', `Invalid: ${result.code}. ${result.message}`);
    // Still show the structural parse when the URI at least decodes.
    if (typeof subject === 'string') {
      try {
        const parsed: Payvol = decode(subject);
        decodeOutput.textContent = JSON.stringify(parsed, null, 2);
        return;
      } catch {
        decodeOutput.textContent = '';
        return;
      }
    }
    decodeOutput.textContent = '';
    return;
  }
  setStatus(decodeStatus, 'ok', 'Valid Payvol artifact.');
  decodeOutput.textContent = JSON.stringify(result.payvol, null, 2);
}

for (const input of Object.values(inputs)) {
  input.addEventListener('input', refreshCreate);
}
decodeInput.addEventListener('input', refreshDecode);

const fillDevnetCc = document.getElementById('fill-devnet-cc');
if (fillDevnetCc) {
  fillDevnetCc.addEventListener('click', () => {
    const admin = ccFixture.responses.info.adminId;
    const id = ccFixture.responses.instruments.instruments[0]?.id ?? '';
    inputs.instrument.value = `${admin}/${id}`;
    refreshCreate();
  });
}

copyButton.addEventListener('click', () => {
  const uri = outUri.textContent ?? '';
  if (uri === '') return;
  navigator.clipboard.writeText(uri).then(
    () => setStatus(createStatus, 'ok', 'URI copied to clipboard.'),
    () => setStatus(createStatus, 'error', 'Copy failed (clipboard permission).'),
  );
});

refreshCreate();
refreshDecode();
