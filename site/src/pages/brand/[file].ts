/** The files the brand page hands out that are not SVG: one folder, and a PNG of each logo. */
import type { APIRoute } from 'astro';
import { folder, logoFiles, pngBytes, zipOf } from '../../lib/product/brand-kit';

const ZIP = 'payvol-logos.zip';

export const getStaticPaths = () =>
  [ZIP, ...logoFiles().map((f) => f.png)].map((file) => ({ params: { file } }));

export const GET: APIRoute = ({ params }) => {
  const bytes = params.file === ZIP ? zipOf(folder()) : pngBytes(params.file!);
  return new Response(new Uint8Array(bytes));
};
