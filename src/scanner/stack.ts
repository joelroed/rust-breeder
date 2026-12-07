import type { Img, Rect } from './image';
import digitsJson from './digits.json';

/** A rendered digit, described by glyphFeatures. */
export interface DigitTemplate {
  d: number;
  f: number[];
}

export const DIGITS = digitsJson as DigitTemplate[];

const GW = 5;
const GH = 7;
const ASPECT_WEIGHT = 1.5;

/**
 * The selected slot's highlight, measured in game at about rgb(38,96,142).
 * It is a solid blue square about this many tile pitches wide.
 */
const isSlotBlue = (r: number, g: number, b: number): boolean => b >= 100 && b > r + 60 && b > g + 25 && g > r + 25;
const SLOT = { min: 2.4, max: 4.4 };

/**
 * Find the highlighted inventory slot (the item you clicked). The icon covers
 * its middle, so we look for a square blue outline-ish blob of the right size,
 * and give up if there isn't exactly one.
 */
export function findSelectedSlot(img: Img, pitch: number): Rect | null {
  const s = Math.max(1, Math.floor(pitch / 8));
  const W = Math.floor(img.width / s);
  const H = Math.floor(img.height / s);
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * s * img.width + x * s) * 4;
      mask[y * W + x] = isSlotBlue(img.data[p] as number, img.data[p + 1] as number, img.data[p + 2] as number) ? 1 : 0;
    }
  }
  const found: Rect[] = [];
  const stack = new Int32Array(W * H);
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    let sp = 0;
    stack[sp++] = start;
    mask[start] = 2;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0;
    while (sp > 0) {
      const i = stack[--sp] as number;
      const x = i % W;
      const y = (i - x) / W;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j >= 0 && mask[j] === 1) {
          mask[j] = 2;
          stack[sp++] = j;
        }
      }
    }
    const w = (x1 - x0 + 1) * s;
    const h = (y1 - y0 + 1) * s;
    if (w < SLOT.min * pitch || w > SLOT.max * pitch || Math.abs(w / h - 1) > 0.2) continue;
    if (n / ((x1 - x0 + 1) * (y1 - y0 + 1)) < 0.4) continue;
    found.push({ x: x0 * s, y: y0 * s, w, h });
  }
  return found.length === 1 ? (found[0] as Rect) : null;
}

/** Density grid of a glyph inside `box` of a lightness map, plus its aspect ratio. */
export function glyphFeatures(v: Float32Array, stride: number, box: Rect, bg: number, fg: number): number[] {
  const cells = new Float32Array(GW * GH);
  const area = new Float32Array(GW * GH);
  for (let y = box.y; y < box.y + box.h; y++) {
    const cy = Math.min(GH - 1, Math.floor(((y - box.y + 0.5) / box.h) * GH));
    for (let x = box.x; x < box.x + box.w; x++) {
      const cx = Math.min(GW - 1, Math.floor(((x - box.x + 0.5) / box.w) * GW));
      const c = cy * GW + cx;
      cells[c] = (cells[c] as number) + Math.max(0, Math.min(1, ((v[y * stride + x] as number) - bg) / (fg - bg)));
      area[c] = (area[c] as number) + 1;
    }
  }
  const f = Array.from(cells, (c, i) => ((area[i] as number) > 0 ? c / (area[i] as number) : 0));
  f.push((box.w / box.h) * ASPECT_WEIGHT);
  return f;
}

function classifyDigit(f: number[], templates: readonly DigitTemplate[]): number {
  let best = -1;
  let bestD = Infinity;
  for (const t of templates) {
    let d = 0;
    for (let i = 0; i < f.length; i++) d += ((f[i] as number) - (t.f[i] as number)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = t.d;
    }
  }
  return best;
}

/**
 * Read the stack size ("x2") from the bottom-right corner of the selected
 * slot. A slot with a single item shows no number, so no text means 1.
 * Returns null when there is something there we can't read as a count.
 */
export function readStackCount(img: Img, slot: Rect, pitch: number, templates: readonly DigitTemplate[] = DIGITS): number | null {
  const ax = Math.max(0, Math.round(slot.x + slot.w * 0.45));
  const ay = Math.max(0, Math.round(slot.y + slot.h * 0.66));
  const aw = Math.min(img.width, Math.round(slot.x + slot.w * 0.99)) - ax;
  const ah = Math.min(img.height, Math.round(slot.y + slot.h * 0.99)) - ay;
  if (aw < 6 || ah < 6) return null;

  // Light grey text on blue: the darkest channel separates them best.
  const v = new Float32Array(aw * ah);
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const p = ((ay + y) * img.width + ax + x) * 4;
      v[y * aw + x] = Math.min(img.data[p] as number, img.data[p + 1] as number, img.data[p + 2] as number);
    }
  }
  const sorted = Float32Array.from(v).sort();
  const bg = sorted[Math.floor(sorted.length * 0.5)] as number;
  const fg = sorted[Math.floor(sorted.length * 0.99)] as number;
  if (fg - bg < 50) return 1;
  const thr = (bg + fg) / 2;

  // Split into glyphs at empty columns, and find each glyph's rows.
  const glyphs: Rect[] = [];
  let x = 0;
  const colInk = (cx: number) => {
    for (let y = 0; y < ah; y++) if ((v[y * aw + cx] as number) >= thr) return true;
    return false;
  };
  while (x < aw) {
    if (!colInk(x)) {
      x++;
      continue;
    }
    const gx = x;
    while (x < aw && colInk(x)) x++;
    let gy0 = ah, gy1 = -1;
    for (let y = 0; y < ah; y++) {
      for (let cx = gx; cx < x; cx++) {
        if ((v[y * aw + cx] as number) >= thr) {
          gy0 = Math.min(gy0, y);
          gy1 = Math.max(gy1, y);
          break;
        }
      }
    }
    glyphs.push({ x: gx, y: gy0, w: x - gx, h: gy1 - gy0 + 1 });
  }

  // Digits are the tall glyphs at the right, sitting on one baseline, after a shorter "x".
  const tall = glyphs.filter((g) => g.h >= 0.35 * pitch && g.h <= 0.8 * pitch);
  if (!tall.length) return glyphs.some((g) => g.h >= 0.25 * pitch) ? null : 1;
  const last = tall[tall.length - 1] as Rect;
  const base = last.y + last.h;
  const digitH = last.h;
  const onLine = (g: Rect) => Math.abs(g.y + g.h - base) <= Math.max(1.5, 0.08 * pitch);
  const digits: Rect[] = [];
  let i = glyphs.indexOf(last);
  for (; i >= 0; i--) {
    const g = glyphs[i] as Rect;
    if (!onLine(g) || g.h < 0.85 * digitH) break;
    digits.unshift(g);
  }
  const ex = glyphs[i];
  if (!ex || !onLine(ex) || ex.h < 0.5 * digitH || ex.h > 0.9 * digitH) return null;

  let text = '';
  for (const g of digits) {
    // Neighbouring digits can touch at small sizes: split wide glyphs evenly.
    const n = Math.max(1, Math.round(g.w / (0.6 * g.h)));
    for (let k = 0; k < n; k++) {
      const box = { x: g.x + Math.round((k * g.w) / n), y: g.y, w: Math.round(((k + 1) * g.w) / n) - Math.round((k * g.w) / n), h: g.h };
      text += classifyDigit(glyphFeatures(v, aw, box, bg, fg), templates);
    }
  }
  const count = Number(text);
  return text.length <= 4 && count >= 1 ? count : null;
}
