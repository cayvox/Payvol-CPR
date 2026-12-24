/*
 * The Request sample. Everything above the marker is what the reader already
 * has and is not rendered; everything below it is the sample, typechecked
 * against the packages by `astro check` like any other source file.
 */
declare const payee: string;
declare const asset: string;
// ---- sample ----
import { encode } from '@payvol/core';
import { qrPayload } from '@payvol/qr';

const request = {
  version: '0.1',
  type: 'transfer',
  // the party that is paid
  recipient: payee,
  // registry and token: 'admin/id'
  instrument: asset,
  amount: '1250.00',
  reference: 'INV-0045',
} as const;

// the canton: line, for a link
encode(request);
// the same line, for a QR library
qrPayload(request);
