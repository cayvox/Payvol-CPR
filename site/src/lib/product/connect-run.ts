/**
 * Connect, run on the site's one payment: the line `draftPosting()` makes of it,
 * and the file `writePostings()` writes in whatever columns the reader names.
 *
 * Pure, like `reconcile-run.ts`: the page passes the line it was built with, and
 * the browser only writes it again in other columns.
 */
import { PayvolError } from '@payvol/core';
import {
  draftPosting,
  writePostings,
  type PostingColumn,
  type PostingDraft,
  type PostingField,
  type PostingFormat,
} from '@payvol/core/draft02';
import { seenOf, weigh, type Asked, type Paid } from './reconcile-run';

export type { PostingColumn, PostingDraft, PostingField };

/** The line for one payment, drafted by the library from the three it joins. */
export function draftOf(asked: Asked, paid: Paid, paidBy: string): PostingDraft {
  return draftPosting({
    payload: asked.payload,
    record: weigh(asked, paid).record,
    observations: seenOf(asked, paid),
    paidBy,
  });
}

/** The three files the page can show, by what a finance team calls them. */
export const SHAPES = [
  { id: 'csv', says: 'CSV', file: 'payments.csv', format: { as: 'csv' } },
  {
    id: 'semi',
    says: 'CSV, decimal comma',
    file: 'payments.csv',
    format: { as: 'csv', delimiter: ';', decimalMark: ',' },
  },
  { id: 'json', says: 'JSON', file: 'payments.json', format: { as: 'json' } },
] as const satisfies readonly {
  id: string;
  says: string;
  file: string;
  format: Omit<PostingFormat, 'columns'>;
}[];
export type ShapeId = (typeof SHAPES)[number]['id'];
export const shapeOf = (id: string) => SHAPES.find((s) => s.id === id) ?? SHAPES[0];

export type Wrote = { ok: true; text: string } | { ok: false; why: string };

/** The file in one shape, or the library's own reason for refusing to write it. */
export function fileOf(draft: PostingDraft, columns: readonly PostingColumn[], id: string): Wrote {
  try {
    return { ok: true, text: writePostings([draft], { ...shapeOf(id).format, columns }) };
  } catch (error) {
    if (!(error instanceof PayvolError)) throw error;
    return { ok: false, why: error.message };
  }
}
