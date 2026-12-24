/**
 * The three internal files of `qrcode` 1.5.4 that `request-squares.ts` reads.
 * The package publishes no types for them. It is pinned to that exact version,
 * and the squares are proved by reading the string back out of the symbol.
 */
declare module 'qrcode/lib/core/error-correction-code.js' {
  import type { ErrorCorrectionLevel } from 'qrcode';
  const ec: {
    getBlocksCount(version: number, level: ErrorCorrectionLevel): number;
    getTotalCodewordsCount(version: number, level: ErrorCorrectionLevel): number;
  };
  export default ec;
}
declare module 'qrcode/lib/core/utils.js' {
  const utils: { getSymbolTotalCodewords(version: number): number };
  export default utils;
}
declare module 'qrcode/lib/core/mask-pattern.js' {
  interface Maskable {
    size: number;
    isReserved(row: number, col: number): number;
    xor(row: number, col: number, value: boolean): void;
  }
  const mask: { applyMask(pattern: number, data: Maskable): void };
  export default mask;
}
