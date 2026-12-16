// Reading a request someone sent you, and what the verdict does and does not say.
import { decode, validate } from '@payvol/core';

const uri =
  'canton:payee%3A%3A1220aabbcc?instrument=DSO%3A%3A1220be58%2FAmulet&amount=12.50&reference=INV-2026-0042';

const request = decode(uri);
console.log('recipient  ', request.recipient);
console.log('amount     ', request.amount);

const result = validate(request);
console.log('valid      ', result.valid);
if (result.valid) {
  console.log('signature  ', result.signatureVerified);
  console.log('warnings   ', result.warnings.length);
  for (const w of result.warnings) console.log('  -', w.code, w.message);
}

// A request that is structurally wrong is refused by name, not by exception.
const bad = validate({ version: '0.1', type: 'transfer', recipient: 'payee::1220aabbcc' });
console.log('missing    ', bad.valid, bad.valid ? '' : bad.code);

// And one whose deadline has passed.
const expired = validate({ ...request, expiry: '2020-01-01T00:00:00Z' });
console.log('expired    ', expired.valid, expired.valid ? '' : expired.code);
