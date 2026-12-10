/**
 * Procedural top-down plant drawings for the planter.
 *
 * Every plant is drawn from a seeded random generator, so the same clone in
 * the same spot always looks the same, and two copies of one clone still look
 * like two different plants. Genes shape the drawing a little: more G makes a
 * bigger plant, more Y more fruit, H darker leaves and red genes paler,
 * yellower ones.
 */
import type { ReactElement } from 'react';
import type { Plant } from '../../state/model';

type Rand = () => number;

/** Small, fast seeded generator (mulberry32 over a string hash). */
export function rng(seed: string): Rand {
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

/** Round for compact path data. */
const f = (n: number) => Math.round(n * 10) / 10;
const between = (r: Rand, lo: number, hi: number) => lo + r() * (hi - lo);
const TAU = Math.PI * 2;
const deg = (rad: number) => f((rad * 180) / Math.PI);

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
  return {
    size: 0.84 + n('G') * 0.055,
    fruit: n('Y'),
    hue: 102 - red * 7,
    sat: 46 - red * 3.5,
    dark: n('H') * 1.6,
  };
}

/** Leaf colour. layer 0 is low and shaded, 1 is the sunlit top. */
function leaf(t: Traits, r: Rand, layer: number, shift = 0) {
  const l = 24 + layer * 15 - t.dark + between(r, -2.5, 2.5);
  return `hsl(${f(t.hue + shift + between(r, -5, 5))} ${f(t.sat + between(r, -4, 4))}% ${f(l)}%)`;
}
const vein = (t: Traits, shift = 0) => `hsl(${f(t.hue + shift + 8)} ${f(t.sat + 10)}% 62%)`;

/* Leaf outlines, pointing along +x from the origin. */

function lance(L: number, W: number, bend = 0) {
  return `M0 0C${f(L * 0.22)} ${f(-W)} ${f(L * 0.68)} ${f(-W * 0.78 + bend)} ${f(L)} ${f(bend)}C${f(L * 0.68)} ${f(W * 0.78 + bend)} ${f(L * 0.22)} ${f(W)} 0 0Z`;
}
/** One half of a lance leaf, for a lit side. */
function lanceHalf(L: number, W: number, bend = 0) {
  return `M0 0C${f(L * 0.22)} ${f(-W)} ${f(L * 0.68)} ${f(-W * 0.78 + bend)} ${f(L)} ${f(bend)}Z`;
}
function serrated(L: number, W: number, teeth: number) {
  const n = teeth * 2;
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = W * Math.sin(Math.PI * Math.pow(t, 0.72)) * (1 - 0.15 * t);
    const tooth = i % 2 ? 1 : 0.74;
    const x = t * L + (i % 2 ? L * 0.025 : 0);
    top.push(`${f(x)} ${f(-w * tooth)}`);
    bottom.unshift(`${f(x)} ${f(w * tooth)}`);
  }
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}
/** A curved strap, like a corn leaf. */
function strap(L: number, W: number, bend: number) {
  return `M0 ${f(-W * 0.55)}Q${f(L * 0.5)} ${f(bend - W)} ${f(L)} ${f(bend * 1.7)}Q${f(L * 0.5)} ${f(bend + W)} 0 ${f(W * 0.55)}Z`;
}
/** A round leaf with lobes, centred on the origin, stalk towards -x. */
function lobed(R: number, lobes: number, r: Rand) {
  const pts: string[] = [];
  const steps = 56;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * TAU;
    const lobe = Math.pow(Math.abs(Math.cos((a * lobes) / 2)), 0.55);
    const notch = 1 - 0.32 * Math.pow(Math.max(0, Math.cos(a - Math.PI)), 14);
    const rr = R * (0.74 + 0.26 * lobe) * notch * (1 + between(r, -0.025, 0.025)) * (i % 2 ? 1 : 0.97);
    pts.push(`${f(Math.cos(a) * rr)} ${f(Math.sin(a) * rr)}`);
  }
  return `M${pts.join('L')}Z`;
}

interface LeafProps {
  d: string;
  half?: string;
  rib?: string;
  fill: string;
  ribColor?: string;
  at: [number, number];
  angle: number;
  ribWidth?: number;
}
function Leaf({ d, half, rib, fill, ribColor, at, angle, ribWidth = 0.7 }: LeafProps) {
  return (
    <g transform={`translate(${f(at[0])} ${f(at[1])}) rotate(${deg(angle)})`}>
      <path d={d} fill={fill} stroke="rgba(10,14,4,0.45)" strokeWidth="0.5" />
      {half && <path d={half} fill="#fff" opacity="0.09" />}
      {rib && <path d={rib} stroke={ribColor} strokeWidth={ribWidth} fill="none" opacity="0.6" strokeLinecap="round" />}
    </g>
  );
}

/* Plants. Each returns elements centred on 0,0 within radius R. */

function hemp(r: Rand, t: Traits, R: number) {
  const out: ReactElement[] = [];
  const palmate = (key: string, angle: number, reach: number, leaflets: number, layer: number) => {
    const fill = leaf(t, r, layer);
    const rib = vein(t);
    const base: [number, number] = [Math.cos(angle) * reach * 0.3, Math.sin(angle) * reach * 0.3];
    const spread = 2.5;
    const parts: ReactElement[] = [
      <path key="stalk" d={`M0 0L${f(base[0])} ${f(base[1])}`} stroke={rib} strokeWidth="1.1" opacity="0.7" />,
    ];
    for (let j = 0; j < leaflets; j++) {
      const rel = (j / (leaflets - 1) - 0.5) * spread;
      const L = reach * 0.74 * Math.pow(1 - Math.abs(rel) / (spread * 0.62), 1.1) * between(r, 0.92, 1.05);
      if (L < 4) continue;
      parts.push(
        <Leaf key={j} d={serrated(L, L * 0.155, 9)} rib={`M1 0L${f(L * 0.9)} 0`} ribColor={rib} fill={fill} at={base} angle={angle + rel} />,
      );
    }
    out.push(<g key={key}>{parts}</g>);
  };
  const n = 6 + Math.floor(r() * 2);
  const a0 = r() * TAU;
  for (let i = 0; i < n; i++) palmate(`lo${i}`, a0 + (i / n) * TAU + between(r, -0.2, 0.2), R * between(r, 0.9, 1.04), 7, 0);
  for (let i = 0; i < 5; i++) palmate(`mid${i}`, a0 + 0.5 + (i / 5) * TAU + between(r, -0.25, 0.25), R * 0.72, 7, 0.55);
  for (let i = 0; i < 3; i++) palmate(`hi${i}`, a0 + 1.1 + (i / 3) * TAU + between(r, -0.3, 0.3), R * 0.42, 5, 1);
  // Buds at the crown: more with Y.
  for (let i = 0; i < Math.min(9, 2 + t.fruit * 1.5); i++) {
    const a = r() * TAU;
    const d = between(r, 1, R * 0.16);
    out.push(<circle key={`b${i}`} cx={f(Math.cos(a) * d)} cy={f(Math.sin(a) * d)} r={f(between(r, 1.6, 2.6))} fill="#d6dc9c" opacity="0.85" stroke="#6f7a3b" strokeWidth="0.4" />);
  }
  return out;
}

function corn(r: Rand, t: Traits, R: number) {
  const out: ReactElement[] = [];
  const n = 11 + Math.floor(r() * 3);
  const a0 = r() * TAU;
  const leaves = Array.from({ length: n }, (_, i) => {
    const upper = i >= 7;
    return {
      a: a0 + (i / (upper ? n - 7 : 7)) * TAU + (upper ? 0.45 : 0) + between(r, -0.2, 0.2),
      L: R * (upper ? between(r, 0.55, 0.75) : between(r, 0.86, 1.1)),
      W: upper ? between(r, 5, 6.5) : between(r, 6.5, 8.5),
      bend: between(r, -12, 12),
      layer: upper ? 0.75 : i % 2 ? 0.25 : 0,
    };
  });
  leaves.forEach((l, i) => {
    const fill = leaf(t, r, l.layer + 0.2, 10);
    out.push(
      <Leaf key={i} d={strap(l.L, l.W, l.bend)} half={`M0 ${f(-l.W * 0.55)}Q${f(l.L * 0.5)} ${f(l.bend - l.W)} ${f(l.L)} ${f(l.bend * 1.7)}Q${f(l.L * 0.5)} ${f(l.bend)} 0 0Z`}
        rib={`M0 0Q${f(l.L * 0.5)} ${f(l.bend)} ${f(l.L * 0.96)} ${f(l.bend * 1.64)}`} ribColor={vein(t, 10)} ribWidth={0.9} fill={fill} at={[0, 0]} angle={l.a} />,
    );
  });
  // Cobs: one per Y, up to three.
  for (let i = 0; i < Math.min(3, t.fruit); i++) {
    const a = a0 + ((i + 0.5) / 3) * TAU + 0.3;
    const at: [number, number] = [Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3];
    out.push(
      <g key={`cob${i}`} transform={`translate(${f(at[0])} ${f(at[1])}) rotate(${deg(a)})`}>
        <ellipse cx="9" cy="0" rx="9.5" ry="4.2" fill="#e8c547" stroke="#8a6a12" strokeWidth="0.6" />
        <path d="M2 -1.6H16M2 1.6H16M3 0H17" stroke="#b8901f" strokeWidth="0.5" opacity="0.8" />
        <path d={lance(18, 4.6, 0.5)} fill="#9fbf5a" opacity="0.85" transform="translate(-1 2) rotate(-6)" />
        <path d="M17 0q4 -2 6 1M17 0q4 1 5 4" stroke="#d9b779" strokeWidth="0.6" fill="none" />
      </g>,
    );
  }
  // Tassel.
  const tassel: string[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + r();
    const d = between(r, 6, 10);
    tassel.push(`M0 0Q${f(Math.cos(a + 0.4) * d * 0.5)} ${f(Math.sin(a + 0.4) * d * 0.5)} ${f(Math.cos(a) * d)} ${f(Math.sin(a) * d)}`);
  }
  out.push(<path key="tassel" d={tassel.join('')} stroke="#e3cf8e" strokeWidth="1" fill="none" strokeLinecap="round" />);
  out.push(<circle key="tc" r="2" fill="#c9b06a" />);
  return out;
}

function pumpkin(r: Rand, t: Traits, R: number) {
  const out: ReactElement[] = [];
  const n = 5;
  const a0 = r() * TAU;
  const vine = vein(t, -6);
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU + between(r, -0.2, 0.2);
    const d = R * between(r, 0.44, 0.52);
    const LR = R * between(r, 0.4, 0.48);
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    const fill = leaf(t, r, i % 2 ? 0.15 : 0.35, -4);
    const veins: string[] = [];
    for (let k = -2; k <= 2; k++) {
      const va = k * 0.62;
      veins.push(`M${f(-LR * 0.7)} 0L${f(Math.cos(va) * LR * 0.8)} ${f(Math.sin(va) * LR * 0.8)}`);
    }
    out.push(<path key={`v${i}`} d={`M0 0Q${f(cx * 0.4 + between(r, -6, 6))} ${f(cy * 0.4 + between(r, -6, 6))} ${f(cx - Math.cos(a) * LR * 0.7)} ${f(cy - Math.sin(a) * LR * 0.7)}`} stroke={vine} strokeWidth="1.6" fill="none" opacity="0.8" />);
    out.push(
      <g key={`l${i}`} transform={`translate(${f(cx)} ${f(cy)}) rotate(${deg(a)})`}>
        <path d={lobed(LR, 5, r)} fill={fill} stroke="rgba(10,14,4,0.5)" strokeWidth="0.5" />
        <path d={lobed(LR * 0.9, 5, r)} fill="#fff" opacity="0.05" transform="translate(-1 -1.5)" />
        <path d={veins.join('')} stroke={vein(t, -4)} strokeWidth="0.7" opacity="0.5" fill="none" />
      </g>,
    );
  }
  // Tendrils.
  for (let i = 0; i < 3; i++) {
    const a = r() * TAU;
    const x = Math.cos(a) * R * 0.75;
    const y = Math.sin(a) * R * 0.75;
    out.push(<path key={`t${i}`} d={`M${f(x * 0.7)} ${f(y * 0.7)}Q${f(x)} ${f(y)} ${f(x + 3)} ${f(y - 2)}a3 3 0 1 1 -3 4a1.8 1.8 0 1 1 1.6 -2`} stroke={vine} strokeWidth="0.7" fill="none" />);
  }
  // Pumpkins: more with Y.
  const fruit = t.fruit === 0 ? 0 : Math.min(3, 1 + Math.floor((t.fruit - 1) / 2));
  for (let i = 0; i < fruit; i++) {
    const a = a0 + ((i + 0.5) / n) * TAU * 1.7;
    const s = between(r, 0.85, 1.1);
    out.push(
      <g key={`p${i}`} transform={`translate(${f(Math.cos(a) * R * 0.5)} ${f(Math.sin(a) * R * 0.5)}) rotate(${deg(r() * TAU)}) scale(${f(s * 10) / 10})`}>
        <ellipse cx="1.5" cy="2" rx="11.5" ry="9.5" fill="rgba(0,0,0,0.35)" />
        <ellipse rx="11.5" ry="9.5" fill="#c4621d" />
        <ellipse rx="7.6" ry="9.3" fill="#d9772a" />
        <ellipse rx="3.6" ry="9" fill="#e8893a" />
        <path d="M-7.6 0a7.6 9.3 0 0 0 15.2 0M-3.6 0a3.6 9 0 0 0 7.2 0" stroke="#9a4510" strokeWidth="0.5" fill="none" opacity="0.6" />
        <ellipse cx="-3" cy="-4" rx="3.5" ry="2" fill="#fff" opacity="0.14" />
        <path d="M0 -1.5l1.5 -3.5l1.2 0.6l-1.4 3.2z" fill="#6b5a2a" />
      </g>,
    );
  }
  return out;
}

function potato(r: Rand, t: Traits, R: number) {
  const out: ReactElement[] = [];
  const n = 8;
  const a0 = r() * TAU;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU + between(r, -0.2, 0.2);
    const L = R * (i % 2 ? between(r, 0.6, 0.72) : between(r, 0.84, 0.98));
    const fill = leaf(t, r, i % 2 ? 0.15 : 0.32, 4);
    const rib = vein(t, 4);
    const parts: ReactElement[] = [<path key="r" d={`M0 0L${f(L)} 0`} stroke={rib} strokeWidth="1" opacity="0.65" />];
    [0.34, 0.58, 0.8].forEach((p, k) => {
      const len = R * 0.29 * (1 - k * 0.12);
      for (const side of [-1, 1]) {
        parts.push(<Leaf key={`${k}${side}`} d={lance(len, len * 0.44)} half={lanceHalf(len, len * 0.44)} rib={`M1 0L${f(len * 0.85)} 0`} ribColor={rib} fill={fill} at={[L * p, 0]} angle={side * between(r, 0.8, 1.1)} />);
      }
      parts.push(<Leaf key={`m${k}`} d={lance(5, 2.2)} fill={fill} at={[L * (p + 0.12), 0]} angle={(k % 2 ? 1 : -1) * 1.2} />);
    });
    parts.push(<Leaf key="end" d={lance(R * 0.32, R * 0.14)} half={lanceHalf(R * 0.32, R * 0.14)} rib={`M1 0L${f(R * 0.28)} 0`} ribColor={rib} fill={fill} at={[L * 0.9, 0]} angle={between(r, -0.15, 0.15)} />);
    out.push(<g key={i} transform={`rotate(${deg(a)})`}>{parts}</g>);
  }
  // Flowers: more with Y.
  for (let i = 0; i < Math.min(6, 1 + t.fruit); i++) {
    const a = r() * TAU;
    const d = between(r, 2, R * 0.3);
    const petal = i % 3 === 2 ? '#c9b6e4' : '#f1ecf6';
    out.push(
      <g key={`f${i}`} transform={`translate(${f(Math.cos(a) * d)} ${f(Math.sin(a) * d)}) rotate(${deg(r() * TAU)})`}>
        {[0, 1, 2, 3, 4].map((k) => (
          <ellipse key={k} cx="2.9" rx="2.8" ry="1.9" fill={petal} stroke="rgba(60,40,80,0.35)" strokeWidth="0.3" transform={`rotate(${k * 72})`} />
        ))}
        <circle r="1.5" fill="#f0c419" />
      </g>,
    );
  }
  return out;
}

const BERRIES: Partial<Record<Plant, { fill: string; shade: string; shine: string }>> = {
  'red-berry': { fill: '#d63a30', shade: '#7e1912', shine: '#ffd0c8' },
  'blue-berry': { fill: '#4462d6', shade: '#1b2a74', shine: '#d5ddff' },
  'yellow-berry': { fill: '#f2c52e', shade: '#94700b', shine: '#fff6cf' },
  'green-berry': { fill: '#a9de52', shade: '#4f7d1c', shine: '#f1ffd6' },
  'white-berry': { fill: '#f3efe6', shade: '#9d968a', shine: '#ffffff' },
  'black-berry': { fill: '#2b2633', shade: '#09070c', shine: '#a3a9d6' },
};

function berryBush(r: Rand, t: Traits, R: number, kind: Plant) {
  const out: ReactElement[] = [];
  const twigs: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = r() * TAU;
    const d = R * between(r, 0.5, 0.75);
    twigs.push(`M0 0Q${f(Math.cos(a + 0.3) * d * 0.5)} ${f(Math.sin(a + 0.3) * d * 0.5)} ${f(Math.cos(a) * d)} ${f(Math.sin(a) * d)}`);
  }
  out.push(<path key="twigs" d={twigs.join('')} stroke="#5a3f27" strokeWidth="1.2" fill="none" />);
  const leaves = Array.from({ length: 44 }, () => {
    const d = R * Math.sqrt(r()) * 0.7;
    const a = r() * TAU;
    return { d, a, L: between(r, 13, 20), out: a + between(r, -0.7, 0.7) };
  }).sort((x, y) => y.d - x.d);
  leaves.forEach((l, i) => {
    const layer = 1 - l.d / (R * 0.72);
    out.push(<Leaf key={i} d={lance(l.L, l.L * 0.42)} half={lanceHalf(l.L, l.L * 0.42)} rib={`M1 0L${f(l.L * 0.85)} 0`} ribColor={vein(t)} fill={leaf(t, r, layer * 0.8)} at={[Math.cos(l.a) * l.d, Math.sin(l.a) * l.d]} angle={l.out} />);
  });
  const c = BERRIES[kind] ?? BERRIES['red-berry']!;
  const clusters = Math.min(6, 1 + t.fruit);
  for (let i = 0; i < clusters; i++) {
    const a = (i / clusters) * TAU + between(r, -0.4, 0.4);
    const d = R * between(r, 0.22, 0.56);
    const cx = Math.cos(a) * d;
    const cy = Math.sin(a) * d;
    const n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const ba = r() * TAU;
      const bd = k === 0 ? 0 : between(r, 3, 5);
      const x = cx + Math.cos(ba) * bd;
      const y = cy + Math.sin(ba) * bd;
      const br = between(r, 2.8, 3.6);
      out.push(
        <g key={`b${i}-${k}`}>
          <circle cx={f(x + 0.8)} cy={f(y + 1)} r={f(br)} fill="rgba(0,0,0,0.35)" />
          <circle cx={f(x)} cy={f(y)} r={f(br)} fill={c.fill} stroke={c.shade} strokeWidth="0.6" />
          <circle cx={f(x - br * 0.35)} cy={f(y - br * 0.35)} r={f(br * 0.32)} fill={c.shine} opacity="0.75" />
        </g>,
      );
    }
  }
  return out;
}

function generic(r: Rand, t: Traits, R: number) {
  const out: ReactElement[] = [];
  const a0 = r() * TAU;
  [[9, R, 0], [6, R * 0.62, 0.6]].forEach(([n, L0, layer], ring) => {
    for (let i = 0; i < n!; i++) {
      const a = a0 + ring * 0.35 + (i / n!) * TAU + between(r, -0.15, 0.15);
      const L = L0! * between(r, 0.85, 1);
      out.push(<Leaf key={`${ring}${i}`} d={lance(L, L * 0.24, between(r, -2, 2))} half={lanceHalf(L, L * 0.24)} rib={`M1 0L${f(L * 0.9)} 0`} ribColor={vein(t)} fill={leaf(t, r, layer!)} at={[0, 0]} angle={a} />);
    }
  });
  return out;
}

/** Radius the drawing fills, before the G size bonus. */
export const PLANT_R = 57;

export function drawPlant(kind: Plant, genome: string, seed: string): ReactElement[] {
  const r = rng(`${kind}|${genome}|${seed}`);
  const t = traits(genome);
  const R = PLANT_R * t.size;
  switch (kind) {
    case 'hemp': return hemp(r, t, R);
    case 'corn': return corn(r, t, R);
    case 'pumpkin': return pumpkin(r, t, R);
    case 'potato': return potato(r, t, R);
    case 'other': return generic(r, t, R);
    default: return berryBush(r, t, R * 0.92, kind);
  }
}

/** A young seedling: two seed leaves and the first true pair. */
export function seedling(): ReactElement {
  return (
    <g>
      <ellipse cx="1.5" cy="2.5" rx="13" ry="9" fill="rgba(0,0,0,0.35)" />
      <path d="M0 0C-5 -9 -16 -9 -17 -2C-15 4 -5 3 0 0Z" fill="#8cc04a" stroke="#3f5f18" strokeWidth="0.5" />
      <path d="M0 0C5 -9 16 -9 17 -2C15 4 5 3 0 0Z" fill="#9ccd55" stroke="#3f5f18" strokeWidth="0.5" />
      <path d="M0 0C-5 -9 -16 -9 -17 -2Z" fill="#fff" opacity="0.12" />
      <path d="M0 0C-2 -4 -1 -10 0 -13C2 -10 3 -4 0 0Z" fill="#b5e06a" stroke="#3f5f18" strokeWidth="0.4" />
      <path d="M0 0C3 2 4 7 2 10C0 7 -1 3 0 0Z" fill="#a8d65e" stroke="#3f5f18" strokeWidth="0.4" />
      <circle r="1.8" fill="#6f9a33" />
    </g>
  );
}

/** Soil specks and pebbles, seeded so a planter keeps its look. */
export function soilSpecks(seed: string, x0: number, y0: number, size: number): ReactElement[] {
  const r = rng(`soil|${seed}`);
  const out: ReactElement[] = [];
  const tones = ['#4a3726', '#1c140d', '#5b4632', '#3d2d1e', '#6b5844'];
  for (let i = 0; i < 150; i++) {
    const x = x0 + r() * size;
    const y = y0 + r() * size;
    const big = r() < 0.12;
    const rx = big ? between(r, 2, 3.8) : between(r, 0.5, 1.5);
    out.push(
      <ellipse key={i} cx={f(x)} cy={f(y)} rx={f(rx)} ry={f(rx * between(r, 0.6, 0.95))} transform={`rotate(${f(r() * 180)} ${f(x)} ${f(y)})`}
        fill={big ? (r() < 0.5 ? '#6f6255' : '#5a4c3e') : tones[Math.floor(r() * tones.length)]} opacity={f(between(r, 0.5, 0.95) * 10) / 10} />,
    );
    if (big) out.push(<ellipse key={`h${i}`} cx={f(x - rx * 0.3)} cy={f(y - rx * 0.3)} rx={f(rx * 0.45)} ry={f(rx * 0.3)} fill="#fff" opacity="0.1" />);
  }
  // A few dry stalks.
  for (let i = 0; i < 7; i++) {
    const x = x0 + r() * size;
    const y = y0 + r() * size;
    const a = r() * TAU;
    const l = between(r, 5, 11);
    out.push(<path key={`s${i}`} d={`M${f(x)} ${f(y)}l${f(Math.cos(a) * l)} ${f(Math.sin(a) * l)}`} stroke="#8a7350" strokeWidth="0.8" opacity="0.5" strokeLinecap="round" />);
  }
  return out;
}

/** Wood grain lines for a plank lying along x (or y when vertical). */
export function grain(seed: string, x: number, y: number, w: number, h: number, vertical: boolean): string {
  const r = rng(`grain|${seed}`);
  const along = vertical ? h : w;
  const across = vertical ? w : h;
  const lines: string[] = [];
  const count = Math.round(across / 2.6);
  for (let i = 0; i < count; i++) {
    const c = ((i + 0.5) / count) * across + between(r, -0.6, 0.6);
    const amp = between(r, 0.2, 1.1);
    const freq = between(r, 0.02, 0.05);
    const ph = r() * TAU;
    const start = r() * along * 0.3;
    const end = along - r() * along * 0.3;
    const pts: string[] = [];
    for (let s = start; s <= end; s += 12) {
      const off = c + Math.sin(s * freq + ph) * amp;
      pts.push(vertical ? `${f(x + off)} ${f(y + s)}` : `${f(x + s)} ${f(y + off)}`);
    }
    if (pts.length > 1) lines.push(`M${pts.join('L')}`);
  }
  return lines.join('');
}
