/**
 * Procedural textures, made once per page: weathered planks, rusty steel
 * and tilled soil. The soil is a height field lit by the same sun as the
 * rest of the scene, so its clods and pebbles cast light the right way.
 */
import { LIGHT, rng } from './three';

function hash(x: number, y: number, seed: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, octaves: number, seed: number) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y, seed + i * 17) * amp;
    norm += amp;
    x *= 2.03;
    y *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Plank bands stacked in one image, each BAND tall. */
export const PLANKS = 6;
export const BAND = 40;
export const PLANK_LEN = 512;

function makeWood(): HTMLCanvasElement {
  const W = PLANK_LEN;
  const H = BAND * PLANKS;
  const c = canvas(W, H);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let p = 0; p < PLANKS; p++) {
    const r = rng(`plank${p}`);
    const tint = [0.98 + r() * 0.12, 0.95 + r() * 0.1, 0.92 + r() * 0.12];
    const grey = 0.12 + r() * 0.22;
    const knots = Array.from({ length: 1 + Math.floor(r() * 2) }, () => ({ u: 40 + r() * (W - 80), v: 8 + r() * (BAND - 16), s: 2.2 + r() * 2.6 }));
    const ringScale = 0.16 + r() * 0.1;
    // Smooth parts of the grain, sampled every 4 pixels along the plank.
    const Q = W / 4 + 2;
    const warpG = new Float32Array(Q * BAND);
    const jitG = new Float32Array(Q * BAND);
    const blotchG = new Float32Array(Q * BAND);
    for (let y = 0; y < BAND; y++) {
      for (let q = 0; q < Q; q++) {
        const x = q * 4;
        warpG[y * Q + q] = 9 * fbm(x * 0.004 + p * 7, y * 0.03, 3, 11 + p);
        jitG[y * Q + q] = 0.3 * fbm(x * 0.01, y * 0.05, 2, 3 + p);
        blotchG[y * Q + q] = fbm(x * 0.012, y * 0.08, 3, 41 + p);
      }
    }
    const at = (g: Float32Array, x: number, y: number) => {
      const u = x / 4;
      const q = Math.floor(u);
      const f = u - q;
      return g[y * Q + q]! * (1 - f) + g[y * Q + q + 1]! * f;
    };
    for (let y = 0; y < BAND; y++) {
      for (let x = 0; x < W; x++) {
        let v = y + at(warpG, x, y);
        for (const k of knots) {
          const dx = (x - k.u) / (k.s * 3.2);
          const dy = (y - k.v) / k.s;
          v += 7 * Math.exp(-(dx * dx + dy * dy) * 0.6) * Math.sign(y - k.v || 1);
        }
        const ring = (v * ringScale + at(jitG, x, y)) % 1;
        const line = smooth(0.78, 0.96, ring) * 0.55 + smooth(0.96, 1, ring) * -0.3;
        const fibre = noise(x * 0.06, y * 1.3, 29 + p) * 0.16 + noise(x * 0.4, y * 2.5, 31 + p) * 0.08;
        const blotch = at(blotchG, x, y);
        let knotDark = 0;
        for (const k of knots) {
          const dx = (x - k.u) / (k.s * 1.1);
          const dy = (y - k.v) / (k.s * 0.8);
          const dd = dx * dx + dy * dy;
          knotDark = Math.max(knotDark, Math.exp(-dd * 0.9) * 0.75 + (dd > 1.5 && dd < 3.2 ? 0.15 : 0));
        }
        // Warm brown wood, greying where it has weathered.
        let rC = 0.56 - line * 0.2 - fibre * 0.5 + (blotch - 0.5) * 0.12;
        let gC = rC * 0.7;
        let bC = rC * 0.47;
        const w = clamp((blotch - 0.45) * 2.4) * grey + 0.12;
        const lum = (rC + gC + bC) / 3;
        rC = rC * (1 - w) + lum * 1.02 * w;
        gC = gC * (1 - w) + lum * 0.98 * w;
        bC = bC * (1 - w) + lum * 0.92 * w;
        const kd = 1 - knotDark * 0.7;
        // Darker towards the edges of the plank, where boards meet.
        const edge = 1 - 0.28 * Math.pow(Math.abs(y / (BAND - 1) - 0.5) * 2, 6);
        const i = ((p * BAND + y) * W + x) * 4;
        d[i] = 255 * clamp(rC * tint[0]! * kd * edge);
        d[i + 1] = 255 * clamp(gC * tint[1]! * kd * edge);
        d[i + 2] = 255 * clamp(bC * tint[2]! * kd * edge);
        d[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function makeSteel(): HTMLCanvasElement {
  const N = 96;
  const c = canvas(N, N);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(N, N);
  const d = img.data;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const rust = smooth(0.42, 0.7, fbm(x * 0.06, y * 0.06, 4, 5));
      const pit = noise(x * 0.5, y * 0.5, 9) > 0.8 ? 0.7 : 1;
      const streak = fbm(x * 0.15, y * 0.012, 2, 13) * 0.25;
      const steel = 0.3 + noise(x * 0.3, y * 0.3, 7) * 0.06 - streak * 0.3;
      const i = (y * N + x) * 4;
      d[i] = 255 * clamp((steel * (1 - rust) + (0.5 + streak * 0.2) * rust) * pit);
      d[i + 1] = 255 * clamp((steel * 0.98 * (1 - rust) + (0.25 + streak * 0.08) * rust) * pit);
      d[i + 2] = 255 * clamp((steel * 0.95 * (1 - rust) + 0.11 * rust) * pit);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** World units of soil the soil image covers, edge to edge. */
export const SOIL_PX = 512;

/** A smooth field, sampled coarsely and read back with bilinear filtering. */
function field(N: number, step: number, f: (x: number, y: number) => number) {
  const M = Math.ceil(N / step) + 2;
  const g = new Float32Array(M * M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) g[j * M + i] = f((i - 1) * step, (j - 1) * step);
  return (x: number, y: number) => {
    const u = x / step + 1;
    const v = y / step + 1;
    const i = Math.min(M - 2, Math.max(0, Math.floor(u)));
    const j = Math.min(M - 2, Math.max(0, Math.floor(v)));
    const fu = u - i;
    const fv = v - j;
    const a = g[j * M + i]!;
    const b = g[j * M + i + 1]!;
    const c = g[(j + 1) * M + i]!;
    const d = g[(j + 1) * M + i + 1]!;
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
  };
}

function makeSoil(): HTMLCanvasElement {
  const N = SOIL_PX;
  const c = canvas(N, N);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(N, N);
  const d = img.data;
  // A soft, uneven bed: broad swells, lit by the sun.
  const swell = field(N, 4, (x, y) => fbm(x * 0.0137 + 3.1, y * 0.0137 + 7.7, 4, 101) * 9);
  const wet = field(N, 8, (x, y) => smooth(0.38, 0.66, fbm(x * 0.01 + 9.2, y * 0.01 + 4.4, 3, 113)));
  const W = N + 2;
  const h = new Float32Array(W * W);
  for (let y = -1; y <= N; y++) {
    for (let x = -1; x <= N; x++) h[(y + 1) * W + x + 1] = swell(x, y) + noise(x * 0.07 + 1.3, y * 0.07 + 2.9, 103) * 1.6;
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = (y + 1) * W + x + 1;
      const dx = (h[k + 1]! - h[k - 1]!) * 0.5;
      const dy = (h[k + W]! - h[k - W]!) * 0.5;
      const nl = 1 / Math.hypot(dx, dy, 1);
      const ndl = (-dx * LIGHT[0] - dy * LIGHT[1] + LIGHT[2]) * nl;
      const lit = 0.5 + Math.max(0, ndl) * 0.62;
      const moist = wet(x, y);
      const grain = hash(x, y, 117) * 0.14;
      const i = (y * N + x) * 4;
      d[i] = 255 * clamp((0.2 - moist * 0.06 + grain * 0.12) * lit);
      d[i + 1] = 255 * clamp((0.145 - moist * 0.045 + grain * 0.09) * lit);
      d[i + 2] = 255 * clamp((0.1 - moist * 0.03 + grain * 0.06) * lit);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Crumbs and clods: each a lit lump with its own small shadow.
  const r = rng('crumbs');
  const lx = LIGHT[0];
  const ly = LIGHT[1];
  const col = (tone: number) => `rgb(${Math.round(tone * 1.12)},${Math.round(tone * 0.82)},${Math.round(tone * 0.58)})`;
  const lump = (x: number, y: number, rad: number, tone: number, sides: number) => {
    const pts: [number, number][] = [];
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const rr = rad * (0.75 + r() * 0.4);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.85]);
    }
    const draw = (ox: number, oy: number, k = 1) => {
      ctx.beginPath();
      pts.forEach(([px, py], q) => (q ? ctx.lineTo(x + ox + px * k, y + oy + py * k) : ctx.moveTo(x + ox + px * k, y + oy + py * k)));
      ctx.closePath();
      ctx.fill();
    };
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    draw(-lx * rad * 0.7, -ly * rad * 0.7);
    ctx.fillStyle = col(tone * 0.8);
    draw(0, 0);
    ctx.fillStyle = col(tone * 1.25);
    draw(lx * rad * 0.28, ly * rad * 0.28, 0.55);
  };
  for (let i = 0; i < 150; i++) lump(r() * N, r() * N, 2.5 + r() * 4, 44 + r() * 26, 7);
  for (let i = 0; i < 14000; i++) {
    const x = r() * N;
    const y = r() * N;
    const rad = 0.5 + Math.pow(r(), 4) * 2.2;
    const tone = 30 + r() * 46;
    if (rad < 1.2) {
      ctx.fillStyle = `rgba(0,0,0,0.35)`;
      ctx.fillRect(x - lx * rad, y - ly * rad, rad * 1.6, rad * 1.6);
      ctx.fillStyle = col(tone);
      ctx.fillRect(x, y, rad * 1.4, rad * 1.4);
    } else lump(x, y, rad, tone, 6);
  }

  // Pebbles, lit from the same side, and a little dry straw.
  for (let i = 0; i < 80; i++) {
    const x = r() * N;
    const y = r() * N;
    const big = r() < 0.15;
    const rx = big ? 3 + r() * 4 : 1 + r() * 2;
    const ry = rx * (0.6 + r() * 0.3);
    const a = r() * Math.PI;
    const g = 0.28 + r() * 0.22;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(rx * 0.35, ry * 0.45, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(-a);
    const grd = ctx.createRadialGradient(LIGHT[0] * rx * 0.6, LIGHT[1] * rx * 0.6, 0, 0, 0, rx * 1.2);
    const tone2 = (k: number) => `rgb(${Math.round(255 * g * k * 1.05)},${Math.round(255 * g * k)},${Math.round(255 * g * k * 0.9)})`;
    grd.addColorStop(0, tone2(1.5));
    grd.addColorStop(0.6, tone2(0.95));
    grd.addColorStop(1, tone2(0.5));
    ctx.rotate(a);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 50; i++) {
    const x = r() * N;
    const y = r() * N;
    const a = r() * Math.PI * 2;
    const l = 6 + r() * 14;
    const bend = (r() - 0.5) * 6;
    const x2 = x + Math.cos(a) * l;
    const y2 = y + Math.sin(a) * l;
    const mx = (x + x2) / 2 - Math.sin(a) * bend;
    const my = (y + y2) / 2 + Math.cos(a) * bend;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 1, y + 1.2);
    ctx.quadraticCurveTo(mx + 1, my + 1.2, x2 + 1, y2 + 1.2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${170 + r() * 40},${140 + r() * 30},${90 + r() * 20},${0.55 + r() * 0.3})`;
    ctx.lineWidth = 0.8 + r() * 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();
  }
  return c;
}

let wood: HTMLCanvasElement | null = null;
let steel: HTMLCanvasElement | null = null;
let soil: HTMLCanvasElement | null = null;

export function textures() {
  wood ??= makeWood();
  steel ??= makeSteel();
  soil ??= makeSoil();
  return { wood, steel, soil };
}

// Make them while the page is idle, so the first planter doesn't wait.
if (typeof document !== 'undefined') {
  const idle = (f: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 1200));
  idle(() => {
    wood ??= makeWood();
    steel ??= makeSteel();
    idle(() => {
      soil ??= makeSoil();
    });
  });
}
