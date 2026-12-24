import { decode, validate, PayvolError } from '@payvol/core';

/** Everything a screen needs, or the reason there is no screen. */
function open(scanned) {
  let request;
  try {
    request = decode(scanned);
  } catch (error) {
    if (error instanceof PayvolError) return { refuse: error.code };
    throw error;
  }
  const result = validate(request);
  if (!result.valid) return { refuse: result.code };
  if (request.type !== 'transfer') return { refuse: 'not a transfer' };
  if (result.warnings.length > 0) return { refuse: result.warnings[0].code };

  const cut = request.instrument.indexOf('/');
  return {
    pay: request.recipient,
    amount: request.amount ?? 'ask the payer',
    admin: request.instrument.slice(0, cut),
    asset: request.instrument.slice(cut + 1),
    memo: request.reference,
    signature: result.signatureVerified,
  };
}

const party = 'northwind-supply%3A%3A1220' + '0'.repeat(64);
const coin =
  'DSO%3A%3A1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a%2FAmulet';

const review = open(`canton:${party}?instrument=${coin}&amount=1250.00&reference=INV-0045`);
console.log(review.amount, review.asset, 'for', review.memo, '/ signature', review.signature);

console.log(open(`canton:${party}?instrument=${coin}&amount=1,250`));
console.log(open('canton:northwind-supply?instrument=Amulet&amount=1250.00'));
console.log(open('https://example.com/pay'));
