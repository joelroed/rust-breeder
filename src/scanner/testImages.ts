// Test helpers: load captures, paint another item name over the title, rescale.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import type { Img } from './image';

const dir = join(import.meta.dirname, '__fixtures__');
export const fixture = (name: string): Img => PNG.sync.read(readFileSync(join(dir, name)));

/** In game-red-berry-clone.png the title's capitals span x 15..215, y 29..47. */
const TITLE = { x: 15, y: 29, h: 19 };

/** Replace the title with `mask` (a white-on-black name from make-titles.py), drawn in the game's text colour. */
export function withTitle(base: Img, maskFile: string): Img {
  const img = { width: base.width, height: base.height, data: Uint8ClampedArray.from(base.data) };
  const W = img.width;
  // Paint over the old title by blending the rows just above and below it.
  const ya = TITLE.y - 5, yb = TITLE.y + TITLE.h + 5;
  for (let x = 5; x < W; x++) {
    for (let y = ya + 1; y < yb; y++) {
      const t = (y - ya) / (yb - ya);
      for (let c = 0; c < 3; c++) img.data[(y * W + x) * 4 + c] = (1 - t) * img.data[(ya * W + x) * 4 + c]! + t * img.data[(yb * W + x) * 4 + c]!;
    }
  }
  const m = PNG.sync.read(readFileSync(join(dir, 'titles', maskFile)));
  const ink = [232, 221, 212];
  const oy = TITLE.y + TITLE.h - m.height;
  for (let y = 0; y < m.height; y++) {
    for (let x = 0; x < m.width; x++) {
      const a = m.data[(y * m.width + x) * 4]! / 255;
      const p = ((oy + y) * W + TITLE.x + x) * 4;
      for (let c = 0; c < 3; c++) img.data[p + c] = (1 - a) * img.data[p + c]! + a * ink[c]!;
    }
  }
  return img;
}

/** Bilinear rescale, like a different resolution. */
export function scaled(src: Img, k: number): Img {
  const w = Math.round(src.width * k), h = Math.round(src.height * k);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1.001, Math.max(0, (x + 0.5) / k - 0.5));
      const sy = Math.min(src.height - 1.001, Math.max(0, (y + 0.5) / k - 0.5));
      const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
      for (let c = 0; c < 4; c++) {
        const g = (xx: number, yy: number) => src.data[(yy * src.width + xx) * 4 + c]!;
        data[(y * w + x) * 4 + c] = (g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx) * (1 - fy) + (g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx) * fy;
      }
    }
  }
  return { width: w, height: h, data };
}

/**
 * In game-inventory.png the selected slot spans x 101..190, y 6..95 and its
 * "x2" ends at x 185, y 89. Replace it with `mask` (white on black, from
 * make-titles.py), or with nothing for a single item.
 */
export function withCount(base: Img, maskFile: string | null): Img {
  const img = { width: base.width, height: base.height, data: Uint8ClampedArray.from(base.data) };
  const W = img.width;
  const blue = [38, 96, 142];
  for (let y = 66; y < 93; y++) for (let x = 150; x < 189; x++) for (let c = 0; c < 3; c++) img.data[(y * W + x) * 4 + c] = blue[c]!;
  if (!maskFile) return img;
  const m = PNG.sync.read(readFileSync(join(dir, 'counts', maskFile)));
  const ink = [157, 170, 190];
  const ox = 186 - m.width, oy = 90 - m.height;
  for (let y = 0; y < m.height; y++) {
    for (let x = 0; x < m.width; x++) {
      const a = m.data[(y * m.width + x) * 4]! / 255;
      const p = ((oy + y) * W + ox + x) * 4;
      for (let c = 0; c < 3; c++) img.data[p + c] = (1 - a) * img.data[p + c]! + a * ink[c]!;
    }
  }
  return img;
}
