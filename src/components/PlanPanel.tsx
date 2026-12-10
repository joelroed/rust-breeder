import { useState } from 'react';
import type { Plan, Plant } from '../state/model';
import { Genes } from './Genes';
import { PathView } from './PathView';

interface Props {
  plan: Plan;
  plant: Plant;
  owned: Set<string>;
  have: ReadonlyMap<string, number>;
  onToggle: (index: number) => void;
  onUnpin: () => void;
  onAdd: (genome: string) => void;
}

export function PlanPanel({ plan, plant, owned, have, onToggle, onUnpin, onAdd }: Props) {
  const [open, setOpen] = useState(true);
  const [confirm, setConfirm] = useState(false);
  const done = new Set(plan.done);
  const finished = done.size === plan.path.length;

  return (
    <section className={`plan${finished ? ' finished' : ''}`} aria-labelledby="plan-title">
      <div className="plan-head">
        <h2 id="plan-title" className="eyebrow">Active plan</h2>
        <Genes genome={plan.genome} size="sm" />
        <span className="small mute">{done.size} of {plan.path.length} bred</span>
        <span className="grow" />
        <button type="button" className="ghost sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button>
        {confirm ? (
          <>
            <button type="button" className="danger sm" onClick={onUnpin}>Unpin?</button>
            <button type="button" className="ghost sm" onClick={() => setConfirm(false)}>Keep</button>
          </>
        ) : (
          <button type="button" className="ghost sm" onClick={() => (finished ? onUnpin() : setConfirm(true))}>Unpin</button>
        )}
      </div>
      <div className="bar"><i style={{ width: `${(done.size / plan.path.length) * 100}%` }} /></div>
      {finished && <p className="plan-done">Plan complete. {plan.genome} is in your clones.</p>}
      {open && !finished && <PathView path={plan.path} plant={plant} owned={owned} have={have} onAdd={onAdd} plan={{ done, onToggle }} />}
    </section>
  );
}
