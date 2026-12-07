import { useEffect, useRef } from 'react';
import { GENES } from '../engine/genes';
import { DEFAULT_SETTINGS, type Settings } from '../state/model';

interface Props {
  open: boolean;
  settings: Settings;
  onChange: (s: Settings) => void;
  onClose: () => void;
}

const CHANCES = [1, 0.5, 0.25, 0.125, 0.0625];

export function SettingsDialog({ open, settings: s, onChange, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...s, [k]: v });
  const num = (v: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || lo)));

  return (
    <dialog ref={ref} className="settings" onClose={onClose} aria-labelledby="settings-title">
      <form method="dialog">
        <div className="card-head">
          <h2 id="settings-title">Options</h2>
          <button type="submit" className="ghost" aria-label="Close options">Close</button>
        </div>

        <fieldset>
          <legend>Crossbreeding</legend>
          <label>
            <span>Generations <b>{s.generations}</b></span>
            <input type="range" min={1} max={4} value={s.generations} onChange={(e) => set('generations', +e.target.value)} />
            <small>How many breeding rounds to plan. More rounds can reach better clones through stepping-stone clones.</small>
          </label>
          <div className="pair">
            <label>
              <span>Fewest plants</span>
              <select value={s.minPlants} onChange={(e) => { const v = +e.target.value; onChange({ ...s, minPlants: v, maxPlants: Math.max(v, s.maxPlants) }); }}>
                {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
            <label>
              <span>Most plants</span>
              <select value={s.maxPlants} onChange={(e) => { const v = +e.target.value; onChange({ ...s, maxPlants: v, minPlants: Math.min(v, s.minPlants) }); }}>
                {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
          </div>
          <small>Plants around the target in one cross. 2 to 5 is a good balance; 8 can find more but takes much longer.</small>
          <label>
            <span>Clones carried into the next generation</span>
            <input type="number" min={1} max={100} value={s.perGeneration} onChange={(e) => set('perGeneration', num(e.target.value, 1, 100))} />
            <small>The best new clones from each round that are tried again in the next. Higher finds more but is slower.</small>
          </label>
          <label>
            <span>Lowest chance per seedling</span>
            <select value={s.minChance} onChange={(e) => set('minChance', +e.target.value)}>
              {CHANCES.map((c) => <option key={c} value={c}>{c === 1 ? '100% (no coin flips)' : `${c * 100}% (1 in ${1 / c} seedlings)`}</option>)}
            </select>
            <small>Ties between genes are random. Lower allows more gambling, so you'll need more tries for a hit.</small>
          </label>
          <label className="check">
            <input type="checkbox" checked={s.repeat} onChange={(e) => set('repeat', e.target.checked)} />
            <span>Allow the same clone more than once in a cross</span>
          </label>
        </fieldset>

        <fieldset>
          <legend>Gene scores</legend>
          <div className="scores">
            {GENES.map((g) => (
              <label key={g}>
                <span className={`g ${g}`}>{g}</span>
                <input type="number" step={0.1} value={s.scores[g]} onChange={(e) => set('scores', { ...s.scores, [g]: Number(e.target.value) || 0 })} />
              </label>
            ))}
          </div>
          <small>Used to rank results when no goal is set, and to pick which clones to carry forward.</small>
        </fieldset>

        <fieldset>
          <legend>Performance and sound</legend>
          <label>
            <span>Workers <b>{s.workers}</b></span>
            <input type="range" min={1} max={16} value={s.workers} onChange={(e) => set('workers', +e.target.value)} />
            <small>Parallel CPU threads. Your device reports {navigator.hardwareConcurrency || 'unknown'} cores. Lower it if your PC struggles.</small>
          </label>
          <label className="check">
            <input type="checkbox" checked={s.sound} onChange={(e) => set('sound', e.target.checked)} />
            <span>Beep when the scanner adds a clone</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={s.sortScans} onChange={(e) => set('sortScans', e.target.checked)} />
            <span>Sort scanned clones into a list per plant, from the item name in game</span>
          </label>
        </fieldset>

        <div className="row">
          <button type="button" className="ghost" onClick={() => onChange({ ...DEFAULT_SETTINGS, scores: { ...DEFAULT_SETTINGS.scores } })}>Reset to defaults</button>
          <button type="submit" className="primary">Done</button>
        </div>
      </form>
    </dialog>
  );
}
