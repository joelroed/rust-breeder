import { luma, type Img, type Rect, type TileColor } from './image';

export const GRID_W = 6;
export const GRID_H = 8;
const ASPECT_WEIGHT = 1.5;

export interface Template {
  letter: string;
  /** 'real' = cut from an in-game capture, 'font' = rendered. */
  src: 'real' | 'font';
  f: number[];
}

/**
 * Describe the letter inside a tile as a small density grid plus its aspect
 * ratio. The letter is the bright, near-white part of the tile; the threshold
 * adapts to the tile's own brightness so blur and scaling don't matter much.
 */
export function letterFeatures(img: Img, rect: Rect): number[] | null {
  const inset = 0.08;
  const x0 = Math.max(0, Math.floor(rect.x + rect.w * inset));
  const y0 = Math.max(0, Math.floor(rect.y + rect.h * inset));
  const x1 = Math.min(img.width, Math.ceil(rect.x + rect.w * (1 - inset)));
  const y1 = Math.min(img.height, Math.ceil(rect.y + rect.h * (1 - inset)));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 4 || h < 4) return null;

  const L = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y0 + y) * img.width + (x0 + x)) * 4;
      L[y * w + x] = luma(img.data[p] as number, img.data[p + 1] as number, img.data[p + 2] as number);
    }
  }
  const sorted = Float32Array.from(L).sort();
  const bg = sorted[Math.floor(sorted.length * 0.35)] as number;
  const hi = sorted[Math.floor(sorted.length * 0.97)] as number;
  if (hi - bg < 35) return null;
  const thr = (bg + hi) / 2;

  let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if ((L[y * w + x] as number) >= thr) {
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
  }
  if (bx1 < 0) return null;
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  if (bh < 3) return null;

  // Soft coverage: how far above the threshold each pixel is, in 0..1.
  const cells = new Float32Array(GRID_W * GRID_H);
  const area = new Float32Array(GRID_W * GRID_H);
  for (let y = by0; y <= by1; y++) {
    const cy = Math.min(GRID_H - 1, Math.floor(((y - by0 + 0.5) / bh) * GRID_H));
    for (let x = bx0; x <= bx1; x++) {
      const cx = Math.min(GRID_W - 1, Math.floor(((x - bx0 + 0.5) / bw) * GRID_W));
      const v = Math.max(0, Math.min(1, ((L[y * w + x] as number) - bg) / (hi - bg)));
      const c = cy * GRID_W + cx;
      cells[c] = (cells[c] as number) + v;
      area[c] = (area[c] as number) + 1;
    }
  }
  const f: number[] = [];
  for (let i = 0; i < cells.length; i++) f.push((area[i] as number) > 0 ? (cells[i] as number) / (area[i] as number) : 0);
  f.push((bw / bh) * ASPECT_WEIGHT);
  return f;
}

export interface LetterGuess {
  letter: string;
  /** 0..1, how clearly the best match beat the runner-up. */
  confidence: number;
}

const CANDIDATES: Record<TileColor, string[]> = { green: ['G', 'Y', 'H'], red: ['W', 'X'] };

/** Tile colour already narrows the letter to G/Y/H or W/X. */
export function classifyLetter(f: number[], color: TileColor, templates: readonly Template[]): LetterGuess {
  const allowed = CANDIDATES[color];
  const best = new Map<string, number>();
  for (const t of templates) {
    if (!allowed.includes(t.letter) || t.f.length !== f.length) continue;
    let d = 0;
    for (let i = 0; i < f.length; i++) {
      const diff = (f[i] as number) - (t.f[i] as number);
      d += diff * diff;
    }
    const cur = best.get(t.letter);
    if (cur === undefined || d < cur) best.set(t.letter, d);
  }
  const ranked = [...best.entries()].sort((a, b) => a[1] - b[1]);
  const [first, second] = ranked;
  if (!first) return { letter: allowed[0] as string, confidence: 0 };
  if (!second) return { letter: first[0], confidence: 1 };
  return { letter: first[0], confidence: second[1] > 0 ? (second[1] - first[1]) / second[1] : 0 };
}
