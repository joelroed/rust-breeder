import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { describeCounts, isGenome } from '../engine/genes';
import { calculate, estimateWork, type CalcResult, type Progress, type RankedResult } from '../engine/planner';
import type { Plant, Settings } from '../state/model';
import { AbortedError, createWorkerRunner } from '../workers/workerRunner';
import { Genes } from './Genes';
import { GearIcon, StopIcon } from './Icons';
import { PathView } from './PathView';

const HARD_LIMIT = 400_000_000;
const SLOW_LIMIT = 40_000_000;

interface Props {
  genomes: string[];
  /** The plant being bred. */
  plant: Plant;
  owned: Set<string>;
  /** Copies you have of each clone. */
  have: ReadonlyMap<string, number>;
  settings: Settings;
  target: string;
  openSettings: () => void;
  onAddBred: (genome: string) => void;
  /** Genome of the pinned plan, if any. */
  pinned: string | null;
  onPin: (result: RankedResult) => void;
  /** The active plan, shown above the clone box. */
  planPanel: ReactNode;
  /** Scan button, placed in the toolbar between Calculate and Options. */
  scanButton: ReactNode;
  /** Live scanner feedback, shown under the toolbar. */
  scanPanel: ReactNode;
  /** The clone box. */
  children: ReactNode;
}

const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function Calculator({ genomes, plant, owned, have, settings, target, openSettings, onAddBred, pinned, onPin, planPanel, scanButton, scanPanel, children }: Props) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<CalcResult | null>(null);
  const [resultKey, setResultKey] = useState('');
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(0);
  const abort = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLElement>(null);

  // Stop a running calculation when the list is switched (this component remounts per list).
  useEffect(() => () => abort.current?.abort(), []);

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
      setError('That is too many combinations to check. Lower the max plants, generations or plants carried per generation in Options, or untick some clones.');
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
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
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
          ? `Path found to ${goal} in ${plural(top!.generations, 'generation')}.`
          : `No path to ${goal} within ${settings.generations} generation${settings.generations > 1 ? 's' : ''}. Showing the best clones you can reach. Try more generations or a lower minimum chance.`
        : `Best reachable clone: ${top!.record.genome} (${describeCounts(top!.record.genome)}).`;

  return (
    <>
      <div className="toolbar">
        {running ? (
          <button type="button" className="danger" onClick={() => abort.current?.abort()}>Stop <StopIcon /></button>
        ) : (
          <button
            type="button"
            className="primary"
            onClick={run}
            disabled={genomes.length < 2}
            title={genomes.length < 2 ? 'Add at least 2 clones first' : goal ? `Find a path to ${goal}` : 'Find the best crossbreeds'}
          >
            Calculate
          </button>
        )}
        {scanButton}
        <button type="button" onClick={openSettings}>Options <GearIcon /></button>
      </div>

      <p className="meta-line">
        <span>{genomes.length} clone{genomes.length === 1 ? '' : 's'}</span>
        <span>{goal ? `target ${goal}` : 'no target'}</span>
        <span>{settings.generations} gen</span>
        <span>{settings.minPlants}–{settings.maxPlants} plants</span>
        <span>≥{pct(settings.minChance)}</span>
        <span className={work > SLOW_LIMIT ? 'warn' : ''}>~{work.toLocaleString()} plantings</span>
      </p>

      {progress && (
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.fraction * 100)}>
          <div className="bar"><i style={{ width: `${progress.fraction * 100}%` }} /></div>
          <span className="small mute">Generation {progress.generation} of {progress.generations} · {Math.round(progress.fraction * 100)}%</span>
        </div>
      )}
      {error && <p className="err notice" role="alert">{error}</p>}

      {scanPanel}
      {planPanel}
      {children}

      {result && (
        <section className="results" ref={resultsRef} aria-labelledby="results-title">
          <h2 id="results-title" className="eyebrow">Results</h2>
          <p className={`summary${goal && result.targetReached ? ' win' : ''}`}>{summary}</p>
          {resultKey !== key && <p className="small mute">Your clones or options changed since this result. Calculate again to update it.</p>}
          <ol className="result-list">
            {result.results.map((r, i) => (
              <li key={r.record.genome} className={open === i ? 'open' : ''}>
                <button type="button" className="result" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  <span className="rank">{i + 1}</span>
                  <Genes genome={r.record.genome} />
                  <span className="meta">
                    <span>{describeCounts(r.record.genome)}</span>
                    <span className="mute">
                      {plural(r.generations, 'generation')} · up to {r.seeds} tries · hardest {pct(r.hardestStep)}
                    </span>
                  </span>
                  {r.matchesTarget && <span className="tag bred">target</span>}
                  <span className="score">{r.score}</span>
                  <span className="chev" aria-hidden="true" />
                </button>
                {open === i && (
                  <PathView path={r.path} plant={plant} owned={owned} have={have} onAdd={onAddBred} onPin={() => onPin(r)} pinned={pinned === r.record.genome} />
                )}
              </li>
            ))}
          </ol>
          <p className="small mute">
            Checked {result.checked.toLocaleString()} plantings over {result.generationsRun} generation{result.generationsRun > 1 ? 's' : ''}, {result.reachable.toLocaleString()} new clones reachable.
          </p>
        </section>
      )}
    </>
  );
}
