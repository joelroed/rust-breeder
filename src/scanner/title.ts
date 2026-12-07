import type { Plant } from '../state/model';
import type { Strip } from './detect';
import type { Img, Rect } from './image';
import titlesJson from './titles.json';

/** Titles are compared at this height (the capital letters fill it). */
export const NORM_H = 12;

export interface TitleTemplate {
  name: string;
  /** null for items with genes that we recognise but don't sort into lists. */
  plant: Plant | null;
  w: number;
  /** Ink, one digit 0-9 per pixel, row by row. */
  ink: string;
}

interface Compiled extends TitleTemplate {
  px: Float32Array;
}

const compile = (t: TitleTemplate): Compiled => ({ ...t, px: Float32Array.from(t.ink, (c) => Number(c) / 9) });
export const TITLES: readonly Compiled[] = (titlesJson as TitleTemplate[]).map(compile);

/**
 * Where the item name sits relative to the gene tiles, in tile pitches
 * (distance from one tile to the next), measured in game. The whole UI scales
 * together, so this holds at any resolution and UI scale. Left stops short of
 * the character name, which ends less than a pitch before the title.
 */
const AREA = { left: -5.35, right: 16.5, top: -7.7, bottom: -5.95 };
/** The title starts at the panel's left edge, this far left of the first tile. */
const TITLE_LEFT = -4.93;
/** Rust draws the font this much wider than our renders. */
const TRACKING = 1.055;
const MIN_SCORE = 0.72;
const MIN_MARGIN = 0.06;

export const stripPitch = (s: Strip): number => ((s.tiles[5]?.x ?? 0) - (s.tiles[0]?.x ?? 0)) / 5;

/** The area to search for the item name, in the same coordinates as the strip. */
export function titleArea(strip: Strip): Rect {
  const p = stripPitch(strip);
  return {
    x: strip.box.x + AREA.left * p,
    y: strip.box.y + AREA.top * p,
    w: (AREA.right - AREA.left) * p,
    h: (AREA.bottom - AREA.top) * p,
  };
}

export interface TitleInk {
  w: number;
  /** NORM_H rows of w values, 0..1. */
  px: Float32Array;
}

/**
 * Cut the title line out of `area` (in `img` coordinates) and scale it to
 * NORM_H rows. The name is light text on a dark backdrop, so ink is how far a
 * pixel's darkest channel rises above the backdrop: that ignores coloured
 * things like the plant icon.
 */
export function titleInk(img: Img, area: Rect, pitch: number): TitleInk | null {
  const ax = Math.max(0, Math.round(area.x));
  const ay = Math.max(0, Math.round(area.y));
  const aw = Math.min(img.width, Math.round(area.x + area.w)) - ax;
  const ah = Math.min(img.height, Math.round(area.y + area.h)) - ay;
  if (aw < 20 || ah < 6 || pitch < 4) return null;

  const v = new Float32Array(aw * ah);
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const p = ((ay + y) * img.width + ax + x) * 4;
      v[y * aw + x] = Math.min(img.data[p] as number, img.data[p + 1] as number, img.data[p + 2] as number);
    }
  }
  const sorted = Float32Array.from(v).sort();
  const bg = sorted[Math.floor(sorted.length * 0.5)] as number;
  const fg = sorted[Math.floor(sorted.length * 0.985)] as number;
  if (fg < 140 || fg - bg < 60) return null;
  const thr = (bg + fg) / 2;

  // The text line: the band of inked rows closest to where the title should be.
  const rows = new Int32Array(ah);
  for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) if ((v[y * aw + x] as number) >= thr) rows[y] = (rows[y] as number) + 1;
  const expected = (-6.67 - AREA.top) * pitch;
  let band: [number, number] | null = null;
  for (let y = 0; y < ah; ) {
    if ((rows[y] as number) < 2) {
      y++;
      continue;
    }
    const top = y;
    while (y < ah && (rows[y] as number) >= 2) y++;
    const h = y - top;
    if (h < 0.4 * pitch || h > 1.05 * pitch) continue;
    const dist = Math.abs((top + y) / 2 - expected);
    if (!band || dist < Math.abs((band[0] + band[1]) / 2 - expected)) band = [top, y];
  }
  if (!band) return null;
  const [top, bottom] = band;
  const lineH = bottom - top;

  // Columns: start near the panel edge, run right until a gap wider than a few letters.
  const inked = (x: number) => {
    for (let y = top; y < bottom; y++) if ((v[y * aw + x] as number) >= thr) return true;
    return false;
  };
  const startMax = Math.round((TITLE_LEFT - AREA.left + 0.6) * pitch);
  let x0 = 0;
  while (x0 < aw && !inked(x0)) x0++;
  if (x0 > startMax) return null;
  let x1 = x0;
  for (let x = x0, gap = 0; x < aw; x++) {
    if (inked(x)) {
      x1 = x;
      gap = 0;
    } else if (++gap > 1.2 * lineH) break;
  }
  const cw = x1 - x0 + 1;
  if (cw < 2 * lineH) return null;

  const crop = new Float32Array(cw * lineH);
  for (let y = 0; y < lineH; y++) {
    for (let x = 0; x < cw; x++) {
      const val = v[(top + y) * aw + x0 + x] as number;
      crop[y * cw + x] = Math.max(0, Math.min(1, (val - bg) / (fg - bg)));
    }
  }
  const w = Math.max(1, Math.round((cw * NORM_H) / lineH));
  return { w, px: resample(crop, cw, lineH, w, NORM_H) };
}

/** Area-average resample (bilinear when enlarging). */
export function resample(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const out = new Float32Array(dw * dh);
  const kx = sw / dw;
  const ky = sh / dh;
  const nx = Math.max(1, Math.ceil(kx));
  const ny = Math.max(1, Math.ceil(ky));
  const at = (x: number, y: number) => {
    x = Math.max(0, Math.min(sw - 1, x));
    y = Math.max(0, Math.min(sh - 1, y));
    const ix = Math.min(sw - 2, Math.floor(x));
    const iy = Math.min(sh - 2, Math.floor(y));
    const fx = sw > 1 ? x - ix : 0;
    const fy = sh > 1 ? y - iy : 0;
    const g = (xx: number, yy: number) => src[Math.max(0, Math.min(sh - 1, yy)) * sw + Math.max(0, Math.min(sw - 1, xx))] as number;
    const a = g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx;
    const b = g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx;
    return a * (1 - fy) + b * fy;
  };
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      let s = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) s += at((x + (i + 0.5) / nx) * kx - 0.5, (y + (j + 0.5) / ny) * ky - 0.5);
      out[y * dw + x] = s / (nx * ny);
    }
  }
  return out;
}

function correlation(a: Float32Array, b: Float32Array): number {
  const n = a.length;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i] as number;
    mb += b[i] as number;
  }
  ma /= n;
  mb /= n;
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < n; i++) {
    const da = (a[i] as number) - ma;
    const db = (b[i] as number) - mb;
    ab += da * db;
    aa += da * da;
    bb += db * db;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

export interface TitleMatch {
  /** Best guess, or null when it isn't a plant we sort or the match is unclear. */
  plant: Plant | null;
  name: string;
  score: number;
  /** How far the best plant beat the best different one. */
  margin: number;
}

/** Compare the title with every known item name. */
export function matchTitle(ink: TitleInk, templates: readonly Compiled[] = TITLES): TitleMatch | null {
  const best = new Map<Plant | null, { name: string; score: number }>();
  for (const t of templates) {
    const ratio = ink.w / (t.w * TRACKING);
    const penalty = Math.max(0, Math.abs(Math.log(ratio)) - 0.06) * 4;
    if (penalty > 0.5) continue;
    const score = correlation(ink.px, resample(t.px, t.w, NORM_H, ink.w, NORM_H)) - penalty;
    const cur = best.get(t.plant);
    if (!cur || score > cur.score) best.set(t.plant, { name: t.name, score });
  }
  const ranked = [...best.entries()].sort((a, b) => b[1].score - a[1].score);
  const first = ranked[0];
  if (!first) return null;
  const [plant, { name, score }] = first;
  const margin = score - (ranked[1]?.[1].score ?? 0);
  const sure = score >= MIN_SCORE && margin >= MIN_MARGIN;
  return { plant: sure ? plant : null, name, score, margin };
}

export interface PlantRead {
  /** A line of text was found where the item name goes. */
  found: boolean;
  plant: Plant | null;
}

/** Read which plant the item is, from its name above the gene strip. `area` is titleArea(strip) in `img` coordinates. */
export function readPlant(img: Img, area: Rect, pitch: number, templates: readonly Compiled[] = TITLES): PlantRead {
  const ink = titleInk(img, area, pitch);
  if (!ink) return { found: false, plant: null };
  return { found: true, plant: matchTitle(ink, templates)?.plant ?? null };
}

export { compile as compileTitle };
