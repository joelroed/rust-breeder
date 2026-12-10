/**
 * Draws the planter on a canvas: a timber box with steel corners, tilled
 * soil, and the plants, all lit by one low sun so everything casts a real
 * shadow. The static parts (box, soil) are drawn once per camera into a
 * layer; each plant is drawn once into a sprite and then only bent by the
 * wind, so animating costs a handful of image draws per frame.
 */
import type { Plant } from '../../state/model';
import { buildPlant, buildSeedling, LEAF_STOPS, type Item, type Model } from './plants';
import {
  camera, css, depth, LIGHT, light, mix, normalOf, proj, px, py, shade, shadowOf, unproject,
  type Cam, type RGB, type V3,
} from './three';
import { BAND, PLANK_LEN, SOIL_PX, textures } from './textures';

/* Box geometry, in world units. */
export const A = 210;
const T = 26;
export const I = A - T;
export const HB = 46;
export const HS = 39;
export const CELL = (2 * I) / 3;
export const CENTER = 4;
/** Plants are modelled small; this scales them to fill a cell. */
const PLANT_K = 1.38;
export const cellXY = (cell: number): [number, number] => [((cell % 3) - 1) * CELL, (Math.floor(cell / 3) - 1) * CELL];

export const YAW = 0;
export const PITCH = 0.76;

export interface SceneInput {
  kind: Plant;
  /** What grows in each of the 9 cells; the centre is ignored. */
  cells: (string | null)[];
  /** Grow this genome in the middle instead of the seedling. */
  center: string | null;
  focus: string | null;
  /** Empty cells are open for planting (manual cross), rather than to be kept clear. */
  holes: boolean;
  slot: number | null;
  /** Genome per cell for the slot being shown, and the winning genes. */
  wins: string[];
  reduced: boolean;
}

interface Sprite {
  img: HTMLCanvasElement;
  /** Top left in device pixels, and the scale it was drawn at (shadows are drawn small). */
  x: number;
  y: number;
  k: number;
}

interface Grown {
  key: string;
  model: Model;
  plant: Sprite;
  shadow: Sprite;
  /** The plant in shade, made when first needed. */
  dim?: HTMLCanvasElement;
}

function dimmed(img: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = 'rgba(14,16,22,0.62)';
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

const isRed = (g: string) => g === 'W' || g === 'X';
const GENE_COL: Record<string, RGB> = { G: [0.42, 0.62, 0.2], Y: [0.42, 0.62, 0.2], H: [0.42, 0.62, 0.2], W: [0.78, 0.28, 0.2], X: [0.78, 0.28, 0.2] };
const WEIGHT: Record<string, number> = { G: 0.6, Y: 0.6, H: 0.6, W: 1, X: 1 };

const easeBack = (t: number) => {
  const c = 1.5;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/* ------------------------------------------------------------ Drawing items */

function pathOf(ctx: CanvasRenderingContext2D, pts: readonly [number, number][]) {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
}

/** Keeps leaves above the rim where they reach over the walls. */
function clampBox(p: V3): V3 {
  if (Math.abs(p[0]) > I - 4 || Math.abs(p[1]) > I - 4) return [p[0], p[1], Math.max(p[2], HB + 0.5)];
  return p;
}

interface Placed {
  item: Item;
  d: number;
}

function drawItems(ctx: CanvasRenderingContext2D, cam: Cam, model: Model, base: V3, k: number, shadow: boolean) {
  const world = (p: V3): V3 => {
    const w = clampBox([base[0] + p[0] * k, base[1] + p[1] * k, base[2] + p[2] * k]);
    return shadow ? shadowOf(w, HS) : w;
  };
  const P = (p: V3) => proj(cam, world(p));
  const placed: Placed[] = model.items.map((item) => {
    const c = item.t === 0 ? item.rib[Math.floor(item.rib.length / 2)]! : item.t === 1 ? item.p[Math.floor(item.p.length / 2)]! : item.t === 2 ? item.c : item.p[0]!;
    return { item, d: depth(cam, world(c)) };
  });
  if (!shadow) placed.sort((a, b) => a.d - b.d);
  const s = cam.s;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const { item } of placed) {
    if (shadow) {
      ctx.fillStyle = '#000';
      ctx.strokeStyle = '#000';
      if (item.t === 0) {
        pathOf(ctx, item.a.map(P));
        ctx.fill();
        pathOf(ctx, item.b.map(P));
        ctx.fill();
      } else if (item.t === 1) {
        ctx.lineWidth = Math.max(0.6, item.w * s * k);
        ctx.beginPath();
        item.p.forEach((p, i) => (i ? ctx.lineTo(...P(p)) : ctx.moveTo(...P(p))));
        ctx.stroke();
      } else if (item.t === 2) {
        const [x, y] = P(item.c);
        ctx.beginPath();
        ctx.ellipse(x, y, item.r * s * k * 1.05, item.r * s * k * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        pathOf(ctx, item.p.map(P));
        ctx.fill();
      }
      continue;
    }
    if (item.t === 0) {
      const halves = [{ h: item.a, n: item.na }, { h: item.b, n: item.nb }]
        .map((x) => ({ ...x, d: depth(cam, world(x.h[Math.floor(x.h.length * 0.3)]!)) }))
        .sort((x, y) => x.d - y.d);
      const b0 = P(item.rib[0]!);
      const b1 = P(item.rib[item.rib.length - 1]!);
      let mid: RGB = item.col;
      for (const { h, n } of halves) {
        // Shade along the leaf by its curve, darker into the base.
        const g = ctx.createLinearGradient(b0[0], b0[1], b1[0], b1[1]);
        g.addColorStop(0, css(mix(shade(item.col, light(n[0]!, cam, item.mat, item.ao)), [0, 0, 0], 0.45)));
        LEAF_STOPS.forEach((t, q) => {
          const c = shade(item.col, light(n[q]!, cam, item.mat, item.ao));
          if (q === 1) mid = c;
          g.addColorStop(t, css(t < 0.3 ? mix(c, [0, 0, 0], 0.18) : c));
        });
        pathOf(ctx, h.map(P));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.lineWidth = Math.max(0.5, 0.22 * s);
        ctx.strokeStyle = css(mix(mid, [0, 0.02, 0], 0.55), 0.7);
        ctx.stroke();
      }
      const vein = css(mix(mid, [0.95, 1, 0.8], 0.35), 0.5);
      ctx.strokeStyle = vein;
      ctx.lineWidth = Math.max(0.4, 0.3 * s * k);
      ctx.beginPath();
      item.rib.forEach((p, i) => (i ? ctx.lineTo(...P(p)) : ctx.moveTo(...P(p))));
      if (item.veins.length) {
        for (let i = 0; i < item.veins.length; i += 2) {
          ctx.moveTo(...P(item.veins[i]!));
          ctx.lineTo(...P(item.veins[i + 1]!));
        }
      }
      ctx.stroke();
    } else if (item.t === 1) {
      const pts = item.p.map(P);
      const n = pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = item.p[i]!;
        const b = item.p[i + 1]!;
        const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const dl = Math.hypot(d[0], d[1], d[2]) || 1;
        const along = (LIGHT[0] * d[0] + LIGHT[1] * d[1] + LIGHT[2] * d[2]) / dl;
        const nrm: V3 = [LIGHT[0] - (d[0] / dl) * along, LIGHT[1] - (d[1] / dl) * along, LIGHT[2] - (d[2] / dl) * along];
        const lit = light(nrm, cam, null, item.ao);
        const c = shade(item.col, lit, 0.85);
        const w = (item.w + ((item.w1 ?? item.w) - item.w) * ((i + 0.5) / n)) * s * k;
        ctx.strokeStyle = css(c);
        ctx.lineWidth = Math.max(0.5, w);
        ctx.beginPath();
        ctx.moveTo(pts[i]![0], pts[i]![1]);
        ctx.lineTo(pts[i + 1]![0], pts[i + 1]![1]);
        ctx.stroke();
        if (w > 1.6) {
          ctx.strokeStyle = css(mix(c, [1, 1, 0.9], 0.25), 0.6);
          ctx.lineWidth = w * 0.35;
          ctx.beginPath();
          ctx.moveTo(pts[i]![0] - w * 0.2, pts[i]![1] - w * 0.1);
          ctx.lineTo(pts[i + 1]![0] - w * 0.2, pts[i + 1]![1] - w * 0.1);
          ctx.stroke();
        }
      }
    } else if (item.t === 2) {
      const c = world(item.c);
      const [x, y] = proj(cam, c);
      const r = item.r * s * k;
      const rz = item.rz ?? 1;
      const ry = r * Math.sqrt(cam.sp * cam.sp + rz * rz * cam.cp * cam.cp);
      // Where the sun hits the ball, on screen.
      const lx = LIGHT[0] * cam.cy - LIGHT[1] * cam.sy;
      const ly = (LIGHT[0] * cam.sy + LIGHT[1] * cam.cy) * cam.sp - LIGHT[2] * cam.cp;
      const hx = x + lx * r * 0.45;
      const hy = y + ly * ry * 0.45;
      const full = shade(item.col, light(LIGHT, cam, item.mat, 1));
      const g = ctx.createRadialGradient(hx, hy, 0, x, y, Math.max(r, ry) * 1.08);
      g.addColorStop(0, css(mix(full, [1, 1, 1], 0.08)));
      g.addColorStop(0.45, css(mix(full, item.col, 0.3)));
      g.addColorStop(0.8, css(mix(item.col, [0.05, 0.06, 0.12], 0.55)));
      g.addColorStop(1, css(mix(item.col, [0.02, 0.02, 0.05], 0.75)));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      if (item.ribs) {
        ctx.strokeStyle = css(item.ribCol ?? item.col, 0.5);
        ctx.lineWidth = Math.max(0.5, 0.6 * s * k);
        for (let q = 0; q < item.ribs; q++) {
          const al = (q / item.ribs) * Math.PI * 2;
          ctx.beginPath();
          let on = false;
          for (let j = 0; j <= 12; j++) {
            const th = (j / 12) * Math.PI;
            const nx = Math.sin(th) * Math.cos(al);
            const ny = Math.sin(th) * Math.sin(al);
            const nz = Math.cos(th) / rz;
            const vis = nx * cam.view[0] + ny * cam.view[1] + nz * cam.view[2] > 0.05;
            const p = proj(cam, [c[0] + nx * item.r * k, c[1] + ny * item.r * k, c[2] + Math.cos(th) * item.r * rz * k]);
            if (vis && on) ctx.lineTo(p[0], p[1]);
            else if (vis) ctx.moveTo(p[0], p[1]);
            on = vis;
          }
          ctx.stroke();
        }
      }
      if (item.mat.spec > 0.2) {
        ctx.fillStyle = `rgba(255,255,255,${0.55 * item.mat.spec})`;
        ctx.beginPath();
        ctx.ellipse(hx, hy, r * 0.22, ry * 0.16, -0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const lit = light(normalOf(item.p), cam, item.mat, item.ao);
      const c = shade(item.col, lit);
      pathOf(ctx, item.p.map(P));
      ctx.fillStyle = css(c);
      ctx.fill();
      ctx.lineWidth = Math.max(0.4, 0.15 * s);
      ctx.strokeStyle = css(mix(c, [0, 0, 0], 0.4), 0.5);
      ctx.stroke();
    }
  }
}

/** Screen bounds of a model, for sizing its sprite. */
function boundsOf(cam: Cam, model: Model, base: V3, k: number, shadow: boolean) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (p: V3, pad = 0) => {
    let w = clampBox([base[0] + p[0] * k, base[1] + p[1] * k, base[2] + p[2] * k]);
    if (shadow) w = shadowOf(w, HS);
    const x = px(cam, w);
    const y = py(cam, w);
    x0 = Math.min(x0, x - pad);
    y0 = Math.min(y0, y - pad);
    x1 = Math.max(x1, x + pad);
    y1 = Math.max(y1, y + pad);
  };
  for (const it of model.items) {
    if (it.t === 0) {
      it.a.forEach((p) => add(p));
      it.b.forEach((p) => add(p));
    } else if (it.t === 1 || it.t === 3) it.p.forEach((p) => add(p, 3 * cam.s));
    else add(it.c, it.r * k * cam.s * 1.2);
  }
  return { x0: Math.floor(x0) - 4, y0: Math.floor(y0) - 4, x1: Math.ceil(x1) + 4, y1: Math.ceil(y1) + 4 };
}

function sprite(cam: Cam, model: Model, base: V3, k: number, shadow: boolean): Sprite {
  const scale = shadow ? 0.5 : 1;
  const b = boundsOf(cam, model, base, k, shadow);
  const img = document.createElement('canvas');
  img.width = Math.max(1, Math.ceil((b.x1 - b.x0) * scale));
  img.height = Math.max(1, Math.ceil((b.y1 - b.y0) * scale));
  const ctx = img.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.translate(-b.x0, -b.y0);
  drawItems(ctx, cam, model, base, k, shadow);
  return { img, x: b.x0, y: b.y0, k: scale };
}

/* ------------------------------------------------------------- The box */

type Ctx = CanvasRenderingContext2D;

function quadPath(ctx: Ctx, cam: Cam, pts: readonly V3[]) {
  pathOf(ctx, pts.map((p) => proj(cam, p)));
}

/** Draws part of an image onto a 3D parallelogram: (sx,sy) at p0, +sw along pu, +sh along pv. */
function texture(ctx: Ctx, cam: Cam, img: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, p0: V3, pu: V3, pv: V3, clip: readonly V3[]) {
  const [x0, y0] = proj(cam, p0);
  const [xu, yu] = proj(cam, pu);
  const [xv, yv] = proj(cam, pv);
  const a = (xu - x0) / sw;
  const b = (yu - y0) / sw;
  const c = (xv - x0) / sh;
  const d = (yv - y0) / sh;
  ctx.save();
  quadPath(ctx, cam, clip);
  ctx.clip();
  ctx.setTransform(a, b, c, d, x0 - a * sx - c * sy, y0 - b * sx - d * sy);
  ctx.drawImage(img, sx, sy, sw, sh, sx, sy, sw, sh);
  ctx.restore();
}

/** Darkens a face by how much sun it gets. */
function lightFace(ctx: Ctx, cam: Cam, pts: readonly V3[], n: V3, extra = 1) {
  const l = light(n, cam, null, 1);
  const k = Math.min(1, extra * 0.92);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  quadPath(ctx, cam, pts);
  ctx.fillStyle = css([Math.min(1, l.k[0] * k), Math.min(1, l.k[1] * k), Math.min(1, l.k[2] * k)]);
  ctx.fill();
  ctx.restore();
}

const facing = (cam: Cam, n: V3) => n[0] * cam.view[0] + n[1] * cam.view[1] + n[2] * cam.view[2] > 0.01;

function bolt(ctx: Ctx, cam: Cam, p: V3, r: number) {
  const [x, y] = proj(cam, p);
  const R = r * cam.s;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.arc(x + R * 0.35, y + R * 0.4, R, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(x - R * 0.35, y - R * 0.4, 0, x, y, R);
  g.addColorStop(0, '#a49c92');
  g.addColorStop(0.5, '#5d554d');
  g.addColorStop(1, '#2a2522');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.fill();
}

function line(ctx: Ctx, cam: Cam, a: V3, b: V3, style: string, w: number) {
  const [x0, y0] = proj(cam, a);
  const [x1, y1] = proj(cam, b);
  ctx.strokeStyle = style;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function drawBox(ctx: Ctx, cam: Cam, cells: (string | null)[], holes: boolean) {
  const { wood, steel, soil } = textures();
  const s = cam.s;

  // Shadow on the ground.
  const foot: V3[] = [[-A, -A, 0], [A, -A, 0], [A, A, 0], [-A, A, 0]];
  const top: V3[] = foot.map((p) => shadowOf([p[0], p[1], HB], 0));
  const hull = [...foot, ...top].map((p) => proj(cam, p));
  // Blurred with a canvas shadow, which every browser supports: the shape itself is drawn far off to the side.
  const far = 100000;
  ctx.save();
  ctx.shadowOffsetX = far;
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 20 * s;
  ctx.fillStyle = '#000';
  convex(ctx, hull.map(([x, y]) => [x - far, y]));
  ctx.fill();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 4 * s;
  pathOf(ctx, ([[-A - 2, -A - 2, 0], [A + 2, -A - 2, 0], [A + 2, A + 2, 0], [-A - 2, A + 2, 0]] as V3[]).map((p) => {
    const [x, y] = proj(cam, p);
    return [x - far, y] as [number, number];
  }));
  ctx.fill();
  ctx.restore();

  // Outer walls: two boards each, steel brackets on the corners.
  const walls: { n: V3; c: (u: number, z: number) => V3; band: number }[] = [
    { n: [0, 1, 0], c: (u, z) => [-A + u, A, z], band: 0 },
    { n: [1, 0, 0], c: (u, z) => [A, A - u, z], band: 2 },
    { n: [0, -1, 0], c: (u, z) => [A - u, -A, z], band: 4 },
    { n: [-1, 0, 0], c: (u, z) => [-A, -A + u, z], band: 1 },
  ];
  for (const w of walls) {
    if (!facing(cam, w.n)) continue;
    const L = 2 * A;
    for (let b = 0; b < 2; b++) {
      const z0 = (HB / 2) * b;
      const z1 = z0 + HB / 2;
      const band = (w.band + b * 3) % 6;
      const pts = [w.c(0, z1), w.c(L, z1), w.c(L, z0), w.c(0, z0)];
      texture(ctx, cam, wood, 0, band * BAND, PLANK_LEN, BAND, w.c(0, z1), w.c(L, z1), w.c(0, z0), pts);
      lightFace(ctx, cam, pts, w.n);
      line(ctx, cam, w.c(0, z1 - 0.3), w.c(L, z1 - 0.3), 'rgba(255,225,180,0.12)', Math.max(1, 0.5 * s));
      line(ctx, cam, w.c(0, z0 + 0.3), w.c(L, z0 + 0.3), 'rgba(0,0,0,0.55)', Math.max(1, 0.9 * s));
    }
    // Steel corner brackets with bolts.
    for (const u0 of [0, L - 15]) {
      const pts = [w.c(u0, HB - 2.5), w.c(u0 + 15, HB - 2.5), w.c(u0 + 15, 2.5), w.c(u0, 2.5)];
      texture(ctx, cam, steel, 0, 0, 96, 96, w.c(u0, HB - 2.5), w.c(u0 + 15 * 2, HB - 2.5), w.c(u0, HB - 2.5 - 41), pts);
      lightFace(ctx, cam, pts, w.n, 1.05);
      quadPath(ctx, cam, pts);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = Math.max(1, 0.5 * s);
      ctx.stroke();
      for (const z of [HB * 0.27, HB * 0.73]) bolt(ctx, cam, w.c(u0 + 7.5, z), 1.6);
    }
  }

  // Soil, lit by the same sun when it was made.
  const soilPts: V3[] = [[-I, -I, HS], [I, -I, HS], [I, I, HS], [-I, I, HS]];
  texture(ctx, cam, soil, 0, 0, SOIL_PX, SOIL_PX, [-I, -I, HS], [I, -I, HS], [-I, I, HS], soilPts);

  ctx.save();
  quadPath(ctx, cam, soilPts);
  ctx.clip();
  // Damp, worked soil where plants grow.
  cells.forEach((g, cell) => {
    const [cx, cy] = cellXY(cell);
    if (!g && cell !== CENTER) return;
    const R = cell === CENTER ? 26 : 50;
    disc(ctx, cam, [cx, cy, HS], R, [[0, 'rgba(12,7,3,0.5)'], [0.55, 'rgba(14,9,5,0.3)'], [0.85, 'rgba(120,96,70,0.06)'], [1, 'rgba(0,0,0,0)']]);
  });
  // Open cells: a dug hole to plant in, or a ring of stones to keep it clear.
  cells.forEach((g, cell) => {
    if (g || cell === CENTER) return;
    const [cx, cy] = cellXY(cell);
    if (holes) hole(ctx, cam, [cx, cy, HS]);
    else stones(ctx, cam, [cx, cy, HS], cell);
  });
  // The walls shade the soil along their foot, and cast the sun's shadow.
  const inner: [V3, V3][] = [[[-I, -I, HB], [I, -I, HB]], [[I, -I, HB], [I, I, HB]], [[I, I, HB], [-I, I, HB]], [[-I, I, HB], [-I, -I, HB]]];
  ctx.fillStyle = 'rgba(6,8,18,0.5)';
  for (const [a, b] of inner) {
    const pts = [[a[0], a[1], HS], [b[0], b[1], HS], shadowOf(b, HS), shadowOf(a, HS)] as V3[];
    quadPath(ctx, cam, pts);
    ctx.fill();
  }
  for (const [a, b] of inner) {
    const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, HS];
    const inward: V3 = [mid[0] * (1 - 16 / I), mid[1] * (1 - 16 / I), HS];
    const [x0, y0] = proj(cam, mid);
    const [x1, y1] = proj(cam, inward);
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    quadPath(ctx, cam, soilPts);
    ctx.fill();
  }
  ctx.restore();

  // Inner faces of the walls, above the soil.
  const innerFaces: { n: V3; pts: V3[]; u: [V3, V3]; band: number }[] = [
    { n: [0, 1, 0], pts: [[-I, -I, HB], [I, -I, HB], [I, -I, HS], [-I, -I, HS]], u: [[-I, -I, HB], [I, -I, HB]], band: 3 },
    { n: [-1, 0, 0], pts: [[I, -I, HB], [I, I, HB], [I, I, HS], [I, -I, HS]], u: [[I, -I, HB], [I, I, HB]], band: 5 },
    { n: [0, -1, 0], pts: [[I, I, HB], [-I, I, HB], [-I, I, HS], [I, I, HS]], u: [[I, I, HB], [-I, I, HB]], band: 2 },
    { n: [1, 0, 0], pts: [[-I, I, HB], [-I, -I, HB], [-I, -I, HS], [-I, I, HS]], u: [[-I, I, HB], [-I, -I, HB]], band: 0 },
  ];
  for (const f of innerFaces) {
    if (!facing(cam, f.n)) continue;
    const [p0, pu] = f.u;
    texture(ctx, cam, wood, 0, f.band * BAND, PLANK_LEN, BAND, p0, pu, [p0[0], p0[1], p0[2] - (HB - HS) * 2.2], f.pts);
    lightFace(ctx, cam, f.pts, f.n, 0.85);
    // Darker down by the soil.
    const [x0, y0] = proj(cam, f.pts[0]!);
    const [x1, y1] = proj(cam, f.pts[3]!);
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g;
    quadPath(ctx, cam, f.pts);
    ctx.fill();
  }

  // Rim: four mitred cap boards.
  const rims: { pts: V3[]; p0: V3; pu: V3; pv: V3; band: number }[] = [
    { pts: [[-A, -A, HB], [A, -A, HB], [I, -I, HB], [-I, -I, HB]], p0: [-A, -A, HB], pu: [A, -A, HB], pv: [-A, -A + T * 1.25, HB], band: 1 },
    { pts: [[A, -A, HB], [A, A, HB], [I, I, HB], [I, -I, HB]], p0: [A, -A, HB], pu: [A, A, HB], pv: [A - T * 1.25, -A, HB], band: 3 },
    { pts: [[A, A, HB], [-A, A, HB], [-I, I, HB], [I, I, HB]], p0: [A, A, HB], pu: [-A, A, HB], pv: [A, A - T * 1.25, HB], band: 5 },
    { pts: [[-A, A, HB], [-A, -A, HB], [-I, -I, HB], [-I, I, HB]], p0: [-A, A, HB], pu: [-A, -A, HB], pv: [-A + T * 1.25, A, HB], band: 4 },
  ];
  for (const r of rims) {
    texture(ctx, cam, wood, 0, r.band * BAND, PLANK_LEN, BAND, r.p0, r.pu, r.pv, r.pts);
    lightFace(ctx, cam, r.pts, [0, 0, 1], 1.02);
  }
  // Joints and edges catching the light.
  ctx.lineCap = 'round';
  for (const [a, b] of [[[-A, -A, HB], [-I, -I, HB]], [[A, -A, HB], [I, -I, HB]], [[A, A, HB], [I, I, HB]], [[-A, A, HB], [-I, I, HB]]] as [V3, V3][]) {
    line(ctx, cam, a, b, 'rgba(0,0,0,0.6)', Math.max(1, 0.9 * s));
  }
  for (const [a, b] of inner) line(ctx, cam, a, b, 'rgba(0,0,0,0.55)', Math.max(1, 1.1 * s));
  const outerTop: [V3, V3, V3][] = [
    [[-A, -A, HB], [A, -A, HB], [0, -1, 0]], [[A, -A, HB], [A, A, HB], [1, 0, 0]], [[A, A, HB], [-A, A, HB], [0, 1, 0]], [[-A, A, HB], [-A, -A, HB], [-1, 0, 0]],
  ];
  for (const [a, b, n] of outerTop) {
    if (!facing(cam, n)) continue;
    const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1]) > 0;
    line(ctx, cam, a, b, lit ? 'rgba(255,226,180,0.35)' : 'rgba(255,226,180,0.14)', Math.max(1, 0.6 * s));
  }
  // Steel caps on the corners of the rim.
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as [number, number][]) {
    const c: V3 = [sx * (A - 11), sy * (A - 11), HB + 0.4];
    const pts: V3[] = [[c[0] - 11, c[1] - 11, c[2]], [c[0] + 11, c[1] - 11, c[2]], [c[0] + 11, c[1] + 11, c[2]], [c[0] - 11, c[1] + 11, c[2]]];
    texture(ctx, cam, steel, 0, 0, 96, 96, pts[0]!, [pts[0]![0] + 40, pts[0]![1], c[2]], [pts[0]![0], pts[0]![1] + 40, c[2]], pts);
    lightFace(ctx, cam, pts, [0, 0, 1], 1.05);
    quadPath(ctx, cam, pts);
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = Math.max(1, 0.5 * s);
    ctx.stroke();
    bolt(ctx, cam, [c[0] - sx * 3, c[1] - sy * 3, c[2]], 1.8);
  }
}

/** The sun's direction on screen, for placing highlights. */
function sunOnScreen(cam: Cam): [number, number] {
  return [LIGHT[0] * cam.cy - LIGHT[1] * cam.sy, (LIGHT[0] * cam.sy + LIGHT[1] * cam.cy) * cam.sp - LIGHT[2] * cam.cp];
}

function pebble(ctx: Ctx, cam: Cam, p: V3, r: number, tone: number) {
  const sh = proj(cam, shadowOf([p[0], p[1], p[2] + r * 0.9], HS));
  const [x, y] = proj(cam, [p[0], p[1], p[2] + r * 0.45]);
  const R = r * cam.s;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse((x + sh[0]) / 2, (y + sh[1]) / 2 + R * 0.25, R * 1.1, R * 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
  const [lx, ly] = sunOnScreen(cam);
  const g = ctx.createRadialGradient(x + lx * R * 0.5, y + ly * R * 0.5, 0, x, y, R * 1.1);
  const c = (k: number) => `rgb(${Math.round(tone * k * 1.04)},${Math.round(tone * k)},${Math.round(tone * k * 0.92)})`;
  g.addColorStop(0, c(1.45));
  g.addColorStop(0.55, c(0.95));
  g.addColorStop(1, c(0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, R, R * (0.62 + 0.25 * cam.sp), 0, 0, Math.PI * 2);
  ctx.fill();
}

/** A ring of stones: nothing grows here. */
function stones(ctx: Ctx, cam: Cam, c: V3, seed: number) {
  const n = 12;
  const pts: { p: V3; r: number; tone: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + seed;
    const j = Math.sin(i * 12.9898 + seed * 78.233) * 0.5 + 0.5;
    const R = 21 + j * 3;
    pts.push({ p: [c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R, c[2]], r: 2.4 + j * 1.4, tone: 92 + j * 40 });
  }
  pts.sort((a, b) => depth(cam, a.p) - depth(cam, b.p)).forEach((q) => pebble(ctx, cam, q.p, q.r, q.tone));
}

/** A freshly dug planting hole, with loose soil heaped around it. */
function hole(ctx: Ctx, cam: Cam, c: V3) {
  disc(ctx, cam, c, 22, [[0, 'rgba(0,0,0,0)'], [0.4, 'rgba(0,0,0,0)'], [0.55, 'rgba(160,126,92,0.3)'], [0.78, 'rgba(120,94,68,0.14)'], [1, 'rgba(0,0,0,0)']]);
  disc(ctx, cam, c, 10, [[0, 'rgba(4,2,1,0.95)'], [0.65, 'rgba(10,6,3,0.85)'], [1, 'rgba(24,15,9,0)']]);
  const [lx, ly] = sunOnScreen(cam);
  const [x, y] = proj(cam, c);
  const R = 8 * cam.s;
  // The far wall of the hole catches the sun.
  ctx.strokeStyle = 'rgba(150,118,86,0.45)';
  ctx.lineWidth = Math.max(1, 1.4 * cam.s);
  ctx.beginPath();
  ctx.ellipse(x, y, R, R * cam.sp, 0, Math.atan2(-ly, -lx) - 1.1, Math.atan2(-ly, -lx) + 1.1);
  ctx.stroke();
}

function convex(ctx: Ctx, pts: [number, number][]) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const crossZ = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && crossZ(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && crossZ(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  pathOf(ctx, [...lower.slice(0, -1), ...upper.slice(0, -1)]);
}

/** Sets the transform so a unit circle maps onto a horizontal circle in the world. */
function groundTransform(ctx: Ctx, cam: Cam, c: V3, R: number) {
  const [x, y] = proj(cam, c);
  ctx.transform(cam.cy * cam.s * R, cam.sy * cam.sp * cam.s * R, -cam.sy * cam.s * R, cam.cy * cam.sp * cam.s * R, x, y);
}

function disc(ctx: Ctx, cam: Cam, c: V3, R: number, stops: [number, string][]) {
  ctx.save();
  groundTransform(ctx, cam, c, R);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function ring(ctx: Ctx, cam: Cam, c: V3, R: number, style: string, w: number, dash?: number[]) {
  ctx.save();
  groundTransform(ctx, cam, c, R);
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.restore();
  ctx.strokeStyle = style;
  ctx.lineWidth = w;
  if (dash) ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

/* ------------------------------------------------------------- The scene */

/** Points the view must always contain: the box and room above it for tall plants. */
function fitPoints(): V3[] {
  const pts: V3[] = [];
  for (const x of [-A, A]) for (const y of [-A, A]) for (const z of [0, HB]) pts.push([x, y, z]);
  for (const x of [-CELL, 0, CELL]) for (const y of [-CELL, 0, CELL]) pts.push([x, y, HS + (y < 0 ? 88 : 60)]);
  return pts;
}
const FIT = fitPoints();

function extent(cam: Cam) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of FIT) {
    const x = px(cam, p);
    const y = py(cam, p);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

/** Height over width of the default view, plus a margin. */
export const ASPECT = (() => {
  const e = extent(camera(YAW, PITCH));
  return (e.y1 - e.y0 + 26) / (e.x1 - e.x0 + 16);
})();

export class Scene {
  private ctx: CanvasRenderingContext2D;
  private W = 0;
  private H = 0;
  dpr = 1;
  cam = camera(YAW, PITCH);
  /** Orbit offsets from the resting view, with spring velocities. */
  orbit = { yaw: 0, pitch: 0, vy: 0, vp: 0, held: false };
  input: SceneInput = { kind: 'other', cells: Array(9).fill(null), center: null, focus: null, holes: false, slot: null, wins: [], reduced: false };
  private camKey = '';
  private layer: HTMLCanvasElement | null = null;
  private layerKey = '';
  private shadowLayer: HTMLCanvasElement | null = null;
  private grown = new Map<number, Grown>();
  /** When each cell's plant started growing, for the grow-in animation. */
  private born = new Map<number, { key: string; at: number }>();
  private seen = false;
  /** Set by the caller's loop: only the wind is moving. */
  calm = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(cssW: number, dpr: number) {
    const W = Math.round(cssW * dpr);
    const H = Math.round(cssW * ASPECT * dpr);
    if (W === this.W && H === this.H) return;
    this.W = W;
    this.H = H;
    this.dpr = dpr;
    this.canvas.width = W;
    this.canvas.height = H;
    this.camKey = '';
  }

  /** Frees the cached layers while the planter is off screen; they are redrawn when needed. */
  release() {
    this.grown.clear();
    this.layer = null;
    this.shadowLayer = null;
    this.layerKey = '';
  }

  /** Marks the planter as on screen for the first time, which starts the plants growing. */
  show(now: number) {
    if (this.seen) return;
    this.seen = true;
    for (const b of this.born.values()) b.at = now;
  }

  private updateCam() {
    const yaw = YAW + this.orbit.yaw;
    const pitch = PITCH + this.orbit.pitch;
    const c = camera(yaw, pitch);
    const e = extent(c);
    const s = Math.min((this.W - 16 * this.dpr) / (e.x1 - e.x0), (this.H - 26 * this.dpr) / (e.y1 - e.y0));
    const ox = this.W / 2 - ((e.x0 + e.x1) / 2) * s;
    const oy = this.H / 2 - ((e.y0 + e.y1) / 2) * s + 5 * this.dpr;
    this.cam = camera(yaw, pitch, s, ox, oy);
    const key = `${this.W}|${this.H}|${yaw.toFixed(4)}|${pitch.toFixed(4)}`;
    if (key !== this.camKey) {
      this.camKey = key;
      this.layerKey = '';
      this.grown.clear();
    }
  }

  /** CSS pixel position of the sign in front of a cell. */
  anchor(cell: number): [number, number] {
    const [cx, cy] = cellXY(cell);
    const [x, y] = proj(this.cam, [cx, cy + CELL * 0.36, HS]);
    return [x / this.dpr, y / this.dpr];
  }

  /** The cell under a CSS pixel position, judged a little above the soil. */
  hit(x: number, y: number): number | null {
    const p = unproject(this.cam, x * this.dpr, y * this.dpr, HS + 14);
    if (Math.abs(p[0]) > I || Math.abs(p[1]) > I) return null;
    const col = Math.min(2, Math.floor((p[0] + I) / CELL));
    const row = Math.min(2, Math.floor((p[1] + I) / CELL));
    return row * 3 + col;
  }

  private model(cell: number, key: string): Grown {
    const have = this.grown.get(cell);
    if (have && have.key === key) return have;
    const { kind, cells, center } = this.input;
    let model: Model;
    let k = 1;
    if (cell === CENTER) {
      model = center ? buildPlant(kind, center, 'grown') : buildSeedling();
      k = center ? 1.05 : 1.9;
    } else {
      model = buildPlant(kind, cells[cell]!, String(cell));
      k = PLANT_K;
    }
    const [cx, cy] = cellXY(cell);
    const base: V3 = [cx, cy, HS];
    const g: Grown = { key, model: { ...model, crown: model.crown * k }, plant: sprite(this.cam, model, base, k, false), shadow: sprite(this.cam, model, base, k, true) };
    this.grown.set(cell, g);
    return g;
  }

  /** Draws a frame. Returns 2 while something is moving, 1 if only the wind is, 0 when still. */
  render(now: number): number {
    if (!this.W) return 0;
    const { cells, focus, slot, wins, reduced, kind, center } = this.input;
    this.springOrbit(reduced);
    this.updateCam();
    const cam = this.cam;
    const ctx = this.ctx;
    let busy = this.orbit.held || Math.abs(this.orbit.yaw) > 1e-4 || Math.abs(this.orbit.pitch) > 1e-4;

    // Static layer: box and soil.
    const occ = cells.map((g, i) => (i === CENTER ? 'c' : g ? '1' : '0')).join('') + (this.input.holes ? 'h' : '');
    if (this.layerKey !== `${this.camKey}|${occ}`) {
      this.layerKey = `${this.camKey}|${occ}`;
      this.layer ??= document.createElement('canvas');
      this.layer.width = this.W;
      this.layer.height = this.H;
      const l = this.layer.getContext('2d')!;
      l.clearRect(0, 0, this.W, this.H);
      drawBox(l, cam, cells, this.input.holes);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.drawImage(this.layer!, 0, 0);

    // Which plants grow, and how far along they are.
    const plants: { cell: number; key: string; g: number }[] = [];
    for (let cell = 0; cell < 9; cell++) {
      const key = cell === CENTER ? `c|${kind}|${center ?? ''}` : cells[cell] ? `${kind}|${cells[cell]}` : '';
      if (!key) {
        this.born.delete(cell);
        continue;
      }
      let b = this.born.get(cell);
      if (!b || b.key !== key) {
        b = { key, at: this.seen ? now : Infinity };
        this.born.set(cell, b);
      }
      const delay = cell === CENTER ? 0 : 60 * cell;
      const t = reduced ? 1 : clamp01((now - b.at - delay) / (cell === CENTER && center ? 1100 : 750));
      if (t < 1) busy = true;
      if (t <= 0) continue;
      plants.push({ cell, key, g: easeBack(t) });
    }

    // Wind: gusts roll across the box from the left.
    const t = now / 1000;
    const sway = (cell: number) => {
      if (reduced) return 0;
      const [cx, cy] = cellXY(cell);
      const ph = cx * 0.006 + cy * 0.002;
      const gust = Math.pow(Math.max(0, Math.sin(t * 0.45 - ph * 3)), 6);
      return (Math.sin(t * 1.3 - ph * 4 + cell) * 0.012 + Math.sin(t * 2.9 + cell * 1.7) * 0.005 + gust * 0.045) * (cell === CENTER ? 1.6 : 1);
    };

    // Shadows, gathered first so overlaps don't double up.
    this.shadowLayer ??= document.createElement('canvas');
    const sl = this.shadowLayer;
    if (sl.width !== this.W || sl.height !== this.H) {
      sl.width = this.W;
      sl.height = this.H;
    }
    const sc = sl.getContext('2d')!;
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.clearRect(0, 0, this.W, this.H);
    const D0 = proj(cam, [0, 0, HS]);
    const D1 = proj(cam, shadowOf([0, 0, HS + 1], HS));
    const Dx = D1[0] - D0[0];
    const Dy = D1[1] - D0[1];
    const DD = Dx * Dx + Dy * Dy || 1;
    for (const p of plants) {
      const gr = this.model(p.cell, p.key);
      const [cx, cy] = cellXY(p.cell);
      const [bx, by] = proj(cam, [cx, cy, HS]);
      // The shadow leans with the plant: points further along the shadow came from higher up.
      const al = (sway(p.cell) * cam.cp * cam.s) / DD;
      sc.setTransform(1, 0, 0, 1, 0, 0);
      sc.translate(bx, by);
      sc.transform(1 + al * Dx, 0, al * Dy, 1, 0, 0);
      sc.scale(p.g, p.g);
      const sh = gr.shadow;
      sc.drawImage(sh.img, sh.x - bx, sh.y - by, sh.img.width / sh.k, sh.img.height / sh.k);
    }
    ctx.save();
    quadPath(ctx, cam, [[-I, -I, HS], [I, -I, HS], [I, I, HS], [-I, I, HS]]);
    ctx.clip();
    ctx.globalAlpha = 0.5;
    ctx.drawImage(sl, 0, 0);
    ctx.restore();

    // Rings under the clone being pointed at in the list.
    if (focus) {
      cells.forEach((g, cell) => {
        if (g !== focus || cell === CENTER) return;
        const [cx, cy] = cellXY(cell);
        disc(ctx, cam, [cx, cy, HS], 56, [[0, 'rgba(255,214,120,0)'], [0.75, 'rgba(255,214,120,0.06)'], [1, 'rgba(255,214,120,0.28)']]);
        ring(ctx, cam, [cx, cy, HS], 56, 'rgba(255,220,140,0.95)', Math.max(1.5, 1.4 * cam.s));
      });
    }

    // Plants, back to front, bent by the wind.
    const order = plants.map((p) => ({ ...p, d: depth(cam, [...cellXY(p.cell), HS] as V3) })).sort((a, b) => a.d - b.d);
    for (const p of order) {
      const gr = this.model(p.cell, p.key);
      const [cx, cy] = cellXY(p.cell);
      const [bx, by] = proj(cam, [cx, cy, HS]);
      const dim = focus && p.cell !== CENTER && cells[p.cell] !== focus;
      if (dim) gr.dim ??= dimmed(gr.plant.img);
      ctx.save();
      ctx.translate(bx, by);
      ctx.transform(1, 0, -sway(p.cell), 1, 0, 0);
      ctx.scale(p.g, p.g);
      ctx.drawImage(dim ? gr.dim! : gr.plant.img, gr.plant.x - bx, gr.plant.y - by);
      ctx.restore();
    }

    // When the seedling has grown, a ripple of gold runs out over the soil.
    const cb = this.born.get(CENTER);
    if (center && cb && !reduced) {
      const u = (now - cb.at) / 1400;
      if (u > 0 && u < 1) {
        busy = true;
        for (const lag of [0, 0.18]) {
          const v = clamp01((u - lag) / (1 - lag));
          if (v > 0 && v < 1) ring(ctx, cam, [0, 0, HS], 12 + v * 70, `rgba(255,214,120,${(1 - v) * 0.85})`, Math.max(1, (2.2 - v * 1.6) * cam.s));
        }
      }
    }

    // Gene flows for one slot: each neighbour's gene arcs into the seedling.
    if (slot !== null) {
      busy = true;
      this.flows(now, slot, wins, reduced);
    }
    return busy ? 2 : reduced ? 0 : 1;
  }

  private flows(now: number, slot: number, wins: string[], reduced: boolean) {
    const { cells } = this.input;
    const cam = this.cam;
    const ctx = this.ctx;
    const s = cam.s;
    const end: V3 = [0, 0, HS + 9];
    const arcs: { pts: [number, number][]; gene: string; win: boolean; cell: number }[] = [];
    cells.forEach((g, cell) => {
      if (!g || cell === CENTER) return;
      const gene = g[slot]!;
      const gr = this.grown.get(cell);
      const [cx, cy] = cellXY(cell);
      const start: V3 = [cx, cy, HS + (gr?.model.crown ?? 30)];
      const dist = Math.hypot(cx, cy);
      // Bend each arc to one side, so arcs from opposite cells don't overlap on screen.
      const side = (cell === 1 || cell === 5 || cell === 0 || cell === 8 ? 1 : -1) * dist * 0.28;
      const ctrl: V3 = [cx * 0.45 - (cy / (dist || 1)) * side, cy * 0.45 + (cx / (dist || 1)) * side, Math.max(start[2], end[2]) + 26 + dist * 0.12];
      const pts: [number, number][] = [];
      for (let i = 0; i <= 32; i++) {
        const u = i / 32;
        const a = (1 - u) * (1 - u);
        const b = 2 * u * (1 - u);
        const c = u * u;
        pts.push(proj(cam, [start[0] * a + ctrl[0] * b + end[0] * c, start[1] * a + ctrl[1] * b + end[1] * c, start[2] * a + ctrl[2] * b + end[2] * c]));
      }
      arcs.push({ pts, gene, win: wins.includes(gene), cell });
    });
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const stroke = (pts: [number, number][]) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
    };
    // Losers first, faint and dashed; winners on top, solid.
    for (const a of arcs.filter((x) => !x.win)) {
      ctx.setLineDash([3 * s, 4 * s]);
      ctx.strokeStyle = css(GENE_COL[a.gene]!, 0.45);
      ctx.lineWidth = Math.max(1, WEIGHT[a.gene]! * 1.6 * s);
      stroke(a.pts);
    }
    ctx.setLineDash([]);
    for (const a of arcs.filter((x) => x.win)) {
      const col = mix(GENE_COL[a.gene]!, [1, 1, 1], 0.2);
      ctx.strokeStyle = css(col, 0.22);
      ctx.lineWidth = WEIGHT[a.gene]! * 7 * s;
      stroke(a.pts);
      ctx.strokeStyle = css(col, 0.95);
      ctx.lineWidth = Math.max(1.5, WEIGHT[a.gene]! * 2.6 * s);
      stroke(a.pts);
    }
    // Beads carry the letters. Losing genes fade out before they land.
    const period = 1500;
    const font = `700 ${Math.round(8.5 * s)}px 'Roboto Mono', ui-monospace, monospace`;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const a of arcs) {
      const phase = reduced ? 0.18 : ((now + a.cell * 173) % period) / period;
      const u = a.win ? phase : phase * 0.8;
      const fade = a.win ? 1 : 1 - clamp01((phase - 0.55) / 0.45);
      if (fade <= 0) continue;
      const i = Math.min(31, Math.floor(u * 32));
      const f = u * 32 - i;
      const p0 = a.pts[i]!;
      const p1 = a.pts[i + 1]!;
      const x = p0[0] + (p1[0] - p0[0]) * f;
      const y = p0[1] + (p1[1] - p0[1]) * f;
      const R = (a.win ? 7.2 : 6) * s * (0.75 + 0.35 * WEIGHT[a.gene]!);
      ctx.globalAlpha = fade * (a.win ? 1 : 0.75);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(x + 1 * s, y + 1.5 * s, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isRed(a.gene) ? '#b2432f' : '#66922b';
      ctx.beginPath();
      ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = Math.max(1, 0.8 * s);
      ctx.strokeStyle = a.win ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.25)';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(a.gene, x, y + 0.5 * s);
    }
    ctx.globalAlpha = 1;
    // Where the winners land, rings spread over the soil.
    if (!reduced) {
      wins.forEach((g, i) => {
        const ph = ((now + i * 400) % period) / period;
        ring(ctx, this.cam, [0, 0, HS], 8 + ph * 30, css(mix(GENE_COL[g]!, [1, 1, 1], 0.55), (1 - ph) * 0.9), Math.max(1, 1.2 * s));
      });
    }
    ctx.restore();
  }

  private springOrbit(reduced: boolean) {
    const o = this.orbit;
    if (o.held) return;
    if (reduced) {
      o.yaw = 0;
      o.pitch = 0;
      return;
    }
    // A soft spring back to the resting view.
    o.vy = (o.vy - o.yaw * 0.06) * 0.82;
    o.vp = (o.vp - o.pitch * 0.06) * 0.82;
    o.yaw += o.vy;
    o.pitch += o.vp;
    if (Math.abs(o.yaw) < 1e-4 && Math.abs(o.vy) < 1e-4) o.yaw = o.vy = 0;
    if (Math.abs(o.pitch) < 1e-4 && Math.abs(o.vp) < 1e-4) o.pitch = o.vp = 0;
  }
}
