import { useState } from 'react';
import { generationsOf, neededLater, nextStep, seedsFor, shortfalls } from '../engine/plan';
import type { PlantRecord } from '../engine/planner';
import type { Plant } from '../state/model';
import { Genes } from './Genes';
import { Planter } from './Planter';

interface Props {
  path: PlantRecord[];
  /** What's being bred, for the planter drawing. */
  plant: Plant;
  owned: Set<string>;
  /** Copies you have of each owned clone. */
  have: ReadonlyMap<string, number>;
  onAdd: (genome: string) => void;
  /** Results mode: pin this path as the active plan. */
  onPin?: () => void;
  pinned?: boolean;
  /** Plan mode: finished plantings (by index in path), ticked off one by one. */
  plan?: { done: ReadonlySet<number>; onToggle: (index: number) => void };
}

const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;

function seedLine(p: number) {
  if (p >= 0.999) return <>Every seedling comes out right, so <b>1</b> try is enough.</>;
  const n = seedsFor(p);
  return <><b>{pct(p)}</b> per seedling. Expect to need up to <b>{n}</b> tries in the target spot (95% sure). Stop at the first hit.</>;
}

interface StepProps {
  step: PlantRecord;
  plant: Plant;
  /** Where each parent comes from, given how many are needed. */
  note: (genome: string, need: number) => string;
  later: number;
  done: boolean;
  next: boolean;
  /** Plan mode: tick the planting off. */
  onToggle?: () => void;
  /** Results mode: add the bred clone. */
  onAdd?: () => void;
}

function Step({ step, plant, note, later, done, next, onToggle, onAdd }: StepProps) {
  const [focus, setFocus] = useState<string | null>(null);
  const counts = new Map<string, number>();
  for (const p of step.parents) counts.set(p, (counts.get(p) ?? 0) + 1);
  const title = (
    <>
      <h3>Breed</h3>
      <Genes genome={step.genome} size="sm" />
    </>
  );
  return (
    <li className={`step${done ? ' done' : ''}${next ? ' next' : ''}`}>
      <div className="step-head">
        {onToggle ? (
          <label className="step-check">
            <input type="checkbox" checked={done} onChange={onToggle} aria-label={`Bred ${step.genome}`} />
            {title}
            {next && <span className="tag next-tag">next</span>}
          </label>
        ) : (
          <span className="step-title">{title}</span>
        )}
        <span className="small mute">{step.parents.length} plants around the seedling</span>
      </div>
      {!done && (
        <div className="step-body">
          <Planter parents={step.parents} plant={plant} want={step.genome} focus={focus} onFocus={setFocus} />
          <div className="step-info">
            <ul className="parents">
              {[...counts].map(([g, n]) => (
                <li key={g} className={focus === g ? 'focus' : ''} onPointerEnter={() => setFocus(g)} onPointerLeave={() => setFocus(null)}>
                  <b className="count">{n}×</b>
                  <Genes genome={g} size="sm" />
                  <span className="small mute">{note(g, n)}</span>
                </li>
              ))}
            </ul>
            <p className="small">
              {seedLine(step.prob)}
              {later > 1 && <> Then clone it until you have <b>{later}</b>.</>}
            </p>
            {onAdd && <button type="button" onClick={onAdd}>I bred it, add to clones</button>}
            {onToggle && <p className="small mute">Tick it when you've bred it. It's added to your clones.</p>}
          </div>
        </div>
      )}
    </li>
  );
}

/** The recipe, one generation at a time. Plantings in a generation grow at the same time. */
export function PathView({ path, plant, owned, have, onAdd, onPin, pinned, plan }: Props) {
  const gens = generationsOf(path);
  const genOf = new Map(path.map((s, i) => [s.genome, gens[i]!]));
  const rounds = Math.max(0, ...gens);
  const short = shortfalls(path, have);
  const next = plan ? nextStep(path, plan.done) : -1;
  const totalSeeds = path.reduce((n, s) => n + seedsFor(s.prob), 0);

  const planting = (step: PlantRecord, i: number) => (
    <Step
      key={step.genome}
      step={step}
      plant={plant}
      note={(g, n) => (owned.has(g) ? ((have.get(g) ?? 1) < n ? `you have ${have.get(g) ?? 1}` : 'you have') : genOf.has(g) ? `bred in generation ${genOf.get(g)}` : '')}
      later={neededLater(path, i)}
      done={plan?.done.has(i) ?? false}
      next={i === next}
      onToggle={plan ? () => plan.onToggle(i) : undefined}
      onAdd={!plan && !owned.has(step.genome) ? () => onAdd(step.genome) : undefined}
    />
  );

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
      {Array.from({ length: rounds }, (_, r) => {
        const inGen = path.map((s, i) => [s, i] as const).filter(([, i]) => gens[i] === r + 1);
        return (
          <section key={r} className="gen">
            <h3 className="gen-head eyebrow">
              Generation {r + 1}
              {inGen.length > 1 && <span className="small mute"> · plant these {inGen.length} at the same time</span>}
            </h3>
            <ol className="path">{inGen.map(([s, i]) => planting(s, i))}</ol>
          </section>
        );
      })}
      {onPin && (
        <div className="path-foot">
          <span className="small mute">Up to about {totalSeeds} tries in total, over {rounds} generation{rounds === 1 ? '' : 's'}.</span>
          <button type="button" className={pinned ? '' : 'primary'} onClick={onPin} disabled={pinned}>
            {pinned ? 'Pinned as your plan' : 'Pin as plan'}
          </button>
        </div>
      )}
    </div>
  );
}
