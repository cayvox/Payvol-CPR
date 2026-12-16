// One request, three carriers: QR text, a link, and an NFC NDEF record.
import { encode } from '@payvol/core';
import {
  qrPayload,
  linkPayload,
  normalizeToUri,
  ndefUriRecord,
  parseNdefUriRecord,
} from '@payvol/qr';

const request = {
  version: '0.1',
  type: 'transfer',
  recipient: 'payee::1220aabbcc',
  instrument: 'DSO::1220be58/Amulet',
  amount: '1.00',
};

const uri = encode(request);
console.log('uri          ', uri);
console.log('qr payload   ', qrPayload(request) === uri, '(the same string; QR carries the URI)');
console.log('web link     ', linkPayload(request, { scheme: 'web+canton' }).slice(0, 24), '…');
console.log(
  'normalised   ',
  normalizeToUri(linkPayload(request, { scheme: 'web+canton' })) === uri,
);

const record = ndefUriRecord(request);
console.log('ndef bytes   ', record.length);
console.log('ndef header  ', '0x' + record[0].toString(16));
console.log('ndef reads   ', parseNdefUriRecord(record) === uri);

// The reader refuses what no writer produces.
try {
  parseNdefUriRecord(new Uint8Array([...record, 0x00]));
} catch (error) {
  console.log('trailing byte', error.code, '-', error.message.slice(0, 44));
}
