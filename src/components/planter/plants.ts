/**
 * Procedural 3D plants. Each plant is built from leaves (bent, folded
 * surfaces), stems, round fruit and flat petals, in local coordinates with
 * the base at the origin. Every plant comes from a seeded generator, so a
 * clone in a given spot always looks the same, and genes shape it: more G
 * grows it bigger, more Y gives more fruit, H darker leaves and red genes
 * paler, yellower ones.
 */
import type { Plant } from '../../state/model';
import { cross, hsl, len, mix, norm, normalOf, rng, rot, Z, type Mat, type RGB, type V3 } from './three';

export interface Leaf {
  t: 0;
  /** The two halves either side of the midrib, as closed outlines. */
  a: V3[];
  b: V3[];
  rib: V3[];
  /** Surface normals of each half at a few points from base to tip, for shading its curve. */
  na: V3[];
  nb: V3[];
  /** Side veins, as pairs of points. */
  veins: V3[];
  col: RGB;
  mat: Mat;
  ao: number;
}
export interface Line {
  t: 1;
  p: V3[];
  /** Width in world units at the start and the end. */
  w: number;
  w1?: number;
  col: RGB;
  ao: number;
}
export interface Ball {
  t: 2;
  c: V3;
  r: number;
  col: RGB;
  mat: Mat;
  /** Vertical squash, for pumpkins. */
  rz?: number;
  ribs?: number;
  ribCol?: RGB;
}
export interface Poly {
  t: 3;
  p: V3[];
  col: RGB;
  mat: Mat;
  ao: number;
}
export type Item = Leaf | Line | Ball | Poly;

export interface Model {
  items: Item[];
  /** Height of the crown, where gene flows leave the plant. */
  crown: number;
}

type Rand = () => number;
const between = (r: Rand, lo: number, hi: number) => lo + r() * (hi - lo);
const TAU = Math.PI * 2;

const MATTE: Mat = { trans: 0.55, spec: 0.05, gloss: 12 };
const SOFT: Mat = { trans: 0.5, spec: 0.12, gloss: 16 };
const WAXY: Mat = { trans: 0.35, spec: 0.32, gloss: 28 };
const FRUIT: Mat = { trans: 0, spec: 0.45, gloss: 36 };
const DULL: Mat = { trans: 0, spec: 0.08, gloss: 10 };
const PETAL: Mat = { trans: 0.7, spec: 0.05, gloss: 8 };

interface Traits {
  size: number;
  fruit: number;
  hue: number;
  sat: number;
  dark: number;
}

function traits(genome: string): Traits {
  const n = (c: string) => [...genome].filter((x) => x === c).length;
  const red = n('W') + n('X');
  return { size: 0.86 + n('G') * 0.05, fruit: n('Y'), hue: -red * 6, sat: -red * 5, dark: n('H') * 1.4 };
}

/** Direction at azimuth a, raised by elevation e. */
const dir = (a: number, e: number): V3 => [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];

/* Leaf outlines: half-width along the leaf, t from 0 (base) to 1 (tip). */
const lanceolate = (t: number) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.9) * (1 - 0.15 * t);
const ovate = (t: number) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.75);
const strap = (t: number) => Math.pow(Math.max(0, 1 - Math.pow(t, 2.6)), 0.55) * (0.6 + 0.4 * Math.min(1, t * 7));
const serrate = (shape: (t: number) => number, teeth: number, depth = 0.3) => (t: number) => {
  const k = (t * teeth) % 1;
  return shape(t) * (1 - depth * (k < 0.75 ? k / 0.75 : (1 - k) / 0.25) * Math.min(1, t * 8));
};
const hempLeaflet = serrate(lanceolate, 11, 0.32);
const pumpkinLeaf = (t: number) => {
  const base = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.6);
  const lobes = 1 - 0.15 * Math.pow(Math.sin(t * Math.PI * 2.6), 2);
  const teeth = 1 - 0.035 * Math.abs(Math.sin(t * Math.PI * 15));
  return base * lobes * teeth * (t < 0.05 ? 0.4 + 12 * t : 1);
};

interface LeafSpec {
  at: V3;
  d: V3;
  L: number;
  W: number;
  shape: (t: number) => number;
  /** How far the midrib bends down, in radians, by the tip. */
  droop: number;
  /** Angle the halves rise from flat, making a V along the midrib. */
  fold: number;
  twist?: number;
  col: RGB;
  mat?: Mat;
  ao?: number;
  n?: number;
  veins?: number;
}

/** Normal samples along a leaf, from base to tip. */
export const LEAF_STOPS = [0.15, 0.4, 0.65, 0.88];

function leaf(items: Item[], s: LeafSpec) {
  const n = s.n ?? 12;
  const d0 = norm(s.d);
  let side = cross(d0, Z);
  side = len(side) < 1e-3 ? [1, 0, 0] : norm(side);
  const mid: V3[] = [];
  const left: V3[] = [];
  const right: V3[] = [];
  let p: V3 = s.at;
  const step = s.L / n;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const th = s.droop * Math.pow(t, 1.5);
    const d = rot(d0, side, -th);
    if (i > 0) {
      const dm = rot(d0, side, -s.droop * Math.pow((i - 0.5) / n, 1.5));
      p = [p[0] + dm[0] * step, p[1] + dm[1] * step, p[2] + dm[2] * step];
    }
    const sd = s.twist ? rot(side, d, s.twist * t) : side;
    const nrm = cross(sd, d);
    const w = s.W * s.shape(t);
    const cf = Math.cos(s.fold) * w;
    const sf = Math.sin(s.fold) * w;
    mid.push(p);
    left.push([p[0] + sd[0] * cf + nrm[0] * sf, p[1] + sd[1] * cf + nrm[1] * sf, p[2] + sd[2] * cf + nrm[2] * sf]);
    right.push([p[0] - sd[0] * cf + nrm[0] * sf, p[1] - sd[1] * cf + nrm[1] * sf, p[2] - sd[2] * cf + nrm[2] * sf]);
  }
  const na: V3[] = [];
  const nb: V3[] = [];
  for (const t of LEAF_STOPS) {
    const i = Math.min(n - 1, Math.floor(t * n));
    na.push(normalOf([mid[i]!, mid[i + 1]!, left[i + 1]!, left[i]!]));
    nb.push(normalOf([mid[i]!, right[i]!, right[i + 1]!, mid[i + 1]!]));
  }
  const veins: V3[] = [];
  for (let k = 1; k <= (s.veins ?? 0); k++) {
    const i = Math.round((k / ((s.veins ?? 0) + 1)) * n * 0.85);
    const j = Math.min(n, i + Math.max(1, Math.round(n * 0.2)));
    veins.push(mid[i]!, left[j]!, mid[i]!, right[j]!);
  }
  items.push({
    t: 0,
    a: [...mid, ...left.reverse()],
    b: [...mid, ...right.reverse()],
    na,
    nb,
    veins,
    rib: mid.filter((_, i) => i % 2 === 0 || i === n),
    col: s.col,
    mat: s.mat ?? MATTE,
    ao: s.ao ?? 1,
  });
  return mid[mid.length - 1]!;
}

/** A curve from a with initial direction d, bending by gravity. */
function curve(a: V3, d: V3, L: number, droop: number, n = 6): V3[] {
  const d0 = norm(d);
  let side = cross(d0, Z);
  side = len(side) < 1e-3 ? [1, 0, 0] : norm(side);
  const pts: V3[] = [a];
  let p = a;
  for (let i = 1; i <= n; i++) {
    const dm = rot(d0, side, -droop * Math.pow((i - 0.5) / n, 1.4));
    p = [p[0] + (dm[0] * L) / n, p[1] + (dm[1] * L) / n, p[2] + (dm[2] * L) / n];
    pts.push(p);
  }
  return pts;
}

const aoAt = (z: number, top: number) => 0.5 + 0.5 * Math.min(1, Math.max(0, z / top));

function leafCol(t: Traits, r: Rand, h: number, s: number, l: number, spread = 1): RGB {
  return hsl(h + t.hue + between(r, -5, 5) * spread, Math.max(8, s + t.sat + between(r, -5, 5) * spread), l - t.dark + between(r, -3, 3) * spread);
}

/* ---------------------------------------------------------------- Plants */

function hemp(r: Rand, t: Traits): Model {
  const items: Item[] = [];
  const S = t.size;
  const H = 52 * S;
  const lean: V3 = [between(r, -3, 3), between(r, -3, 3), 0];
  const stemAt = (z: number): V3 => [lean[0] * (z / H), lean[1] * (z / H), z];
  const stemCol = hsl(88 + t.hue, 34, 38);
  items.push({ t: 1, p: [0, 0.3, 0.6, 1].map((k) => stemAt(H * k)), w: 2.4, w1: 1.1, col: stemCol, ao: 0.8 });
  const nodes = 5;
  const a0 = r() * TAU;
  for (let k = 0; k < nodes; k++) {
    const f = k / (nodes - 1);
    const z = H * (0.12 + 0.8 * Math.pow(f, 0.9));
    const sf = 1 - 0.5 * f;
    for (const side of [0, Math.PI]) {
      const az = a0 + k * (Math.PI / 2 + between(r, -0.2, 0.2)) + side;
      const node = stemAt(z);
      const petLen = (10 + 8 * sf) * S;
      const pet = curve(node, dir(az, 0.45 - 0.2 * f), petLen, 0.3, 3);
      items.push({ t: 1, p: pet, w: 0.9, w1: 0.6, col: stemCol, ao: aoAt(z, H) });
      const palm = pet[pet.length - 1]!;
      const count = sf > 0.7 ? 9 : sf > 0.55 ? 7 : 5;
      const col = leafCol(t, r, 104, 46, 30 + 8 * f);
      for (let j = 0; j < count; j++) {
        const rel = (j / (count - 1) - 0.5) * 2;
        const L = 30 * sf * S * (1 - 0.6 * rel * rel) * between(r, 0.92, 1.06);
        const a = az + rel * 1.45;
        leaf(items, {
          at: palm, d: dir(a, 0.38 - 0.25 * Math.abs(rel)), L, W: L * 0.105, shape: hempLeaflet,
          droop: 0.55 + 0.35 * Math.abs(rel), fold: 0.42, twist: rel * 0.4, col: mix(col, leafCol(t, r, 104, 46, 30 + 8 * f), 0.4), mat: MATTE, ao: aoAt(z, H), n: 14,
        });
      }
    }
  }
  // Top cola: dense, frosty buds, more with Y.
  const top = stemAt(H);
  const buds = 5 + t.fruit * 2;
  for (let i = 0; i < buds; i++) {
    const a = r() * TAU;
    const rr = between(r, 0, 3.2);
    const z = top[2] - between(r, -3, 5) - i * 0.3;
    items.push({ t: 2, c: [top[0] + Math.cos(a) * rr, top[1] + Math.sin(a) * rr, z], r: between(r, 2.1, 3), col: mix(hsl(84 + t.hue, 40, 52), [0.95, 0.95, 0.85], 0.15), mat: SOFT });
  }
  for (let i = 0; i < 4 + t.fruit; i++) {
    const a = r() * TAU;
    items.push({ t: 1, p: [[top[0], top[1], top[2] + 2], [top[0] + Math.cos(a) * 4.5, top[1] + Math.sin(a) * 4.5, top[2] + between(r, 3, 6)]], w: 0.45, col: [0.85, 0.45, 0.2], ao: 1 });
  }
  // Sugar leaves around the cola.
  for (let i = 0; i < 4; i++) {
    const a = a0 + i * (TAU / 4) + 0.4;
    leaf(items, { at: [top[0], top[1], top[2] - 2], d: dir(a, 0.7), L: 9 * S, W: 1.3 * S, shape: hempLeaflet, droop: 0.4, fold: 0.3, col: leafCol(t, r, 100, 42, 40), n: 8 });
  }
  return { items, crown: H * 0.8 };
}

function corn(r: Rand, t: Traits): Model {
  const items: Item[] = [];
  const S = t.size;
  const H = 66 * S;
  const lean: V3 = [between(r, -4, 4), between(r, -4, 4), 0];
  const stalk = (z: number): V3 => [lean[0] * Math.pow(z / H, 2), lean[1] * Math.pow(z / H, 2), z];
  const stalkCol = hsl(78 + t.hue, 38, 46);
  items.push({ t: 1, p: [0, 0.25, 0.5, 0.75, 1].map((k) => stalk(H * k)), w: 3.6, w1: 1.6, col: stalkCol, ao: 0.85 });
  const a0 = r() * TAU;
  const n = 12;
  for (let k = 0; k < n; k++) {
    const f = k / (n - 1);
    const z = H * (0.06 + 0.74 * f);
    const az = a0 + k * Math.PI + between(r, -0.35, 0.35) + k * 0.25;
    const L = 54 * S * (0.62 + 0.42 * Math.sin(Math.PI * (0.25 + 0.65 * f))) * between(r, 0.9, 1.05);
    leaf(items, {
      at: stalk(z), d: dir(az, 1.05 - 0.15 * f), L, W: (5.8 - 1.6 * f) * S, shape: strap,
      droop: 2.2 + between(r, -0.2, 0.3), fold: 0.3, twist: between(r, -0.8, 0.8), col: leafCol(t, r, 92, 44, 38 + 6 * f), mat: SOFT, ao: aoAt(z, H), n: 16,
    });
  }
  // Cobs, one per Y, up to three.
  for (let i = 0; i < Math.min(3, t.fruit); i++) {
    const z = H * (0.38 + 0.11 * i);
    const az = a0 + Math.PI / 2 + i * 2.3;
    const base = stalk(z);
    const ax = norm(dir(az, 1.05));
    const s0 = norm(cross(ax, Z));
    const s1 = cross(s0, ax);
    const Lc = 19 * S;
    const ring = 8;
    const rows = 5;
    const pts: V3[][] = [];
    for (let j = 0; j <= rows; j++) {
      const u = j / rows;
      const rad = 3.9 * S * Math.pow(Math.sin(Math.PI * (0.12 + 0.82 * u)), 0.5);
      const c: V3 = [base[0] + ax[0] * (2 + Lc * u), base[1] + ax[1] * (2 + Lc * u), base[2] + ax[2] * (2 + Lc * u)];
      pts.push(Array.from({ length: ring }, (_, q) => {
        const a = (q / ring) * TAU;
        return [c[0] + (s0[0] * Math.cos(a) + s1[0] * Math.sin(a)) * rad, c[1] + (s0[1] * Math.cos(a) + s1[1] * Math.sin(a)) * rad, c[2] + (s0[2] * Math.cos(a) + s1[2] * Math.sin(a)) * rad] as V3;
      }));
    }
    for (let j = 0; j < rows; j++) {
      for (let q = 0; q < ring; q++) {
        const q1 = (q + 1) % ring;
        items.push({ t: 3, p: [pts[j]![q]!, pts[j]![q1]!, pts[j + 1]![q1]!, pts[j + 1]![q]!], col: hsl(46, 78, 58 - (j % 2) * 3), mat: { trans: 0, spec: 0.25, gloss: 20 }, ao: 0.95 });
      }
    }
    // Husk leaves wrapping the cob, and silk at the tip.
    for (const tw of [-1, 1]) {
      leaf(items, { at: [base[0] + ax[0] * 1.5, base[1] + ax[1] * 1.5, base[2] + ax[2] * 1.5], d: rot(ax, s0, tw * 0.18), L: Lc * 0.9, W: 4.6 * S, shape: lanceolate, droop: 0.15, fold: 1.05 * tw, col: hsl(80 + t.hue, 42, 52), mat: SOFT, n: 8 });
    }
    const tip: V3 = [base[0] + ax[0] * (Lc + 3), base[1] + ax[1] * (Lc + 3), base[2] + ax[2] * (Lc + 3)];
    for (let s = 0; s < 5; s++) {
      const a = r() * TAU;
      items.push({ t: 1, p: curve(tip, [ax[0] + Math.cos(a) * 0.6, ax[1] + Math.sin(a) * 0.6, ax[2]], 6, 1.2, 3), w: 0.35, col: [0.62, 0.4, 0.22], ao: 1 });
    }
  }
  // Tassel.
  const top = stalk(H);
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU;
    items.push({ t: 1, p: curve(top, dir(a, between(r, 0.5, 1.2)), between(r, 9, 15) * S, 1.1, 5), w: 0.7, w1: 0.35, col: hsl(44, 46, 66), ao: 1 });
  }
  items.push({ t: 1, p: [top, [top[0], top[1], top[2] + 10 * S]], w: 0.9, w1: 0.4, col: hsl(44, 46, 66), ao: 1 });
  return { items, crown: H * 0.75 };
}

function pumpkin(r: Rand, t: Traits): Model {
  const items: Item[] = [];
  const S = t.size;
  const a0 = r() * TAU;
  const vineCol = hsl(82 + t.hue, 34, 44);
  const vines: V3[][] = [];
  for (let i = 0; i < 3; i++) {
    const az = a0 + (i / 3) * TAU + between(r, -0.3, 0.3);
    const pts: V3[] = [];
    for (let k = 0; k <= 8; k++) {
      const u = k / 8;
      const a = az + Math.sin(u * 5 + i) * 0.35;
      pts.push([Math.cos(a) * u * 50 * S, Math.sin(a) * u * 50 * S, 1.4 + Math.sin(u * 9 + i) * 0.8]);
    }
    vines.push(pts);
    items.push({ t: 1, p: pts, w: 1.9, w1: 1, col: vineCol, ao: 0.8 });
  }
  // Big lobed leaves held up on long stalks.
  const leaves = 7;
  for (let i = 0; i < leaves; i++) {
    const vine = vines[i % 3]!;
    const at = vine[1 + (i % 4) + (i % 2)]!;
    const az = Math.atan2(at[1], at[0]) + between(r, -0.9, 0.9);
    const h = between(r, 12, 22) * S;
    const top: V3 = [at[0] + Math.cos(az) * 3, at[1] + Math.sin(az) * 3, at[2] + h];
    items.push({ t: 1, p: [at, [at[0] + Math.cos(az) * 1, at[1] + Math.sin(az) * 1, at[2] + h * 0.6], top], w: 1.1, w1: 0.8, col: vineCol, ao: 0.8 });
    const L = between(r, 24, 30) * S;
    leaf(items, { at: top, d: dir(az, between(r, 0.15, 0.45)), L, W: L * 0.58, shape: pumpkinLeaf, veins: 4, droop: 0.45, fold: 0.22, twist: between(r, -0.3, 0.3), col: leafCol(t, r, 98, 40, 34), mat: MATTE, ao: 0.6 + 0.4 * (h / (22 * S)), n: 28 });
  }
  // Tendrils.
  for (let i = 0; i < 4; i++) {
    const v = vines[i % 3]!;
    const at = v[3 + (i % 4)]!;
    const pts: V3[] = [];
    const a = r() * TAU;
    for (let k = 0; k <= 14; k++) {
      const u = k / 14;
      const rr = 3.5 * (1 - u * 0.6);
      pts.push([at[0] + Math.cos(a) * u * 6 + Math.cos(u * 11) * rr * u, at[1] + Math.sin(a) * u * 6 + Math.sin(u * 11) * rr * u, at[2] + u * 6]);
    }
    items.push({ t: 1, p: pts, w: 0.45, col: hsl(80 + t.hue, 40, 52), ao: 1 });
  }
  // Pumpkins: more with Y.
  const fruit = t.fruit === 0 ? 0 : Math.min(3, 1 + Math.floor((t.fruit - 1) / 2));
  for (let i = 0; i < fruit; i++) {
    const v = vines[(i + 1) % 3]!;
    const at = v[4 + i]!;
    const R = between(r, 12.5, 15) * S;
    const c: V3 = [at[0] * 0.92, at[1] * 0.92, R * 0.74];
    items.push({ t: 2, c, r: R, rz: 0.74, ribs: 10, col: hsl(26, 86, 46), ribCol: hsl(20, 80, 30), mat: { trans: 0, spec: 0.28, gloss: 18 } });
    items.push({ t: 1, p: [[c[0], c[1], c[2] + R * 0.68], [c[0] + 1.6, c[1] + 0.8, c[2] + R * 0.74 + 3.2]], w: 1.8, w1: 1.3, col: hsl(48, 30, 36), ao: 1 });
  }
  // A couple of flowers on the vines.
  for (let i = 0; i < 2; i++) {
    const at = vines[i]![6]!;
    flower(items, [at[0], at[1], at[2] + 3], 5 * S, 5, hsl(44, 92, 58), hsl(36, 90, 45), r, 0.9);
  }
  return { items, crown: 22 * S };
}

/** A flat, open flower facing up: petals and a centre. */
function flower(items: Item[], at: V3, R: number, petals: number, col: RGB, centre: RGB, r: Rand, cup = 0.5) {
  const a0 = r() * TAU;
  for (let k = 0; k < petals; k++) {
    const a = a0 + (k / petals) * TAU;
    const w = (Math.PI / petals) * 0.9;
    const tip = R;
    const p: V3[] = [at];
    for (let j = 0; j <= 4; j++) {
      const aa = a - w + (2 * w * j) / 4;
      const rr = tip * (0.75 + 0.25 * Math.cos(((j - 2) / 2) * Math.PI * 0.5));
      p.push([at[0] + Math.cos(aa) * rr, at[1] + Math.sin(aa) * rr, at[2] + rr * cup * 0.5]);
    }
    items.push({ t: 3, p, col: mix(col, [1, 1, 1], between(r, 0, 0.08)), mat: PETAL, ao: 1 });
  }
  items.push({ t: 2, c: [at[0], at[1], at[2] + 0.6], r: R * 0.24, col: centre, mat: DULL });
}

function potato(r: Rand, t: Traits): Model {
  const items: Item[] = [];
  const S = t.size;
  const a0 = r() * TAU;
  const stemCol = hsl(96 + t.hue, 30, 34);
  const stems = 6;
  const tips: V3[] = [];
  for (let i = 0; i < stems; i++) {
    const az = a0 + (i / stems) * TAU + between(r, -0.25, 0.25);
    const pts = curve([0, 0, 0], dir(az, between(r, 0.95, 1.2)), between(r, 30, 38) * S, 1.1, 6);
    items.push({ t: 1, p: pts, w: 1.8, w1: 1, col: stemCol, ao: 0.75 });
    tips.push(pts[pts.length - 1]!);
    // Compound leaves along the stem and at its tip.
    for (const at of [3, 6]) {
      const base = pts[at]!;
      const rachisDir = at === 6 ? dir(az + between(r, -0.3, 0.3), 0.05) : dir(az + (at % 2 ? 0.9 : -0.9), 0.3);
      const rachis = curve(base, rachisDir, 24 * S * (at === 6 ? 1 : 0.8), 0.5, 4);
      items.push({ t: 1, p: rachis, w: 0.7, w1: 0.45, col: stemCol, ao: aoAt(base[2], 36) });
      const col = leafCol(t, r, 100, 38, 27);
      for (let k = 1; k <= 3; k++) {
        const p = rachis[k]!;
        const nxt = rachis[k + 1]!;
        const along = norm([nxt[0] - p[0], nxt[1] - p[1], nxt[2] - p[2]]);
        for (const side of [-1, 1]) {
          const d = rot(along, Z, side * between(r, 1.0, 1.3));
          const L = (12 - k) * S * between(r, 0.92, 1.05);
          leaf(items, { at: p, d: [d[0], d[1], d[2] + 0.25], L, W: L * 0.36, shape: ovate, veins: 2, droop: 0.45, fold: 0.32, col: mix(col, leafCol(t, r, 100, 38, 27), 0.5), mat: SOFT, ao: aoAt(p[2], 38), n: 8 });
        }
      }
      const end = rachis[rachis.length - 1]!;
      const pre = rachis[rachis.length - 2]!;
      leaf(items, { at: end, d: [end[0] - pre[0], end[1] - pre[1], end[2] - pre[2] + 1], L: 12 * S, W: 5.2 * S, shape: ovate, droop: 0.4, fold: 0.3, col, mat: SOFT, ao: aoAt(end[2], 38), n: 8 });
    }
  }
  // Flower clusters on top: more with Y.
  const clusters = Math.min(6, 1 + t.fruit);
  for (let i = 0; i < clusters; i++) {
    const tip = tips[i % tips.length]!;
    const c: V3 = [tip[0] * 0.55, tip[1] * 0.55, 38 * S + between(r, 0, 4)];
    items.push({ t: 1, p: [[tip[0] * 0.4, tip[1] * 0.4, tip[2]], c], w: 0.6, col: stemCol, ao: 1 });
    const lilac = i % 3 === 2;
    for (let k = 0; k < 3; k++) {
      const a = r() * TAU;
      flower(items, [c[0] + Math.cos(a) * 3.2 * (k ? 1 : 0), c[1] + Math.sin(a) * 3.2 * (k ? 1 : 0), c[2] + k * 0.5], 3.4, 5, lilac ? hsl(272, 40, 80) : hsl(60, 30, 93), hsl(48, 95, 52), r, 0.6);
    }
  }
  return { items, crown: 34 * S };
}

const BERRIES: Partial<Record<Plant, RGB>> = {
  'red-berry': hsl(2, 78, 44),
  'blue-berry': hsl(228, 62, 46),
  'yellow-berry': hsl(46, 92, 54),
  'green-berry': hsl(90, 62, 50),
  'white-berry': hsl(40, 30, 88),
  'black-berry': hsl(270, 18, 16),
};

function berryBush(r: Rand, t: Traits, kind: Plant): Model {
  const items: Item[] = [];
  const S = t.size;
  const wood = hsl(24, 30, 30);
  const a0 = r() * TAU;
  const ends: V3[] = [];
  const twigs: V3[][] = [];
  for (let i = 0; i < 7; i++) {
    const az = a0 + (i / 7) * TAU + between(r, -0.3, 0.3);
    const pts = curve([0, 0, 0], dir(az, between(r, 0.75, 1.15)), between(r, 28, 38) * S, 0.7, 5);
    twigs.push(pts);
    items.push({ t: 1, p: pts, w: 1.6, w1: 0.7, col: wood, ao: 0.7 });
    ends.push(pts[pts.length - 1]!);
  }
  // Glossy leaves along the twigs, denser outside.
  for (const tw of twigs) {
    for (let k = 1; k < tw.length; k++) {
      const p = tw[k]!;
      const nl = k === tw.length - 1 ? 4 : 2;
      for (let j = 0; j < nl; j++) {
        const az = Math.atan2(p[1], p[0]) + between(r, -1.6, 1.6);
        const L = between(r, 10, 14) * S;
        leaf(items, { at: p, d: dir(az, between(r, 0.1, 0.8)), L, W: L * 0.42, shape: ovate, veins: 3, droop: 0.55, fold: 0.3, twist: between(r, -0.4, 0.4), col: leafCol(t, r, 112, 40, 26 + k * 1.6), mat: WAXY, ao: aoAt(p[2], 36), n: 8 });
      }
    }
  }
  // Berry clusters: more with Y.
  const berry = BERRIES[kind] ?? BERRIES['red-berry']!;
  const clusters = Math.min(6, 1 + t.fruit);
  for (let i = 0; i < clusters; i++) {
    const tw = twigs[(i * 3) % twigs.length]!;
    const at = tw[3 + (i % 2)]!;
    const c: V3 = [at[0], at[1], at[2] + 2];
    const n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const a = r() * TAU;
      const d = k === 0 ? 0 : between(r, 2.6, 4);
      const R = between(r, 2.4, 3.1);
      items.push({ t: 2, c: [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d, c[2] + between(r, -1, 2.5)], r: R, col: mix(berry, [0, 0, 0], between(r, 0, 0.12)), mat: FRUIT });
    }
  }
  return { items, crown: 32 * S };
}

function generic(r: Rand, t: Traits): Model {
  const items: Item[] = [];
  const S = t.size;
  const a0 = r() * TAU;
  for (let i = 0; i < 12; i++) {
    const az = a0 + (i / 12) * TAU * 2 + between(r, -0.2, 0.2);
    const inner = i >= 6;
    const L = (inner ? 26 : 38) * S * between(r, 0.88, 1.05);
    leaf(items, { at: [0, 0, 1], d: dir(az, inner ? 1.0 : 0.65), L, W: L * 0.2, shape: lanceolate, droop: inner ? 1.2 : 1.4, fold: 0.4, twist: between(r, -0.4, 0.4), col: leafCol(t, r, 102, 40, inner ? 36 : 30), mat: SOFT, ao: inner ? 0.95 : 0.75, n: 12 });
  }
  return { items, crown: 24 * S };
}

export function buildPlant(kind: Plant, genome: string, seed: string): Model {
  const r = rng(`${kind}|${genome}|${seed}`);
  const t = traits(genome);
  switch (kind) {
    case 'hemp': return hemp(r, t);
    case 'corn': return corn(r, t);
    case 'pumpkin': return pumpkin(r, t);
    case 'potato': return potato(r, t);
    case 'other': return generic(r, t);
    default: return berryBush(r, t, kind);
  }
}

/** The seedling in the middle: a short stem, two seed leaves and the first true pair. */
export function buildSeedling(): Model {
  const items: Item[] = [];
  const r = rng('seedling');
  const H = 7;
  items.push({ t: 1, p: [[0, 0, 0], [0.3, 0.2, H * 0.6], [0, 0, H]], w: 1.3, w1: 1, col: hsl(80, 40, 55), ao: 0.9 });
  for (const a of [0.3, 0.3 + Math.PI]) {
    leaf(items, { at: [0, 0, H], d: dir(a, 0.35), L: 9, W: 3.8, shape: ovate, droop: 0.6, fold: 0.25, col: hsl(88, 48, 46), mat: SOFT, n: 8 });
  }
  for (const a of [0.3 + Math.PI / 2, 0.3 - Math.PI / 2]) {
    leaf(items, { at: [0, 0, H + 0.5], d: dir(a + between(r, -0.2, 0.2), 1.0), L: 6.5, W: 2.4, shape: serrate(ovate, 5, 0.25), droop: 0.5, fold: 0.4, col: hsl(96, 50, 40), mat: SOFT, n: 8 });
  }
  return { items, crown: H };
}
