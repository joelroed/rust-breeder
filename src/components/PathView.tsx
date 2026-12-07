import { neededLater, nextStep, seedsFor, shortfalls } from '../engine/plan';
import type { PlantRecord } from '../engine/planner';
import { Genes } from './Genes';
import { Planter } from './Planter';

interface Props {
  path: PlantRecord[];
  owned: Set<string>;
  /** Copies you have of each owned clone. */
  have: ReadonlyMap<string, number>;
  onAdd: (genome: string) => void;
  /** Results mode: pin this path as the active plan. */
  onPin?: () => void;
  pinned?: boolean;
  /** Plan mode: finished steps, toggled with a checkbox per step. */
  plan?: { done: ReadonlySet<number>; onToggle: (index: number) => void };
}

const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;

function seedLine(p: number) {
  if (p >= 0.999) return <>Every seed comes out right, so plant <b>1</b>.</>;
  const n = seedsFor(p);
  return <><b>{pct(p)}</b> per seed. Plant <b>{n}</b> seeds to be 95% sure of at least one hit.</>;
}

export function PathView({ path, owned, have, onAdd, onPin, pinned, plan }: Props) {
  const stepOf = new Map(path.map((s, i) => [s.genome, i + 1]));
  const short = shortfalls(path, have);
  const next = plan ? nextStep(path, plan.done) : -1;
  const totalSeeds = path.reduce((n, s) => n + seedsFor(s.prob), 0);

  return (
    <div className="path-wrap">
      {short.length > 0 && (
        <div className="prep" role="note">
          <b>Before you start, clone:</b>
          <ul>
            {short.map((s) => (
              <li key={s.genome}>
                <Genes genome={s.genome} size="sm" />
                <span className="small">until you have <b>{s.need}</b> (you have {s.have})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ol className="path">
        {path.map((step, i) => {
          const counts = new Map<string, number>();
          for (const p of step.parents) counts.set(p, (counts.get(p) ?? 0) + 1);
          const later = neededLater(path, i);
          const done = plan?.done.has(i) ?? false;
          const cls = `step${done ? ' done' : ''}${i === next ? ' next' : ''}`;
          return (
            <li key={step.genome} className={cls}>
              <div className="step-head">
                {plan ? (
                  <label className="step-check">
                    <input type="checkbox" checked={done} onChange={() => plan.onToggle(i)} />
                    <h3>Step {i + 1}</h3>
                    {done ? <Genes genome={step.genome} size="sm" /> : i === next ? <span className="tag next-tag">next</span> : null}
                  </label>
                ) : (
                  <h3>Step {i + 1}</h3>
                )}
                <span className="small mute">{step.parents.length} plants around the target</span>
              </div>
              {!done && (
                <div className="step-body">
                  <Planter parents={step.parents} />
                  <div className="step-info">
                    <ul className="parents">
                      {[...counts].map(([g, n]) => (
                        <li key={g}>
                          <b className="count">{n}×</b>
                          <Genes genome={g} size="sm" />
                          <span className="small mute">
                            {owned.has(g) ? ((have.get(g) ?? 1) < n ? `you have ${have.get(g) ?? 1}` : 'you have') : stepOf.has(g) ? `from step ${stepOf.get(g)}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="result-line">
                      <span className="arrow" aria-hidden="true">→</span>
                      <Genes genome={step.genome} />
                    </div>
                    <p className="small">
                      {seedLine(step.prob)}
                      {later > 1 && <> Then clone it until you have <b>{later}</b>.</>}
                    </p>
                    {!plan && !owned.has(step.genome) && (
                      <button type="button" onClick={() => onAdd(step.genome)}>I bred it, add to clones</button>
                    )}
                    {plan && !done && <p className="small mute">Tick the step when you've bred it. It's added to your clones.</p>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {onPin && (
        <div className="path-foot">
          <span className="small mute">About {totalSeeds} seeds in total across {path.length} step{path.length > 1 ? 's' : ''}.</span>
          <button type="button" className={pinned ? '' : 'primary'} onClick={onPin} disabled={pinned}>
            {pinned ? 'Pinned as your plan' : 'Pin as plan'}
          </button>
        </div>
      )}
    </div>
  );
}
