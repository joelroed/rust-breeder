import { memo, useEffect, useId, useMemo, useRef, useState, type ReactElement } from 'react';
import { crossSlots, slotVotes, type SlotVote } from '../engine/cross';
import { GENE_WEIGHTS, GENES, isGenome, toIndices, type Gene } from '../engine/genes';
import type { Plant } from '../state/model';
import { drawPlant, grain, seedling, soilSpecks } from './planter/art';

/** Neighbour cells around the centre, orthogonal first. Indices into a 3x3 grid. */
const ORDER = [1, 3, 5, 7, 0, 2, 6, 8];
const CENTER = 4;

/* Geometry, in SVG units. */
const BOX = 420;
const RIM = 30;
const CELL = 120;
const FACE = 28;
const T = 19;
const GAP = 2;
const PAD = 4;
const PW = 3 * T + 2 * GAP + 2 * PAD;
const PH = 2 * T + GAP + 2 * PAD;
const PLATE_DY = 33;
const PLANT_DY = -14;
const VB = { x: -14, y: -10, w: BOX + 28, h: BOX + FACE + 30 };

const cellXY = (cell: number) => ({ x: RIM + CELL * ((cell % 3) + 0.5), y: RIM + CELL * (Math.floor(cell / 3) + 0.5) });
const plateXY = (cell: number) => {
  const c = cellXY(cell);
  return { x: c.x - PW / 2, y: c.y + PLATE_DY - PH / 2 };
};
const tileXY = (cell: number, slot: number) => {
  const p = plateXY(cell);
  return { x: p.x + PAD + (slot % 3) * (T + GAP), y: p.y + PAD + Math.floor(slot / 3) * (T + GAP) };
};
const tileMid = (cell: number, slot: number) => {
  const t = tileXY(cell, slot);
  return { x: t.x + T / 2, y: t.y + T / 2 };
};

const NAMES: Record<Gene, string> = { G: 'growth', Y: 'yield', H: 'hardiness', W: 'water', X: 'empty' };
const isRed = (g: string) => g === 'W' || g === 'X';
const geneColor = (g: string) => (isRed(g) ? 'var(--bad)' : 'var(--good)');
const beamColor = (g: string) => (isRed(g) ? '#ff6b4f' : '#a6dc55');
const one = (n: number) => n.toFixed(1);
const POS = ['top', 'left', 'right', 'bottom', 'top left', 'top right', 'bottom left', 'bottom right'];

interface Props {
  parents: string[];
  /** Which plant to draw. */
  plant?: Plant;
  /** The genome this planting is meant to produce. */
  want?: string;
  /** A neighbour genome to highlight, e.g. while its row in the list is hovered. */
  focus?: string | null;
  onFocus?: (genome: string | null) => void;
  /** Render an input in each neighbour cell (manual mode). */
  editable?: { values: string[]; onChange: (index: number, value: string) => void; suggestions: string[] };
}

function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const m = matchMedia(query);
    const on = () => setReduced(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** Tracks whether the element is on screen, and whether it has ever been. */
function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [state, setState] = useState({ seen: false, now: false });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setState({ seen: true, now: true });
      return;
    }
    const io = new IntersectionObserver(([e]) => {
      const now = !!e?.isIntersecting;
      setState((s) => (s.now === now && (s.seen || !now) ? s : { seen: s.seen || now, now }));
    }, { rootMargin: '40px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, state] as const;
}

/** The planter box itself: shadow, wooden rim and soil. Static, so drawn once. */
const Box = memo(function Box({ id, seed }: { id: string; seed: string }) {
  const s0 = RIM;
  const s1 = BOX - RIM;
  const planks: { key: string; pts: string; grad: string; vertical: boolean; rect: [number, number, number, number] }[] = [
    { key: 'top', pts: `0,0 ${BOX},0 ${s1},${s0} ${s0},${s0}`, grad: `${id}-plank-top`, vertical: false, rect: [0, 0, BOX, RIM] },
    { key: 'left', pts: `0,0 ${s0},${s0} ${s0},${s1} 0,${BOX}`, grad: `${id}-plank-left`, vertical: true, rect: [0, 0, RIM, BOX] },
    { key: 'right', pts: `${BOX},0 ${BOX},${BOX} ${s1},${s1} ${s1},${s0}`, grad: `${id}-plank-right`, vertical: true, rect: [s1, 0, RIM, BOX] },
    { key: 'bottom', pts: `0,${BOX} ${s0},${s1} ${s1},${s1} ${BOX},${BOX}`, grad: `${id}-plank-bottom`, vertical: false, rect: [0, s1, BOX, RIM] },
  ];
  const nails = [[9, 9], [BOX - 9, 9], [9, BOX - 9], [BOX - 9, BOX - 9], [BOX / 2, 10], [BOX / 2, BOX - 10], [10, BOX / 2], [BOX - 10, BOX / 2]];
  return (
    <g>
      {/* Ground shadow */}
      <rect x="6" y="24" width={BOX} height={BOX + FACE - 6} rx="10" fill="#000" opacity="0.6" filter={`url(#${id}-blur8)`} />

      {/* Front face: two boards, seen at an angle */}
      <rect x="0" y={BOX - 4} width={BOX} height={FACE + 4} fill={`url(#${id}-face)`} />
      <path d={grain(`${seed}face`, 0, BOX, BOX, FACE, false)} stroke="#1f140b" strokeWidth="0.6" opacity="0.5" fill="none" />
      <path d={`M0 ${BOX + FACE / 2}H${BOX}`} stroke="#140d07" strokeWidth="1.4" />
      <path d={`M0 ${BOX + FACE / 2 + 1.2}H${BOX}`} stroke="#fff" strokeWidth="0.5" opacity="0.06" />
      <path d={`M0 ${BOX + FACE - 0.5}H${BOX}`} stroke="#000" strokeWidth="1.5" opacity="0.6" />
      {[14, BOX - 14].flatMap((x) => [BOX + 7, BOX + 21].map((y) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="2.1" fill="#2a2a2a" />
          <circle cx={x - 0.5} cy={y - 0.6} r="0.9" fill="#9a9a9a" opacity="0.7" />
        </g>
      )))}

      {/* Rim planks */}
      {planks.map((p) => (
        <g key={p.key}>
          <polygon points={p.pts} fill={`url(#${p.grad})`} />
          <g clipPath={`url(#${id}-clip-${p.key})`}>
            <path d={grain(`${seed}${p.key}`, p.rect[0], p.rect[1], p.rect[2], p.rect[3], p.vertical)} stroke="#2b1c10" strokeWidth="0.55" opacity="0.55" fill="none" />
            <path d={grain(`${seed}${p.key}hi`, p.rect[0] + 1, p.rect[1] + 1, p.rect[2], p.rect[3], p.vertical)} stroke="#c69a6a" strokeWidth="0.4" opacity="0.18" fill="none" />
          </g>
        </g>
      ))}
      {/* Knots */}
      {[[96, 14, 5, 2.6], [318, BOX - 15, 4, 2.2], [15, 268, 2.3, 4.4], [BOX - 14, 120, 2.2, 4]].map(([x, y, rx, ry], i) => (
        <g key={i}>
          <ellipse cx={x} cy={y} rx={rx} ry={ry} fill="#3a2614" />
          <ellipse cx={x} cy={y} rx={rx! * 1.9} ry={ry! * 1.9} fill="none" stroke="#3a2614" strokeWidth="0.5" opacity="0.5" />
        </g>
      ))}
      {/* Mitre joints, bevels */}
      <path d={`M0 0L${s0} ${s0}M${BOX} 0L${s1} ${s0}M0 ${BOX}L${s0} ${s1}M${BOX} ${BOX}L${s1} ${s1}`} stroke="#1c120a" strokeWidth="1.2" />
      <rect x="0.5" y="0.5" width={BOX - 1} height={BOX - 1} fill="none" stroke="#e8c296" strokeWidth="1" opacity="0.18" />
      <rect x={s0 - 1} y={s0 - 1} width={s1 - s0 + 2} height={s1 - s0 + 2} fill="none" stroke="#120b05" strokeWidth="2" />
      {nails.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="2.2" fill="#262626" />
          <circle cx={x! - 0.6} cy={y! - 0.6} r="0.9" fill="#a8a8a8" opacity="0.7" />
        </g>
      ))}

      {/* Soil */}
      <rect x={s0} y={s0} width={s1 - s0} height={s1 - s0} fill={`url(#${id}-soil)`} />
      <rect x={s0} y={s0} width={s1 - s0} height={s1 - s0} filter={`url(#${id}-noise)`} opacity="0.7" />
      <g>{soilSpecks(seed, s0, s0, s1 - s0)}</g>
      {/* Walls cast shadow onto the soil (light from the top left) */}
      <rect x={s0} y={s0} width={s1 - s0} height="26" fill={`url(#${id}-wall-top)`} />
      <rect x={s0} y={s0} width="20" height={s1 - s0} fill={`url(#${id}-wall-left)`} />
      <rect x={s1 - 8} y={s0} width="8" height={s1 - s0} fill="#000" opacity="0.18" />
    </g>
  );
});

const PlantAt = memo(function PlantAt({ kind, genome, cell, index }: { kind: Plant; genome: string; cell: number; index: number }) {
  const c = cellXY(cell);
  const art = useMemo(() => drawPlant(kind, genome, String(cell)), [kind, genome, cell]);
  // A gust crosses the box from left to right.
  const sway = { ['--sd' as string]: `${(4.6 + ((cell * 7) % 5) * 0.35).toFixed(2)}s`, ['--sdl' as string]: `${(-(c.x / BOX) * 2.4 - index * 0.3).toFixed(2)}s` };
  return (
    <g transform={`translate(${c.x} ${c.y + PLANT_DY})`}>
      <g className="pl-grow" style={{ ['--gd' as string]: `${index * 90}ms` }}>
        <g className="pl-sway" style={sway}>{art}</g>
      </g>
    </g>
  );
});

function Plate({ genome, cell, tiles, hot, onSlot, gold }: {
  genome: string;
  cell: number;
  /** Per slot, genes that can show (more than one when tied). */
  tiles?: string[][];
  hot: number | null;
  onSlot: (slot: number | null, click?: boolean) => void;
  gold?: boolean;
}) {
  const p = plateXY(cell);
  const slots = tiles ?? [...genome].map((g) => [g]);
  return (
    <g className="pl-plate">
      <rect x={p.x + 1.5} y={p.y + 2.5} width={PW} height={PH} rx="4" fill="#000" opacity="0.45" />
      <rect x={p.x} y={p.y} width={PW} height={PH} rx="4" fill="rgba(22,15,9,0.88)" stroke={gold ? '#e0b050' : 'rgba(255,232,196,0.16)'} strokeWidth={gold ? 1.3 : 0.8} />
      {slots.map((opts, s) => {
        const t = tileXY(cell, s);
        const w = T / Math.max(1, opts.length);
        return (
          <g key={s} className={`pl-tile${hot === s ? ' on' : ''}`} onPointerEnter={() => onSlot(s)} onPointerLeave={() => onSlot(null)} onClick={() => onSlot(s, true)}>
            {opts.length === 0 ? (
              <rect x={t.x} y={t.y} width={T} height={T} rx="2.5" fill="#4e4e4e" />
            ) : (
              opts.map((g, k) => (
                <rect key={g} x={t.x + k * w} y={t.y} width={w} height={T} rx={opts.length > 1 ? 0 : 2.5} fill={geneColor(g)} />
              ))
            )}
            <rect x={t.x} y={t.y} width={T} height={T / 2} rx="2.5" fill="#fff" opacity="0.1" />
            {opts.length === 0 ? (
              <text x={t.x + T / 2} y={t.y + T / 2 + 0.5} className="pl-letter">?</text>
            ) : (
              opts.map((g, k) => (
                <text key={g} x={t.x + k * w + w / 2} y={t.y + T / 2 + 0.5} className={`pl-letter${opts.length > 1 ? ' tie' : ''}`}>{g}</text>
              ))
            )}
            {hot === s && <rect x={t.x - 1.5} y={t.y - 1.5} width={T + 3} height={T + 3} rx="3.5" fill="none" stroke="#fff" strokeWidth="1.4" />}
          </g>
        );
      })}
    </g>
  );
}

/** Weighted gene votes travelling from each neighbour into the seedling, for one slot. */
function Flows({ id, cells, slot, wins, reduced }: { id: string; cells: (string | null)[]; slot: number; wins: string[]; reduced: boolean }) {
  const to = tileMid(CENTER, slot);
  const beams: ReactElement[] = [];
  const glows: ReactElement[] = [];
  let n = 0;
  cells.forEach((g, cell) => {
    if (!g || cell === CENTER) return;
    const gene = g[slot] as string;
    const from = tileMid(cell, slot);
    const mx = (from.x + to.x) / 2;
    const my = (from.y + to.y) / 2;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const bend = (cell % 2 ? 1 : -1) * Math.min(26, len * 0.22);
    const d = `M${from.x} ${from.y}Q${(mx - (dy / len) * bend).toFixed(1)} ${(my + (dx / len) * bend).toFixed(1)} ${to.x} ${to.y}`;
    const win = wins.includes(gene);
    const width = (GENE_WEIGHTS[GENES.indexOf(gene as Gene)] ?? 0.6) * 3.4;
    const color = beamColor(gene);
    if (win) glows.push(<path key={cell} d={d} stroke={color} strokeWidth={width * 3.2} fill="none" opacity="0.4" strokeLinecap="round" />);
    beams.push(
      <g key={cell} opacity={win ? 1 : 0.32}>
        <path d={d} stroke="#000" strokeWidth={width + 2} fill="none" opacity="0.35" strokeLinecap="round" />
        <path d={d} className="pl-beam" stroke={color} strokeWidth={width} fill="none" strokeLinecap="round" />
        {win && !reduced && (
          <circle r={width * 0.75} fill="#fff">
            <animateMotion dur="1.15s" repeatCount="indefinite" path={d} begin={`${-(n * 0.37).toFixed(2)}s`} />
          </circle>
        )}
        <circle cx={from.x} cy={from.y} r={T * 0.62} fill="none" stroke={color} strokeWidth="1.2" opacity={win ? 0.9 : 0.5} />
      </g>,
    );
    n++;
  });
  return (
    <g className="pl-flows" pointerEvents="none">
      <g filter={`url(#${id}-beamglow)`}>{glows}</g>
      {beams}
      <circle cx={to.x} cy={to.y} r={T * 0.75} className="pl-land" fill="none" stroke="#ffe7a6" strokeWidth="1.6" />
    </g>
  );
}

/** Pollen drifting from every neighbour into the seedling, while nothing is selected. */
function Motes({ cells, seed }: { cells: (string | null)[]; seed: number }) {
  const target = cellXY(CENTER);
  const out: ReactElement[] = [];
  cells.forEach((g, cell) => {
    if (!g || cell === CENTER) return;
    const c = cellXY(cell);
    for (let k = 0; k < 2; k++) {
      const sx = c.x + ((cell * 13 + k * 29 + seed) % 30) - 15;
      const sy = c.y + PLANT_DY + ((cell * 17 + k * 11) % 26) - 13;
      const bend = ((cell + k) % 2 ? 1 : -1) * 22;
      const d = `M${sx} ${sy}Q${(sx + target.x) / 2 + bend} ${(sy + target.y) / 2 - bend} ${target.x} ${target.y + PLANT_DY + 4}`;
      const dur = 3.6 + ((cell * 3 + k * 5) % 7) * 0.35;
      const begin = `${-(((cell * 1.7 + k * 2.3) % dur)).toFixed(2)}s`;
      out.push(
        <circle key={`${cell}-${k}`} r="1.4" fill="#f6e7a8">
          <animateMotion dur={`${dur}s`} repeatCount="indefinite" path={d} begin={begin} />
          <animate attributeName="opacity" values="0;0.85;0.85;0" keyTimes="0;0.2;0.75;1" dur={`${dur}s`} repeatCount="indefinite" begin={begin} />
        </circle>,
      );
    }
  });
  return <g pointerEvents="none">{out}</g>;
}

function readout(votes: SlotVote[], slot: number, want?: string): string {
  if (votes.length === 0) return `Slot ${slot + 1} has no neighbours yet.`;
  const winners = votes.filter((v) => v.wins);
  const parts = votes.map((v) => `${GENES[v.gene]} ${one(v.total)}${v.count > 1 ? ` (${v.count} plants)` : ''}`).join(', ');
  if (winners.length === 1) {
    const g = GENES[winners[0]!.gene] as Gene;
    return `Slot ${slot + 1} goes to ${g} (${NAMES[g]}). ${parts}.`;
  }
  const names = winners.map((v) => GENES[v.gene]).join(' and ');
  const need = want && winners.some((v) => GENES[v.gene] === want[slot]) ? ` You need ${want[slot]}.` : '';
  return `Slot ${slot + 1} is a tie between ${names} at ${one(winners[0]!.total)}, so each comes up ${winners.length === 2 ? 'half' : `1 in ${winners.length}`} of the time.${need} ${parts}.`;
}

export function Planter({ parents, plant = 'other', want, focus = null, onFocus, editable }: Props) {
  const raw = useId();
  const id = `pl${raw.replace(/[^a-zA-Z0-9]/g, '')}`;
  const reduced = useReducedMotion();
  const [ref, view] = useInView<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  /** Playback: the slot being shown, slot by slot. */
  const [play, setPlay] = useState<number | null>(null);
  /** Counts finished playbacks, to replay the seedling's bloom. */
  const [bloom, setBloom] = useState(0);
  const [finished, setFinished] = useState(false);
  const [typing, setTyping] = useState<number | null>(null);

  // What grows in each cell.
  const cells: (string | null)[] = Array(9).fill(null);
  ORDER.forEach((cell, i) => {
    const g = editable ? editable.values[i] : parents[i];
    cells[cell] = g && isGenome(g) ? g : null;
  });
  const growing = cells.filter((g): g is string => !!g);
  const key = growing.join(',');
  const { votes, tiles } = useMemo(() => {
    const idx = key ? key.split(',').map(toIndices) : [];
    return { votes: slotVotes(idx), tiles: idx.length ? crossSlots(idx).map((t) => t.map((g) => GENES[g] as string)) : Array.from({ length: 6 }, () => [] as string[]) };
  }, [key]);
  const active = growing.length ? (play ?? hover ?? pinned) : null;

  useEffect(() => {
    if (play === null) return;
    const t = setTimeout(() => {
      if (play >= 5) {
        setPlay(null);
        setBloom((b) => b + 1);
        setFinished(true);
      } else setPlay(play + 1);
    }, reduced ? 1600 : 1250);
    return () => clearTimeout(t);
  }, [play, reduced]);
  useEffect(() => {
    setPlay(null);
    setFinished(false);
  }, [key]);
  useEffect(() => {
    if (hover !== null || pinned !== null) setFinished(false);
  }, [hover, pinned]);
  const shown = play === null ? tiles : tiles.map((t, s) => (s > play ? [] : t));
  const summary = () => {
    if (tiles.every((t) => t.length === 1)) return `All six slots decided: every seedling comes out as ${tiles.join('')}.`;
    const chance = want ? tiles.reduce((p, t, s) => p * (t.includes(want[s] as string) ? 1 / t.length : 0), 1) : 0;
    const ways = tiles.reduce((n, t) => n * t.length, 1);
    return want && chance > 0
      ? `The tied slots are a coin flip, so ${Math.round(chance * 1000) / 10}% of seedlings come out as ${want}.`
      : `The tied slots are a coin flip, so there are ${ways} possible seedlings.`;
  };
  const max = Math.max(1, ...votes.flat().map((v) => v.total));

  const onSlot = (slot: number | null, click?: boolean) => {
    if (click) setPinned((p) => (p === slot ? null : slot));
    else setHover(slot);
  };

  const label = `Planter seen from above. The seedling goes in the middle, ${growing.length} plants around it: ${ORDER.map((cell, i) => (cells[cell] ? `${POS[i]} ${cells[cell]}` : null)).filter(Boolean).join(', ') || 'none yet'}.`;
  const c0 = cellXY(CENTER);
  const plate = (cell: number) => {
    const p = plateXY(cell);
    return { left: `${((p.x - VB.x) / VB.w) * 100}%`, top: `${((p.y - VB.y) / VB.h) * 100}%`, width: `${(PW / VB.w) * 100}%`, height: `${(PH / VB.h) * 100}%` };
  };

  return (
    <div className="planter-wrap">
      <div
        ref={ref}
        className={`planter-art${view.seen ? ' seen' : ''}${view.now ? ' inview' : ''}${active !== null ? ' has-active' : ''}${focus ? ' has-focus' : ''}`}
        role="group"
        aria-label={label}
      >
        <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} aria-hidden="true">
          <defs>
            <linearGradient id={`${id}-plank-top`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8f6a45" /><stop offset="1" stopColor="#6e4f32" /></linearGradient>
            <linearGradient id={`${id}-plank-left`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7e5c3b" /><stop offset="1" stopColor="#664830" /></linearGradient>
            <linearGradient id={`${id}-plank-right`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#5d4129" /><stop offset="1" stopColor="#4d3522" /></linearGradient>
            <linearGradient id={`${id}-plank-bottom`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#755539" /><stop offset="1" stopColor="#5f442c" /></linearGradient>
            <linearGradient id={`${id}-face`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a3320" /><stop offset="0.5" stopColor="#3b2818" /><stop offset="1" stopColor="#2a1c10" /></linearGradient>
            <radialGradient id={`${id}-soil`} cx="0.42" cy="0.4" r="0.75"><stop offset="0" stopColor="#4b3826" /><stop offset="0.7" stopColor="#3a2a1c" /><stop offset="1" stopColor="#2b1f14" /></radialGradient>
            <linearGradient id={`${id}-wall-top`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity="0.7" /><stop offset="1" stopColor="#000" stopOpacity="0" /></linearGradient>
            <linearGradient id={`${id}-wall-left`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#000" stopOpacity="0.55" /><stop offset="1" stopColor="#000" stopOpacity="0" /></linearGradient>
            <radialGradient id={`${id}-mound`}><stop offset="0" stopColor="#21160d" stopOpacity="0.5" /><stop offset="0.6" stopColor="#2a1d12" stopOpacity="0.28" /><stop offset="0.86" stopColor="#6b5139" stopOpacity="0.22" /><stop offset="1" stopColor="#6b5139" stopOpacity="0" /></radialGradient>
            <radialGradient id={`${id}-glow`}><stop offset="0" stopColor="#ffe28a" stopOpacity="0.55" /><stop offset="0.5" stopColor="#ffcf5a" stopOpacity="0.16" /><stop offset="1" stopColor="#ffcf5a" stopOpacity="0" /></radialGradient>
            <radialGradient id={`${id}-light`} cx="0.3" cy="0.25" r="0.95"><stop offset="0" stopColor="#ffe9c4" stopOpacity="0.07" /><stop offset="0.55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.38" /></radialGradient>
            <filter id={`${id}-blur8`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="8" /></filter>
            <filter id={`${id}-beamglow`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3" /></filter>
            <filter id={`${id}-blur3`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.5" /></filter>
            <filter id={`${id}-noise`} x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="7" />
              <feColorMatrix values="0 0 0 0 0.12  0 0 0 0 0.08  0 0 0 0 0.05  0 0 0 -2.4 1.45" />
            </filter>
            {['top', 'left', 'right', 'bottom'].map((k) => {
              const s1 = BOX - RIM;
              const pts = { top: `0,0 ${BOX},0 ${s1},${RIM} ${RIM},${RIM}`, left: `0,0 ${RIM},${RIM} ${RIM},${s1} 0,${BOX}`, right: `${BOX},0 ${BOX},${BOX} ${s1},${s1} ${s1},${RIM}`, bottom: `0,${BOX} ${RIM},${s1} ${s1},${s1} ${BOX},${BOX}` }[k];
              return <clipPath key={k} id={`${id}-clip-${k}`}><polygon points={pts} /></clipPath>;
            })}
            <clipPath id={`${id}-soil-clip`}><rect x={RIM} y={RIM} width={BOX - 2 * RIM} height={BOX - 2 * RIM} /></clipPath>
          </defs>

          <Box id={id} seed={id} />

          <g clipPath={`url(#${id}-soil-clip)`}>
            {/* Tilled mounds, and spots to keep empty */}
            {cells.map((g, cell) => {
              const c = cellXY(cell);
              if (cell === CENTER) return <circle key={cell} cx={c.x} cy={c.y + PLANT_DY} r="34" fill={`url(#${id}-mound)`} />;
              if (g) return <circle key={cell} cx={c.x} cy={c.y + PLANT_DY} r="52" fill={`url(#${id}-mound)`} />;
              return (
                <g key={cell} className="pl-empty">
                  <circle cx={c.x} cy={c.y + PLANT_DY} r="22" fill="none" stroke="#c9ad85" strokeWidth="1" strokeDasharray="3 4" opacity="0.28" />
                  {!editable && <text x={c.x} y={c.y + PLATE_DY} className="pl-note">keep empty</text>}
                </g>
              );
            })}
            {/* Plant shadows */}
            <g filter={`url(#${id}-blur3)`} opacity="0.5">
              {cells.map((g, cell) => g && cell !== CENTER && <circle key={cell} cx={cellXY(cell).x + 5} cy={cellXY(cell).y + PLANT_DY + 7} r="30" fill="#000" />)}
            </g>
            {/* Plants */}
            {ORDER.map((cell, i) => {
              const g = cells[cell];
              if (!g) return null;
              const dim = focus && g !== focus;
              return (
                <g key={`${cell}-${g}`} className={`pl-plant${dim ? ' dim' : ''}`} onPointerEnter={() => onFocus?.(g)} onPointerLeave={() => onFocus?.(null)}>
                  <PlantAt kind={plant} genome={g} cell={cell} index={i} />
                </g>
              );
            })}
            {/* The seedling */}
            <g transform={`translate(${c0.x} ${c0.y + PLANT_DY})`}>
              <circle r="46" fill={`url(#${id}-glow)`} className="pl-glow" />
              <circle r="28" fill="none" stroke="#e0b050" strokeWidth="1.1" strokeDasharray="2 5" className="pl-ring" opacity="0.85" />
              {bloom > 0 && <circle key={`b${bloom}`} r="30" className="pl-burst" fill="none" stroke="#ffe08a" strokeWidth="2.5" />}
              <g key={bloom} className={bloom ? 'pl-pop' : undefined}>
                <g className="pl-seedling">{seedling()}</g>
              </g>
            </g>
            <text x={c0.x} y={c0.y - CELL / 2 + 13} className="pl-note gold">seedling</text>
            <rect x={RIM} y={RIM} width={BOX - 2 * RIM} height={BOX - 2 * RIM} fill={`url(#${id}-light)`} pointerEvents="none" />
            {/* Where the focused clone sits */}
            {focus && cells.map((g, cell) => g === focus && cell !== CENTER && (
              <circle key={cell} cx={cellXY(cell).x} cy={cellXY(cell).y + PLANT_DY} r="50" className="pl-focus" fill="none" stroke="#ffe08a" strokeWidth="2" pointerEvents="none" />
            ))}
          </g>

          {active === null && !reduced && view.now && growing.length > 0 && <Motes cells={cells} seed={key.length} />}

          {/* Gene plates */}
          {cells.map((g, cell) => g && cell !== CENTER && typing !== cell && (
            <Plate key={cell} genome={g} cell={cell} hot={active} onSlot={onSlot} />
          ))}
          <Plate genome="" cell={CENTER} tiles={shown} hot={active} onSlot={onSlot} gold />

          {active !== null && <Flows id={id} cells={cells} slot={active} wins={tiles[active] ?? []} reduced={reduced} />}
        </svg>

        {editable && ORDER.map((cell, i) => {
          const v = editable.values[i] ?? '';
          return (
            <input
              key={cell}
              className={`pl-input${isGenome(v) ? ' valid' : ''}`}
              style={plate(cell)}
              value={v}
              maxLength={6}
              placeholder="······"
              aria-label={`Neighbour ${i + 1}, ${POS[i]}`}
              list={`${id}-suggestions`}
              spellCheck={false}
              autoComplete="off"
              onFocus={() => setTyping(cell)}
              onBlur={() => setTyping(null)}
              onChange={(e) => editable.onChange(i, e.target.value.toUpperCase().replace(/[^GYHWX]/g, ''))}
            />
          );
        })}
        {editable && (
          <datalist id={`${id}-suggestions`}>
            {editable.suggestions.map((s) => <option key={s} value={s} />)}
          </datalist>
        )}
      </div>

      <div className="votes" role="group" aria-label="How each slot is decided">
        <button
          type="button"
          className={`play${play !== null ? ' on' : ''}`}
          onClick={() => { setFinished(false); setPlay((p) => (p === null ? 0 : null)); }}
          disabled={!growing.length}
          aria-label={play === null ? 'Watch the cross, slot by slot' : 'Stop'}
          title={play === null ? 'Watch the cross, slot by slot' : 'Stop'}
        >
          {play === null ? <svg viewBox="0 0 10 12" width="10" height="12" aria-hidden="true"><path d="M0 0L10 6L0 12Z" fill="currentColor" /></svg> : <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><rect width="10" height="10" fill="currentColor" /></svg>}
        </button>
        {votes.map((vs, s) => (
          <button
            key={s}
            type="button"
            className={`vote${active === s ? ' on' : ''}`}
            aria-pressed={pinned === s}
            aria-label={readout(vs, s, want)}
            disabled={vs.length === 0}
            onPointerEnter={() => setHover(s)}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(s)}
            onBlur={() => setHover(null)}
            onClick={() => { setPlay(null); setPinned((p) => (p === s ? null : s)); }}
          >
            <span className="vote-n">{s + 1}</span>
            {vs.map((v) => {
              const g = GENES[v.gene] as string;
              return (
                <span key={g} className={`vr ${isRed(g) ? 'red' : 'green'}${v.wins ? ' win' : ''}`} style={{ ['--p' as string]: `${(v.total / max) * 100}%` }}>
                  <b>{g}</b>{one(v.total)}
                </span>
              );
            })}
          </button>
        ))}
      </div>
      <p className="vote-read small" aria-live="polite">
        {active !== null
          ? readout(votes[active] ?? [], active, want)
          : finished
            ? summary()
            : growing.length
            ? 'Each slot goes to the gene with the most weight around the seedling: green genes count 0.6, red genes 1.0. Press play, or point at a slot, to watch it decided.'
            : 'Fill in the plants around the seedling to see how each slot is decided.'}
      </p>
    </div>
  );
}
