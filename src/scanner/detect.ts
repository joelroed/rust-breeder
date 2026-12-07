import { pixelClass, type Img, type Rect, type TileColor } from './image';

export interface Tile extends Rect {
  color: TileColor;
}

export interface Strip {
  tiles: Tile[];
  /** Bounding box of the six tiles. */
  box: Rect;
}

interface Comp extends Rect {
  cls: 1 | 2;
  count: number;
}

/**
 * Find the row of six gene tiles anywhere in the image.
 *
 * Works at any resolution and UI position, so there is nothing to calibrate:
 * we label green and red blobs, keep the roughly square ones (splitting blobs
 * where neighbouring tiles touch), then look for exactly six of them in a row
 * with the same size and even spacing.
 */
export function detectStrip(img: Img): Strip | null {
  const { comps, mask } = components(img);
  const tiles: Tile[] = [];
  const maxSide = img.height / 5;
  for (const c of comps.flatMap((c) => splitAtNecks(c, mask, img.width))) {
    if (c.h < 6 || c.h > maxSide || c.w < 5) continue;
    if (c.count / (c.w * c.h) < 0.35) continue;
    const n = Math.round(c.w / c.h);
    if (n < 1 || n > 6 || Math.abs(c.w / c.h - n) > 0.3 * Math.max(1, n)) continue;
    const w = c.w / n;
    for (let i = 0; i < n; i++) tiles.push({ x: c.x + i * w, y: c.y, w, h: c.h, color: c.cls === 1 ? 'green' : 'red' });
  }
  tiles.sort((a, b) => a.x - b.x);

  let best: Tile[] | null = null;
  for (let s = 0; s < tiles.length; s++) {
    const first = tiles[s] as Tile;
    const chain = [first];
    let pitch = 0;
    let cur = first;
    for (let j = s + 1; j < tiles.length && chain.length <= 6; j++) {
      const t = tiles[j] as Tile;
      if (!sameRow(cur, t)) continue;
      const dx = t.x - cur.x;
      if (dx < 0.75 * cur.h) continue;
      if (dx > 2.6 * cur.h) break;
      if (pitch && Math.abs(dx - pitch) > 0.25 * pitch) continue;
      pitch = pitch || dx;
      chain.push(t);
      cur = t;
    }
    if (chain.length !== 6) continue;
    // Reject if the row continues to the left (we are in the middle of something else).
    const hasLeft = tiles.some((t) => t !== first && sameRow(first, t) && first.x - t.x > 0.6 * pitch && first.x - t.x < 1.4 * pitch);
    if (hasLeft) continue;
    if (!best || first.h > (best[0] as Tile).h) best = chain;
  }
  if (!best) return null;
  return regularise(best);
}

const median = (v: number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
};

/**
 * Letters can eat into a tile (a wide W splits it), leaving a smaller blob.
 * The tiles are evenly spaced and equal in size, so snap all six to a grid
 * fitted to the typical tile.
 */
function regularise(chain: Tile[]): Strip {
  const w = median(chain.map((t) => t.w));
  const h = median(chain.map((t) => t.h));
  const centers = chain.map((t) => t.x + t.w / 2);
  const pitch = median(centers.slice(1).map((c, i) => c - (centers[i] as number)));
  const full = chain.map((t) => Math.abs(t.w - w) <= 1 && Math.abs(t.h - h) <= 1);
  const ref = chain.map((_, i) => i).filter((i) => full[i]);
  const use = ref.length ? ref : chain.map((_, i) => i);
  const c0 = use.reduce((a, i) => a + (centers[i] as number) - i * pitch, 0) / use.length;
  const y = median(chain.filter((_, i) => full[i] || !ref.length).map((t) => t.y + t.h / 2)) - h / 2;
  const tiles = chain.map((t, i) => ({ x: c0 + i * pitch - w / 2, y, w, h, color: t.color }));
  const x0 = (tiles[0] as Tile).x;
  return { tiles, box: { x: x0, y, w: (tiles[5] as Tile).x + w - x0, h } };
}

function sameRow(a: Rect, b: Rect): boolean {
  const ca = a.y + a.h / 2;
  const cb = b.y + b.h / 2;
  return Math.abs(ca - cb) < 0.3 * a.h && Math.abs(a.h - b.h) < 0.3 * a.h;
}

/**
 * Round tiles are joined by small connector dots. At some scales the dots touch
 * the tiles and the whole row becomes one blob. A blob too long to be one tile
 * or an even run of touching tiles is split where it is only a pixel or two tall,
 * which also trims a dot stuck to the side of a tile.
 */
function splitAtNecks(c: Comp, mask: Uint8Array, W: number): Comp[] {
  const r = c.w / c.h;
  const n = Math.round(r);
  if (r < 1.4 || (n <= 6 && Math.abs(r - n) <= 0.3 * n)) return [c];
  const cols = new Int32Array(c.w);
  for (let y = c.y; y < c.y + c.h; y++) for (let x = 0; x < c.w; x++) if (mask[y * W + c.x + x] === c.cls) cols[x] = (cols[x] as number) + 1;
  const thin = Math.max(2, 0.2 * c.h);
  const out: Comp[] = [];
  for (let x = 0; x < c.w; ) {
    if ((cols[x] as number) <= thin) {
      x++;
      continue;
    }
    const a = x;
    let count = 0;
    while (x < c.w && (cols[x] as number) > thin) count += cols[x++] as number;
    let y0 = c.y + c.h, y1 = c.y - 1;
    for (let y = c.y; y < c.y + c.h; y++) {
      for (let xx = a; xx < x; xx++) {
        if (mask[y * W + c.x + xx] === c.cls) {
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
          break;
        }
      }
    }
    out.push({ x: c.x + a, y: y0, w: x - a, h: y1 - y0 + 1, cls: c.cls, count });
  }
  return out.length ? out : [c];
}

/** Connected components of green and red tile pixels (after a 1px dilation). */
function components(img: Img): { comps: Comp[]; mask: Uint8Array } {
  const { width: W, height: H, data } = img;
  const raw = new Uint8Array(W * H);
  for (let i = 0, p = 0; i < raw.length; i++, p += 4) raw[i] = pixelClass(data[p] as number, data[p + 1] as number, data[p + 2] as number);
  // Close single-pixel cracks (anti-aliased letter edges) so a tile stays one blob.
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = raw[i] as number;
      if (!v) {
        const l = x > 0 ? (raw[i - 1] as number) : 0;
        const r = x < W - 1 ? (raw[i + 1] as number) : 0;
        const u = y > 0 ? (raw[i - W] as number) : 0;
        const d = y < H - 1 ? (raw[i + W] as number) : 0;
        if (l && l === r) v = l;
        else if (u && u === d) v = u;
      }
      mask[i] = v;
    }
  }
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const out: Comp[] = [];
  for (let start = 0; start < mask.length; start++) {
    const cls = mask[start] as number;
    if (!cls || seen[start]) continue;
    let sp = 0;
    stack[sp++] = start;
    seen[start] = 1;
    let minX = W, minY = H, maxX = 0, maxY = 0, count = 0;
    while (sp > 0) {
      const i = stack[--sp] as number;
      const x = i % W;
      const y = (i - x) / W;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x > 0 && !seen[i - 1] && mask[i - 1] === cls) { seen[i - 1] = 1; stack[sp++] = i - 1; }
      if (x < W - 1 && !seen[i + 1] && mask[i + 1] === cls) { seen[i + 1] = 1; stack[sp++] = i + 1; }
      if (y > 0 && !seen[i - W] && mask[i - W] === cls) { seen[i - W] = 1; stack[sp++] = i - W; }
      if (y < H - 1 && !seen[i + W] && mask[i + W] === cls) { seen[i + W] = 1; stack[sp++] = i + W; }
    }
    if (count < 4) continue;
    out.push({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, cls: cls as 1 | 2, count });
  }
  return { comps: mergeTouching(out).filter((c) => c.count >= 20), mask };
}

/**
 * Big letters can cut a small tile into pieces (an X splits it into four
 * triangles). Pieces of the same colour whose boxes touch belong together;
 * separate tiles always have a visible gap between them.
 */
function mergeTouching(comps: Comp[]): Comp[] {
  const parent = comps.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i] as number] as number;
    return i;
  };
  const order = comps.map((_, i) => i).sort((a, b) => (comps[a] as Comp).x - (comps[b] as Comp).x);
  for (let oi = 0; oi < order.length; oi++) {
    const a = comps[order[oi] as number] as Comp;
    for (let oj = oi + 1; oj < order.length; oj++) {
      const b = comps[order[oj] as number] as Comp;
      if (b.x > a.x + a.w + 1) break;
      if (a.cls !== b.cls) continue;
      if (b.y > a.y + a.h + 1 || a.y > b.y + b.h + 1) continue;
      parent[find(order[oi] as number)] = find(order[oj] as number);
    }
  }
  const groups = new Map<number, Comp>();
  comps.forEach((c, i) => {
    const r = find(i);
    const g = groups.get(r);
    if (!g) {
      groups.set(r, { ...c });
      return;
    }
    const x1 = Math.max(g.x + g.w, c.x + c.w);
    const y1 = Math.max(g.y + g.h, c.y + c.h);
    g.x = Math.min(g.x, c.x);
    g.y = Math.min(g.y, c.y);
    g.w = x1 - g.x;
    g.h = y1 - g.y;
    g.count += c.count;
  });
  return [...groups.values()];
}
