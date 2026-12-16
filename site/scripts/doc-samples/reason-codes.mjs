// Every reason code the packages can return, and one input that triggers it.
import { decode, validate, encode, PayvolReasonCode } from '@payvol/core';

const base = {
  version: '0.1',
  type: 'transfer',
  recipient: 'payee::1220aabbcc',
  instrument: 'DSO::1220be58/Amulet',
};
const show = (label, run) => {
  try {
    const r = run();
    console.log(label.padEnd(26), r && r.valid === false ? r.code : 'accepted');
  } catch (error) {
    console.log(label.padEnd(26), error.code ?? error.constructor.name);
  }
};

console.log('codes in the package:', Object.keys(PayvolReasonCode).length);
show('no recipient', () => validate({ ...base, recipient: undefined }));
show('no instrument', () => validate({ ...base, instrument: undefined }));
show('bad amount', () => validate({ ...base, amount: '12.5.0' }));
show('hour 24 is not a time', () => validate({ ...base, expiry: '2027-01-01T24:00:00Z' }));
show('url without a host', () =>
  validate({ version: '0.1', type: 'transaction', url: 'https://' }),
);
show('unknown type', () => validate({ ...base, type: 'refund' }));
show('bad uri grammar', () => decode('canton:'));
show('over the transport bound', () => encode({ ...base, message: '漢'.repeat(1000) }));
