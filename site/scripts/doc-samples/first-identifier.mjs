import { decode, encode, sha256, toCanonical } from '@payvol/core';

const uri = encode({
  version: '0.1',
  type: 'transfer',
  recipient:
    'northwind-supply::12200000000000000000000000000000000000000000000000000000000000000000',
  instrument: 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a/Amulet',
  amount: '1250.00',
  reference: 'INV-0045',
});

// The same fields always give the same bytes, and the same bytes the same name.
const request = decode(uri);
console.log('INV-0045 ', sha256(toCanonical(request)));

// One character of one field, and it is a different request.
const other = { ...request, reference: 'INV-0046' };
console.log('INV-0046 ', sha256(toCanonical(other)));
