/**
 * Mark generated QR markup as decorative.
 *
 * Every QR on this page sits in a holder that carries `role="img"` and a label
 * naming the request it encodes. Without this, the generated `<svg>` inside
 * that holder is exposed as a SECOND image node with no name, so a screen
 * reader announces each QR twice: once with its label, once as "image".
 *
 * The holder is the accessible object; the markup inside it is paint.
 */
export function decorative(svg: string): string {
  return svg.replace('<svg', '<svg aria-hidden="true" focusable="false"');
}
