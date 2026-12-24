/* eslint-disable @typescript-eslint/no-unused-expressions */
/*
 * The Connect sample. Everything above the marker is what the reader already
 * has and is not rendered; everything below it is typechecked against the
 * package by `astro check`.
 */
import type {
  PayvolPayload,
  ReconciliationRecord,
  SettlementObservation,
} from '@payvol/core/draft02';
declare const payload: PayvolPayload;
declare const record: ReconciliationRecord;
declare const observations: SettlementObservation[];
// ---- sample ----
import { draftPosting, writePostings } from '@payvol/core/draft02';

const line = draftPosting({ payload, record, observations, paidBy: 'Acme Ltd' });

const file = writePostings([line], {
  as: 'csv',
  columns: [
    { name: 'Invoice', from: 'reference' },
    { name: 'Amount', from: 'amount' },
    { name: 'Account', value: '1400' },
  ],
});

file; // one header, one line for each payment
