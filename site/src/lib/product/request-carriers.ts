/**
 * One line, on the three things that can carry it.
 *
 * The QR payload and the link are the line itself. An NFC tag stores the line
 * behind the few header bytes of its record. Each is produced by `@payvol/qr`
 * and compared here, so the page's "it is the same line" is checked for the
 * number a visitor types and not only for the example.
 */
import { decode } from '@payvol/core';
import { linkPayload, ndefUriRecord, parseNdefUriRecord, qrPayload } from '@payvol/qr';

export interface Carried {
  uri: string;
  /** The tag's bytes for the line, one pair of digits per character. */
  bytes: string[];
  /** The bytes the tag record puts in front of the line. */
  header: string[];
}

export function carriersOf(uri: string): Carried {
  const request = decode(uri);
  const record = ndefUriRecord(request);
  if (qrPayload(request) !== uri || linkPayload(request) !== uri)
    throw new Error('carriers: the QR payload or the link is not the line.');
  if (parseNdefUriRecord(record) !== uri)
    throw new Error('carriers: the tag record does not read back as the line.');
  const hex = [...record].map((b) => b.toString(16).padStart(2, '0'));
  const split = record.length - uri.length;
  return { uri, header: hex.slice(0, split), bytes: hex.slice(split) };
}
