import type { PlantRecord } from '../engine/planner';
import { Genes } from './Genes';
import { Planter } from './Planter';

interface Props {
  path: PlantRecord[];
  owned: Set<string>;
  onAdd: (genome: string) => void;
}

const seedsText = (p: number) => (p >= 0.999 ? 'every seed' : `about 1 in ${Math.round(1 / p)} seeds`);

export function PathView({ path, owned, onAdd }: Props) {
  const stepOf = new Map(path.map((s, i) => [s.genome, i + 1]));
  return (
    <ol className="path">
      {path.map((step, i) => {
        const counts = new Map<string, number>();
        for (const p of step.parents) counts.set(p, (counts.get(p) ?? 0) + 1);
        const neededLater = Math.max(0, ...path.slice(i + 1).map((s) => s.parents.filter((p) => p === step.genome).length));
        const isLast = i === path.length - 1;
        return (
          <li key={step.genome} className="step">
            <div className="step-head">
              <h3>Step {i + 1}</h3>
              <span className="small mute">{step.parents.length} plants around the target</span>
            </div>
            <div className="step-body">
              <Planter parents={step.parents} />
              <div className="step-info">
                <ul className="parents">
                  {[...counts].map(([g, n]) => (
                    <li key={g}>
                      <b className="count">{n}×</b>
                      <Genes genome={g} size="sm" />
                      <span className="small mute">{owned.has(g) ? 'you have' : stepOf.has(g) ? `from step ${stepOf.get(g)}` : ''}</span>
                    </li>
                  ))}
                </ul>
                <div className="result-line">
                  <span className="arrow" aria-hidden="true">→</span>
                  <Genes genome={step.genome} />
                </div>
                <p className="small">
                  <b>{Math.round(step.prob * 1000) / 10}%</b> per seed, {seedsText(step.prob)}.
                  {!isLast && neededLater > 0 && <> Clone it until you have <b>{neededLater}</b> for the next steps.</>}
                </p>
                {!owned.has(step.genome) && (
                  <button type="button" onClick={() => onAdd(step.genome)}>I bred it, add to clones</button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
