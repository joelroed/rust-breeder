import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { crossSlots, slotVotes, type SlotVote } from '../engine/cross';
import { GENES, isGenome, toIndices, type Gene } from '../engine/genes';
import type { Plant } from '../state/model';
import { ASPECT, CENTER, Scene, type SceneInput } from './planter/render';

/** Neighbour cells around the centre, orthogonal first. Indices into a 3x3 grid. */
const ORDER = [1, 3, 5, 7, 0, 2, 6, 8];

const NAMES: Record<Gene, string> = { G: 'growth', Y: 'yield', H: 'hardiness', W: 'water', X: 'empty' };
const isRed = (g: string) => g === 'W' || g === 'X';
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

function Tiles({ slots, active, onSlot }: { slots: string[][]; active: number | null; onSlot?: (slot: number | null, click?: boolean) => void }) {
  return (
    <span className="sign-tiles">
      {slots.map((opts, s) => (
        <span
          key={s}
          className={`st${opts.length > 1 ? ' split' : ''}${active === s ? ' on' : ''}`}
          onPointerEnter={onSlot && (() => onSlot(s))}
          onPointerLeave={onSlot && (() => onSlot(null))}
          onClick={onSlot && (() => onSlot(s, true))}
        >
          {opts.length === 0 ? <i className="g unknown">?</i> : opts.map((g) => <i key={g} className={`g ${g}`}>{g}</i>)}
        </span>
      ))}
    </span>
  );
}

export function Planter({ parents, plant = 'other', want, focus = null, onFocus, editable }: Props) {
  const reduced = useReducedMotion();
  const artRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const signRefs = useRef<(HTMLDivElement | null)[]>([]);
  const sceneRef = useRef<Scene | null>(null);
  const loop = useRef({ raf: 0, inview: false, last: 0 });
  const inputRef = useRef<SceneInput | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; yaw: number; pitch: number; touch: boolean } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  /** Playback: the slot being shown, slot by slot. */
  const [play, setPlay] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const [typing, setTyping] = useState<number | null>(null);
  const [tile, setTile] = useState(13);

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
        setFinished(true);
      } else setPlay(play + 1);
    }, 1500);
    return () => clearTimeout(t);
  }, [play]);
  useEffect(() => {
    setPlay(null);
    setFinished(false);
  }, [key]);
  useEffect(() => {
    if (hover !== null || pinned !== null) setFinished(false);
  }, [hover, pinned]);
  const shown = play === null ? tiles : tiles.map((t, s) => (s > play ? [] : t));
  /** The seedling once grown: tied slots go the way you want when they can. */
  const grownInto = finished ? tiles.map((t, s) => (want && t.includes(want[s] as string) ? want[s] : t[0])).join('') : null;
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

  /* ------------------------------------------------ The canvas and its loop */

  const placeSigns = () => {
    const scene = sceneRef.current;
    if (!scene) return;
    for (let cell = 0; cell < 9; cell++) {
      const el = signRefs.current[cell];
      if (!el) continue;
      const [x, y] = scene.anchor(cell);
      const v = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (el.style.transform !== v) el.style.transform = v;
    }
  };

  const kick = () => {
    const l = loop.current;
    if (l.raf || !sceneRef.current) return;
    const step = (now: number) => {
      l.raf = 0;
      const scene = sceneRef.current;
      if (!scene || !l.inview) return;
      // Wind alone runs at about 30 frames a second, to go easy on batteries.
      if (scene.calm && now - l.last < 30) {
        l.raf = requestAnimationFrame(step);
        return;
      }
      l.last = now;
      const busy = scene.render(now);
      scene.calm = busy === 1;
      placeSigns();
      if (busy) l.raf = requestAnimationFrame(step);
    };
    l.raf = requestAnimationFrame(step);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const art = artRef.current;
    if (!canvas || !art) return;
    const scene = new Scene(canvas);
    sceneRef.current = scene;
    if (inputRef.current) scene.input = inputRef.current;
    const size = () => {
      const w = art.clientWidth;
      if (!w) return;
      scene.resize(w, Math.min(2.5, window.devicePixelRatio || 1));
      // Six tiles must fit across one cell.
      setTile(Math.max(10, Math.min(17, Math.floor(w / 31))));
      scene.render(performance.now());
      placeSigns();
      kick();
    };
    const ro = new ResizeObserver(size);
    ro.observe(art);
    size();
    const io = new IntersectionObserver(([e]) => {
      loop.current.inview = !!e?.isIntersecting;
      if (loop.current.inview) {
        scene.show(performance.now());
        kick();
      } else scene.release();
    }, { rootMargin: '60px' });
    io.observe(art);
    const l = loop.current;
    return () => {
      ro.disconnect();
      io.disconnect();
      cancelAnimationFrame(l.raf);
      l.raf = 0;
      sceneRef.current = null;
    };
  }, []);

  const wins = active === null ? [] : (tiles[active] ?? []);
  useLayoutEffect(() => {
    inputRef.current = { kind: plant, cells, center: grownInto, focus, holes: !!editable, slot: active, wins, reduced };
    const scene = sceneRef.current;
    if (!scene) return;
    scene.input = inputRef.current;
    if (!loop.current.raf) {
      scene.render(performance.now());
      placeSigns();
    }
    kick();
  });

  /* ------------------------------------------------ Pointer: turn and point */

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const scene = sceneRef.current;
    if (!scene || e.button !== 0 || reduced) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: scene.orbit.yaw, pitch: scene.orbit.pitch, touch: e.pointerType !== 'mouse' };
    scene.orbit.held = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    kick();
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const d = drag.current;
    if (d && d.id === e.pointerId) {
      const yaw = d.yaw + (e.clientX - d.x) * 0.007;
      const pitch = d.touch ? d.pitch : d.pitch - (e.clientY - d.y) * 0.004;
      scene.orbit.yaw = Math.max(-0.75, Math.min(0.75, yaw));
      scene.orbit.pitch = Math.max(-0.42, Math.min(0.4, pitch));
      kick();
      return;
    }
    if (!onFocus || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    const cell = scene.hit(e.clientX - r.left, e.clientY - r.top);
    const g = cell !== null && cell !== CENTER ? cells[cell] : null;
    if ((g ?? null) !== focus) onFocus(g ?? null);
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const scene = sceneRef.current;
    if (!scene || drag.current?.id !== e.pointerId) return;
    drag.current = null;
    scene.orbit.held = false;
    kick();
  };

  const label = `Planter, drawn in 3D. The seedling goes in the middle, ${growing.length} plants around it: ${ORDER.map((cell, i) => (cells[cell] ? `${POS[i]} ${cells[cell]}` : null)).filter(Boolean).join(', ') || 'none yet'}.`;

  return (
    <div className="planter-wrap">
      <div
        ref={artRef}
        className={`planter-art${active !== null ? ' has-active' : ''}${focus ? ' has-focus' : ''}`}
        style={{ aspectRatio: `1 / ${ASPECT.toFixed(4)}`, ['--t' as string]: `${tile}px` }}
        role="group"
        aria-label={label}
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => !drag.current && onFocus?.(null)}
          title="Drag to turn the planter"
        />
        {Array.from({ length: 9 }, (_, cell) => {
          const g = cells[cell];
          const i = ORDER.indexOf(cell);
          const ref = (el: HTMLDivElement | null) => {
            signRefs.current[cell] = el;
          };
          if (cell === CENTER) {
            return (
              <div key={cell} ref={ref} className={`sign seed${finished ? ' done' : ''}`}>
                <Tiles slots={shown} active={active} onSlot={growing.length ? onSlot : undefined} />
              </div>
            );
          }
          if (editable) {
            const v = editable.values[i] ?? '';
            const valid = isGenome(v);
            return (
              <div key={cell} ref={ref} className={`sign edit${valid ? ' valid' : ''}${typing === cell ? ' typing' : ''}`}>
                {valid && typing !== cell && <Tiles slots={[...v].map((c) => [c])} active={active} />}
                <input
                  value={v}
                  maxLength={6}
                  placeholder="+ genes"
                  aria-label={`Neighbour ${i + 1}, ${POS[i]}`}
                  list="planter-suggestions"
                  spellCheck={false}
                  autoComplete="off"
                  onFocus={() => setTyping(cell)}
                  onBlur={() => setTyping(null)}
                  onChange={(e) => editable.onChange(i, e.target.value.toUpperCase().replace(/[^GYHWX]/g, ''))}
                />
              </div>
            );
          }
          if (!g) return <div key={cell} ref={ref} className="sign empty" aria-hidden="true">keep empty</div>;
          return (
            <div
              key={cell}
              ref={ref}
              className={`sign${focus === g ? ' focus' : ''}${focus && focus !== g ? ' dim' : ''}`}
              onPointerEnter={() => onFocus?.(g)}
              onPointerLeave={() => onFocus?.(null)}
            >
              <Tiles slots={[...g].map((c) => [c])} active={active} onSlot={onSlot} />
            </div>
          );
        })}
        {editable && (
          <datalist id="planter-suggestions">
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
