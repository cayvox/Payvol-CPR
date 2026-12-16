/**
 * NFC payload: a single-record NDEF message carrying a Payvol URI.
 *
 * Byte layout verified against the NFC Forum specifications (primary source,
 * read 2026-07-29 from the mirror `haldean/ndef@abe18c8:docs/`):
 *
 * - `NFCForum-TS-NDEF_1.0.pdf` §3.2: record header bit layout
 *   `MB ME CF SR IL TNF`; TNF `0x01` = NFC Forum well-known type (Table 1);
 *   SR=1 makes PAYLOAD_LENGTH a single octet (0..255); SR=0 makes it four
 *   octets, a 32-bit unsigned integer transmitted MSB-first (§3.2.9); IL=0
 *   omits ID_LENGTH and ID.
 * - `NFCForum-TS-RTD_URI_1.0.pdf` §3.2: the URI well-known type is `"U"`
 *   (`0x55`); the payload is one URI identifier code byte followed by the
 *   UTF-8 URI field (Table 2). `canton:` has no entry in the abbreviation
 *   table (Table 3), so the identifier code is `0x00` ("No prepending is
 *   done, and the URI field contains the unabridged URI"), which the spec
 *   permits regardless. Any URI character in 0..31 is an error (§3.2.3).
 *
 * The generated message is a single record with MB=1 and ME=1 (the sole
 * record of the message), matching the worked examples in RTD_URI Appendix A.
 *
 * @packageDocumentation
 */

import { PayvolError } from '@payvol/core';
import type { Payvol } from '@payvol/core';

import { normalizeToUri } from './payloads';

/** NDEF header flag bits (NFCForum-TS-NDEF_1.0.pdf §3.2.1-3.2.5). */
const FLAG_MB = 0x80;
const FLAG_ME = 0x40;
const FLAG_SR = 0x10;
/** TNF 0x01: NFC Forum well-known type (NFCForum-TS-NDEF_1.0.pdf Table 1). */
const TNF_WELL_KNOWN = 0x01;
/** The URI record well-known type "U" (NFCForum-TS-RTD_URI_1.0.pdf §3.2.1). */
const TYPE_U = 0x55;

/**
 * URI identifier code abbreviation table
 * (NFCForum-TS-RTD_URI_1.0.pdf Table 3; 0x24..0xFF are RFU and, per the
 * spec, treated as 0x00 "no prepending" when read).
 */
export const NDEF_URI_PREFIXES: readonly string[] = [
  '',
  'http://www.',
  'https://www.',
  'http://',
  'https://',
  'tel:',
  'mailto:',
  'ftp://anonymous:anonymous@',
  'ftp://ftp.',
  'ftps://',
  'sftp://',
  'smb://',
  'nfs://',
  'ftp://',
  'dav://',
  'news:',
  'telnet://',
  'imap:',
  'rtsp://',
  'urn:',
  'pop:',
  'sip:',
  'sips:',
  'tftp:',
  'btspp://',
  'btl2cap://',
  'btgoep://',
  'tcpobex://',
  'irdaobex://',
  'file://',
  'urn:epc:id:',
  'urn:epc:tag:',
  'urn:epc:pat:',
  'urn:epc:raw:',
  'urn:epc:',
  'urn:nfc:',
];

/**
 * Encode a Payvol request as a complete single-record NDEF message
 * (the byte payload to write to an NFC tag).
 *
 * `canton:` is not in the NDEF abbreviation table, so the URI identifier code
 * is `0x00` and the full normalized URI travels in the URI field. A short
 * record (SR=1) is produced when the payload fits in 255 bytes; otherwise a
 * normal record with a four-octet MSB-first payload length is produced, per
 * the NDEF spec. Both layouts MUST be accepted by NDEF parsers.
 */
export function ndefUriRecord(input: Payvol | string): Uint8Array {
  const uri = normalizeToUri(input);
  const uriBytes = new TextEncoder().encode(uri);
  for (const byte of uriBytes) {
    /*
     * THE SAME SET THE PARSER BELOW REFUSES (A09).
     *
     * RTD_URI §3.2.3 makes 0..31 an error, and RFC 3986 §2 admits no control
     * character in a URI unescaped, which is why the parser also refuses 0x7f.
     * This loop checked only `<= 31`, so a URI carrying a DEL was WRITTEN into
     * a record that this package's own parser then rejected as MALFORMED: a
     * tag we produced and could not read. `encode()` refuses both now, so
     * well-formed input cannot reach this; the check exists for the caller who
     * hands us a URI string directly, and it has to be the same set.
     */
    if (byte <= 0x1f || byte === 0x7f) {
      throw new PayvolError('MALFORMED', 'URI contains a control character (NDEF RTD_URI 3.2.3)');
    }
  }
  const payloadLength = 1 + uriBytes.length; // identifier code byte + URI field

  if (payloadLength <= 255) {
    // Short record: header, TYPE_LENGTH, PAYLOAD_LENGTH (1 octet), TYPE, payload.
    const record = new Uint8Array(4 + payloadLength);
    record[0] = FLAG_MB | FLAG_ME | FLAG_SR | TNF_WELL_KNOWN; // 0xD1
    record[1] = 0x01; // TYPE_LENGTH: "U" is one byte
    record[2] = payloadLength;
    record[3] = TYPE_U;
    record[4] = 0x00; // URI identifier code: no abbreviation
    record.set(uriBytes, 5);
    return record;
  }

  // Normal record: PAYLOAD_LENGTH is four octets, MSB-first (NDEF §3.2.9).
  const record = new Uint8Array(7 + payloadLength);
  record[0] = FLAG_MB | FLAG_ME | TNF_WELL_KNOWN; // 0xC1
  record[1] = 0x01;
  record[2] = (payloadLength >>> 24) & 0xff;
  record[3] = (payloadLength >>> 16) & 0xff;
  record[4] = (payloadLength >>> 8) & 0xff;
  record[5] = payloadLength & 0xff;
  record[6] = TYPE_U;
  record[7] = 0x00;
  record.set(uriBytes, 8);
  return record;
}

/**
 * Parse a single-record NDEF URI message back to its URI string.
 *
 * Accepts both the short and the normal record layout (parsers MUST accept
 * both, NDEF §3.2.4) and applies the URI identifier code abbreviation table.
 * Throws `PayvolError('MALFORMED', …)` on anything that is not a well-formed
 * single URI record. This is the inverse of {@link ndefUriRecord} and also
 * reads records produced by other writers (e.g. an abbreviated `https://`
 * URI), which is why the full abbreviation table is implemented.
 */
export function parseNdefUriRecord(bytes: Uint8Array): string {
  const fail = (message: string): never => {
    throw new PayvolError('MALFORMED', `NDEF: ${message}`);
  };
  if (bytes.length < 5) fail('too short for a URI record');
  const header = bytes[0]!;
  const tnf = header & 0x07;
  const shortRecord = (header & FLAG_SR) !== 0;
  const idLengthPresent = (header & 0x08) !== 0;
  const chunked = (header & 0x20) !== 0;
  if (tnf !== TNF_WELL_KNOWN) fail(`unsupported TNF 0x0${tnf.toString(16)}`);
  if (chunked) fail('chunked records are not supported');
  /*
   * A SINGLE-RECORD MESSAGE SAYS SO IN ITS FLAGS (audit F06).
   *
   * MB marks the first record of a message and ME the last, so the only record
   * of a one-record message carries both. Neither was checked, so a record that
   * announces itself as the middle of a longer message was read as though it
   * were the whole thing. `ndefUriRecord` has always written `MB | ME`; this is
   * the reader catching up with what the writer promises.
   */
  if ((header & FLAG_MB) === 0) fail('record does not begin a message (MB unset)');
  if ((header & FLAG_ME) === 0) fail('record does not end a message (ME unset)');
  const typeLength = bytes[1]!;
  if (typeLength !== 0x01) fail(`unexpected TYPE_LENGTH ${typeLength}`);

  let offset = 2;
  let payloadLength: number;
  if (shortRecord) {
    payloadLength = bytes[offset]!;
    offset += 1;
  } else {
    if (bytes.length < 8) fail('too short for a normal-record header');
    payloadLength =
      bytes[offset]! * 0x1000000 +
      bytes[offset + 1]! * 0x10000 +
      bytes[offset + 2]! * 0x100 +
      bytes[offset + 3]!;
    offset += 4;
  }
  if (idLengthPresent) offset += 1; // skip ID_LENGTH (ID field handled below)

  if (bytes[offset] !== TYPE_U) fail('not a URI ("U") record');
  offset += 1;
  if (idLengthPresent) {
    const idLength = bytes[offset - 2]!;
    offset += idLength;
  }
  if (payloadLength < 1) fail('empty URI payload');
  if (offset + payloadLength > bytes.length) fail('payload length exceeds message size');
  /*
   * NOTHING MAY FOLLOW THE RECORD (audit F06). Only the "runs past the end"
   * direction was checked, so trailing bytes were silently ignored. A message
   * this function claims to have parsed is one it has accounted for entirely;
   * anything after the payload is either a second record, which contradicts ME,
   * or data no writer we know produces.
   */
  if (offset + payloadLength !== bytes.length) {
    fail(`${bytes.length - offset - payloadLength} trailing byte(s) after the record`);
  }

  const identifierCode = bytes[offset]!;
  // RFU codes (0x24..0xFF) are treated as "no prepending" per RTD_URI §3.2.2.
  const prefix = NDEF_URI_PREFIXES[identifierCode] ?? '';
  /*
   * A DECODE FAILURE IS OURS TO NAME (audit F06). `TextDecoder` in fatal mode
   * throws a native `TypeError` whose `code` is
   * `ERR_ENCODING_INVALID_ENCODED_DATA`. Every other refusal in this parser is
   * a `PayvolError('MALFORMED', …)`, so a consumer branching on our error
   * contract missed exactly the case where the tag's bytes were corrupt.
   */
  let uriField: string;
  try {
    uriField = new TextDecoder('utf-8', { fatal: true }).decode(
      bytes.subarray(offset + 1, offset + payloadLength),
    );
  } catch {
    return fail('URI payload is not valid UTF-8');
  }
  /*
   * URI CHARACTERS, NOT ARBITRARY TEXT (audit F06). A NUL or other C0 control
   * inside the URI was accepted and handed back. RFC 3986 admits none of them
   * unescaped, no writer emits one, and a control character surviving into a
   * string an application may log, display or re-encode is the kind of input
   * this parser exists to stop.
   */
  const control = [...uriField].findIndex((ch) => {
    const code = ch.codePointAt(0)!;
    return code <= 0x1f || code === 0x7f;
  });
  if (control !== -1) {
    fail(`URI contains a control character at index ${control}`);
  }
  return prefix + uriField;
}
