// Everything the four packages give you, from a clean install.
import { encode, decode, validate, toCanonical, sha256 } from '@payvol/core';
import { qrPayload, ndefUriRecord, parseNdefUriRecord } from '@payvol/qr';
import { runBundledVectors, loadAllVectors } from '@payvol/conformance/node';
import { formatSummary } from '@payvol/conformance';

const request = {
  version: '0.1',
  type: 'transfer',
  recipient: 'payee::1220aabbcc',
  instrument: 'DSO::1220be58/Amulet',
  amount: '12.50',
  reference: 'INV-2026-0042',
};

const uri = encode(request);
console.log('uri        ', uri);
console.log('round trip ', decode(uri).reference === request.reference);
console.log('valid      ', validate(request).valid);
console.log('digest     ', sha256(toCanonical(request)).slice(0, 32), '…');
console.log('qr payload ', qrPayload(request) === uri);
console.log('ndef round ', parseNdefUriRecord(ndefUriRecord(request)) === uri);
console.log('vectors    ', loadAllVectors().length);
console.log(formatSummary(runBundledVectors()).split('\n').pop());
