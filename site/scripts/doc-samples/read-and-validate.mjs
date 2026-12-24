import { decode, validate } from '@payvol/core';

const scanned = 'canton:northwind-supply?instrument=Amulet&amount=1250.00&reference=INV-0045';

const request = decode(scanned);
console.log('asks for  ', request.amount, 'for', request.reference);

const result = validate(request);
console.log('valid     ', result.valid);
console.log('signature ', result.signatureVerified);
for (const warning of result.warnings) console.log('warning   ', warning.code);

// A request with a hole in it is refused by name, not by an exception.
const hole = validate({ version: '0.1', type: 'transfer', recipient: 'northwind-supply' });
console.log('no asset  ', hole.valid, hole.code);

// So is one whose deadline has passed.
const old = validate({ ...request, expiry: '2020-01-01T00:00:00Z' });
console.log('too late  ', old.valid, old.code);
