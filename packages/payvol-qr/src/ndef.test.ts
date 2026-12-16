import { describe, expect, it } from 'vitest';
import { PayvolError, decode, encode } from '@payvol/core';
import type { TransferPayvol } from '@payvol/core';

import { ndefUriRecord, parseNdefUriRecord } from './ndef';

/**
 * Worked example A.1 from NFCForum-TS-RTD_URI_1.0.pdf (Table 4): the URL
 * `http://www.nfc.com` as a short record. Byte sequence copied from the spec.
 */
const SPEC_EXAMPLE_A1 = new Uint8Array([
  0xd1, // SR=1, TNF=0x01, ME=1, MB=1
  0x01, // TYPE_LENGTH
  0x08, // PAYLOAD_LENGTH
  0x55, // "U"
  0x01, // identifier: http://www.
  0x6e,
  0x66,
  0x63,
  0x2e,
  0x63,
  0x6f,
  0x6d, // "nfc.com"
]);

const sample: TransferPayvol = {
  version: '0.1',
  type: 'transfer',
  recipient: 'p::1',
  instrument: 'i',
};

describe('ndefUriRecord (short record)', () => {
  it('produces the exact hand-derived byte layout for a minimal URI', () => {
    // encode(sample) = "canton:p%3A%3A1?instrument=i" (28 ASCII chars).
    const uri = encode(sample);
    expect(uri).toBe('canton:p%3A%3A1?instrument=i');
    const uriBytes = Array.from(uri, (c) => c.charCodeAt(0));
    const expected = new Uint8Array([
      0xd1, // MB|ME|SR|TNF=0x01
      0x01, // TYPE_LENGTH: "U" is 1 byte
      0x1d, // PAYLOAD_LENGTH: 1 identifier byte + 28 URI bytes = 29
      0x55, // "U"
      0x00, // identifier code: canton: has no abbreviation (RTD_URI Table 3)
      ...uriBytes,
    ]);
    expect(ndefUriRecord(sample)).toEqual(expected);
  });

  it('accepts a URI string input', () => {
    const uri = encode(sample);
    expect(ndefUriRecord(uri)).toEqual(ndefUriRecord(sample));
  });
});

describe('ndefUriRecord (normal record, payload > 255 bytes)', () => {
  const big: TransferPayvol = {
    ...sample,
    message: 'x'.repeat(300),
  };

  it('switches to the four-octet MSB-first payload length', () => {
    const record = ndefUriRecord(big);
    const uriLength = encode(big).length;
    const payloadLength = uriLength + 1;
    expect(record[0]).toBe(0xc1); // MB|ME|TNF=0x01, SR=0
    expect(record[1]).toBe(0x01);
    // 32-bit unsigned integer, MSB-first (NDEF spec 3.2.9)
    expect(record[2]).toBe(0x00);
    expect(record[3]).toBe(0x00);
    expect(record[4]).toBe((payloadLength >>> 8) & 0xff);
    expect(record[5]).toBe(payloadLength & 0xff);
    expect(record[6]).toBe(0x55);
    expect(record[7]).toBe(0x00);
    expect(record.length).toBe(7 + payloadLength);
  });

  it('round-trips through the parser', () => {
    expect(parseNdefUriRecord(ndefUriRecord(big))).toBe(encode(big));
  });
});

describe('parseNdefUriRecord', () => {
  it("decodes the spec's own worked example A.1 (abbreviated http://www.)", () => {
    expect(parseNdefUriRecord(SPEC_EXAMPLE_A1)).toBe('http://www.nfc.com');
  });

  it('round-trips a generated record back to the normalized URI', () => {
    const record = ndefUriRecord(sample);
    const uri = parseNdefUriRecord(record);
    expect(uri).toBe(encode(sample));
    expect(decode(uri)).toEqual(sample);
  });

  it('rejects a non-URI well-known record', () => {
    const bad = SPEC_EXAMPLE_A1.slice();
    bad[3] = 0x54; // "T" (Text RTD), not "U"
    expect(() => parseNdefUriRecord(bad)).toThrow(PayvolError);
  });

  it('rejects a truncated record', () => {
    expect(() => parseNdefUriRecord(SPEC_EXAMPLE_A1.subarray(0, 4))).toThrow(PayvolError);
  });

  it('rejects a payload length that overruns the message', () => {
    const bad = SPEC_EXAMPLE_A1.slice();
    bad[2] = 0xff;
    expect(() => parseNdefUriRecord(bad)).toThrow(PayvolError);
  });
});

describe('full NFC round-trip: URI in, URI out', () => {
  it('uri -> ndef bytes -> uri is the identity on normalized URIs', () => {
    const uri = encode(sample);
    expect(parseNdefUriRecord(ndefUriRecord(uri))).toBe(uri);
  });
});
