import { encode } from '@payvol/core';
import { linkPayload, qrPayload } from '@payvol/qr';

// What your billing system already knows about INV-0045.
const invoice = {
  number: 'INV-0045',
  total: '1250.00',
  due: '2026-08-31',
  from: 'Northwind Supply',
};
const party = 'northwind-supply::1220' + '0'.repeat(64);
const coin = 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a/Amulet';

const request = {
  version: '0.1',
  type: 'transfer',
  recipient: party,
  instrument: coin,
  amount: invoice.total,
  reference: invoice.number,
  dueDate: invoice.due,
  label: invoice.from,
};

const uri = encode(request);
console.log('the line    ', uri.length, 'characters');
console.log('the QR code ', qrPayload(request) === uri ? 'draws the same line' : 'differs');
console.log('the button  ', linkPayload(request, { scheme: 'web+canton' }).slice(0, 34), '…');
