import { useMemo, useRef, useState } from 'react';
import { describeCounts, isGenome } from '../engine/genes';
import { calculate, estimateWork, type CalcResult, type Progress } from '../engine/planner';
import type { Settings } from '../state/model';
import { AbortedError, createWorkerRunner } from '../workers/workerRunner';
import { Genes } from './Genes';
import { PathView } from './PathView';

const PRESETS = ['GGGYYY', 'GGGGYY', 'GGYYYY', 'GGGGGY', 'YYYYYG'];
const HARD_LIMIT = 400_000_000;
const SLOW_LIMIT = 40_000_000;

interface Props {
  genomes: string[];
  owned: Set<string>;
  settings: Settings;
  target: string;
  setTarget: (t: string) => void;
  openSettings: () => void;
  onAddBred: (genome: string) => void;
}

const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;

export function Calculator({ genomes, owned, settings, target, setTarget, openSettings, onAddBred }: Props) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<CalcResult | null>(null);
  const [resultKey, setResultKey] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(0);
  const abort = useRef<AbortController | null>(null);

  const goal = isGenome(target) ? target : null;
  const key = JSON.stringify([genomes, settings, goal]);
  const work = useMemo(() => estimateWork(genomes.length, settings), [genomes.length, settings]);

  const run = async () => {
    setError('');
    if (genomes.length < 2) {
      setError('Add at least 2 clones (and keep them ticked) to calculate.');
      return;
    }
    if (work > HARD_LIMIT) {
      setError('That is too many combinations to check. Lower the max plants, generations or plants carried per generation in settings, or untick some clones.');
      return;
    }
    const ac = new AbortController();
    abort.current = ac;
    const { run: runner, dispose } = createWorkerRunner(settings.workers, ac.signal);
    setRunning(true);
    setProgress({ generation: 1, generations: settings.generations, fraction: 0 });
    try {
      const res = await calculate(genomes, { ...settings, target: goal, limit: 25 }, runner, setProgress);
      setResult(res);
      setResultKey(key);
      setOpen(res.results.length ? 0 : null);
    } catch (err) {
      if (!(err instanceof AbortedError)) setError(err instanceof Error ? err.message : String(err));
    } finally {
      dispose();
      setRunning(false);
      setProgress(null);
      abort.current = null;
    }
  };

  const top = result?.results[0];
  const summary = !result
    ? null
    : result.results.length === 0
      ? 'No cross makes a new clone with these settings. Try more plants, a lower minimum chance or different clones.'
      : goal
        ? result.targetReached
          ? `Path found to ${goal} in ${top!.path.length} step${top!.path.length > 1 ? 's' : ''}.`
          : `No path to ${goal} within ${settings.generations} generation${settings.generations > 1 ? 's' : ''}. Showing the best clones you can reach. Try more generations or a lower minimum chance.`
        : `Best reachable clone: ${top!.record.genome} (${describeCounts(top!.record.genome)}).`;

  return (
    <section className="card" aria-labelledby="calc-title">
      <div className="card-head">
        <h2 id="calc-title">Crossbreed calculator</h2>
        <button type="button" className="ghost small" onClick={openSettings}>
          {settings.generations} gen · {settings.minPlants}–{settings.maxPlants} plants · ≥{pct(settings.minChance)} · {settings.workers} worker{settings.workers > 1 ? 's' : ''}
        </button>
      </div>

      <div className="goal">
        <label htmlFor="goal">Goal clone, in any order (optional)</label>
        <div className="row">
          <input
            id="goal"
            value={target}
            maxLength={6}
            placeholder="e.g. GGGYYY"
            spellCheck={false}
            className="goal-input"
            onChange={(e) => setTarget(e.target.value.toUpperCase().replace(/[^GYHWX]/g, ''))}
          />
          {PRESETS.map((p) => (
            <button key={p} type="button" className={`chip${target === p ? ' on' : ''}`} onClick={() => setTarget(target === p ? '' : p)}>{p}</button>
          ))}
        </div>
        {target && !goal && <p className="small err">A goal needs exactly 6 letters.</p>}
      </div>

      <div className="row run">
        {running ? (
          <button type="button" className="danger grow" onClick={() => abort.current?.abort()}>Stop</button>
        ) : (
          <button type="button" className="primary grow" onClick={run} disabled={genomes.length < 2}>
            {goal ? `Find a path to ${goal}` : 'Find the best crossbreeds'}
          </button>
        )}
      </div>
      <p className="small mute">
        {genomes.length} clones in use, about {work.toLocaleString()} plantings to check
        {work > SLOW_LIMIT && work <= HARD_LIMIT ? '. This may take a while.' : '.'}
      </p>

      {progress && (
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.fraction * 100)}>
          <div className="bar"><i style={{ width: `${progress.fraction * 100}%` }} /></div>
          <span className="small mute">Generation {progress.generation} of {progress.generations}, {Math.round(progress.fraction * 100)}%</span>
        </div>
      )}
      {error && <p className="err" role="alert">{error}</p>}

      {result && (
        <div className="results">
          <p className={`summary${goal && result.targetReached ? ' win' : ''}`}>{summary}</p>
          {resultKey !== key && <p className="small mute">Your clones or settings changed since this result. Calculate again to update it.</p>}
          <ol className="result-list">
            {result.results.map((r, i) => (
              <li key={r.record.genome} className={open === i ? 'open' : ''}>
                <button type="button" className="result" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  <span className="rank">{i + 1}</span>
                  <Genes genome={r.record.genome} />
                  <span className="meta">
                    <span>{describeCounts(r.record.genome)}</span>
                    <span className="mute">
                      {r.path.length} step{r.path.length > 1 ? 's' : ''} · hardest {pct(r.hardestStep)}
                    </span>
                  </span>
                  {r.matchesTarget && <span className="tag bred">goal</span>}
                  <span className="score">{r.score}</span>
                </button>
                {open === i && <PathView path={r.path} owned={owned} onAdd={onAddBred} />}
              </li>
            ))}
          </ol>
          <p className="small mute">
            Checked {result.checked.toLocaleString()} plantings over {result.generationsRun} generation{result.generationsRun > 1 ? 's' : ''}, {result.reachable.toLocaleString()} new clones reachable.
          </p>
        </div>
      )}
    </section>
  );
}
