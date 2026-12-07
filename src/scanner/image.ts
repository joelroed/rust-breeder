/** Minimal RGBA image, compatible with the browser's ImageData. */
export interface Img {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type TileColor = 'green' | 'red';

/**
 * Gene tile background colours. Measured from in-game captures:
 * green tiles sit around rgb(100,130,50), red around rgb(160,78,64).
 * Letters are near-white and dark gaps are low saturation, so neither matches.
 */
export function pixelClass(r: number, g: number, b: number): 0 | 1 | 2 {
  if (g >= 80 && g > r + 8 && g > b + 28) return 1; // green
  if (r >= 110 && r > g + 45 && r > b + 40) return 2; // red
  return 0;
}

export const luma = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;
