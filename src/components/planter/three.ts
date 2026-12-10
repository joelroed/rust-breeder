/**
 * A tiny 3D toolkit for the planter: vectors, an orthographic camera and
 * the lighting model. World units: x to the right, y towards the viewer,
 * z up. The sun is fixed in the world, so turning the planter moves the
 * shadows and highlights the way a real object would.
 */

export type V3 = [number, number, number];
export type RGB = [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const Z: V3 = [0, 0, 1];

/** Rotates v around a unit axis (Rodrigues). */
export function rot(v: V3, axis: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = dot(axis, v) * (1 - c);
  const x = cross(axis, v);
  return [v[0] * c + x[0] * s + axis[0] * k, v[1] * c + x[1] * s + axis[1] * k, v[2] * c + x[2] * s + axis[2] * k];
}

/** Direction towards the sun: high on the left, a little in front, so shadows fall back and to the right. */
export const LIGHT: V3 = norm([-0.62, 0.3, 0.72]);
const SUN: RGB = [1.1, 0.98, 0.8];
const SKY: RGB = [0.3, 0.35, 0.46];
const BOUNCE: RGB = [0.09, 0.07, 0.05];

/** Orthographic camera, turned by yaw around z and tilted down by pitch. */
export interface Cam {
  yaw: number;
  pitch: number;
  /** Device pixels per world unit, and the screen position of the world origin. */
  s: number;
  ox: number;
  oy: number;
  cy: number;
  sy: number;
  cp: number;
  sp: number;
  /** Unit vector from the scene towards the camera. */
  view: V3;
}

export function camera(yaw: number, pitch: number, s = 1, ox = 0, oy = 0): Cam {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return { yaw, pitch, s, ox, oy, cy, sy, cp, sp, view: [cp * sy, cp * cy, sp] };
}

export const px = (c: Cam, p: V3) => c.ox + (p[0] * c.cy - p[1] * c.sy) * c.s;
export const py = (c: Cam, p: V3) => c.oy + ((p[0] * c.sy + p[1] * c.cy) * c.sp - p[2] * c.cp) * c.s;
/** Bigger is closer to the camera. */
export const depth = (c: Cam, p: V3) => (p[0] * c.sy + p[1] * c.cy) * c.cp + p[2] * c.sp;

/** Screen x and y of a world point. */
export function proj(c: Cam, p: V3): [number, number] {
  return [px(c, p), py(c, p)];
}

/** Where a screen point lands on the horizontal plane at height z. */
export function unproject(c: Cam, x: number, y: number, z: number): V3 {
  const X = (x - c.ox) / c.s;
  const Y = ((y - c.oy) / c.s + z * c.cp) / c.sp;
  return [X * c.cy + Y * c.sy, -X * c.sy + Y * c.cy, z];
}

/** The point's shadow on the horizontal plane at height h. */
export function shadowOf(p: V3, h: number): V3 {
  const k = (p[2] - h) / LIGHT[2];
  return [p[0] - LIGHT[0] * k, p[1] - LIGHT[1] * k, h];
}

/** Normal of a polygon (Newell's method), unnormalised direction made unit. */
export function normalOf(pts: readonly V3[]): V3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return norm([x, y, z]);
}

export interface Mat {
  /** How much light shines through when the sun is behind the surface. */
  trans: number;
  spec: number;
  gloss: number;
}

/** Light reaching a surface, before its own colour. ao darkens crevices. */
export function light(n: V3, cam: Cam, mat: Mat | null, ao: number): { k: RGB; spec: number } {
  let nn = n;
  if (dot(n, cam.view) < 0) nn = [-n[0], -n[1], -n[2]];
  const ndl = dot(nn, LIGHT);
  const diff = Math.max(0, ndl);
  const through = mat && ndl < 0 ? -ndl * mat.trans : 0;
  const sky = 0.75 + 0.25 * nn[2];
  const k: RGB = [
    (SKY[0] * sky + BOUNCE[0]) * ao + SUN[0] * diff * (0.35 + 0.65 * ao) + through * 0.9,
    (SKY[1] * sky + BOUNCE[1]) * ao + SUN[1] * diff * (0.35 + 0.65 * ao) + through * 1.0,
    (SKY[2] * sky + BOUNCE[2]) * ao + SUN[2] * diff * (0.35 + 0.65 * ao) + through * 0.35,
  ];
  let spec = 0;
  if (mat && mat.spec > 0 && ndl > 0) {
    const h = norm([LIGHT[0] + cam.view[0], LIGHT[1] + cam.view[1], LIGHT[2] + cam.view[2]]);
    spec = Math.pow(Math.max(0, dot(nn, h)), mat.gloss) * mat.spec;
  }
  return { k, spec };
}

const ch = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
/** Gently compress highlights so bright sunlit leaves keep their colour. */
const tone = (v: number) => (v < 0.8 ? v : 0.8 + (1 - Math.exp(-(v - 0.8) * 2.2)) * 0.2 / 1);

export function css(c: RGB, a = 1): string {
  const r = ch(tone(c[0]));
  const g = ch(tone(c[1]));
  const b = ch(tone(c[2]));
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
}

/** Albedo lit by light(), plus specular. */
export function shade(col: RGB, l: { k: RGB; spec: number }, scale = 1): RGB {
  return [col[0] * l.k[0] * scale + l.spec, col[1] * l.k[1] * scale + l.spec, col[2] * l.k[2] * scale + l.spec * 0.95];
}

export function hsl(h: number, s: number, l: number): RGB {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Small, fast seeded generator (mulberry32 over a string hash). */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
