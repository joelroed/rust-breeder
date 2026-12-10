import { useMemo, useState } from 'react';
import { crossSlots, resolveOutcomes } from '../engine/cross';
import { GENES, isGenome, toIndices } from '../engine/genes';
import { SlotTile } from './Genes';
import type { Plant } from '../state/model';
import { Planter } from './Planter';

interface Props {
  plant: Plant;
  suggestions: string[];
  onAdd: (genome: string) => void;
}

export function ManualCross({ plant, suggestions, onAdd }: Props) {
  const [cells, setCells] = useState<string[]>(Array(8).fill(''));
  const parentsKey = cells.filter(isGenome).join(',');
  const parents = parentsKey ? parentsKey.split(',') : [];
  const out = useMemo(() => {
    const parents = parentsKey ? parentsKey.split(',') : [];
    if (parents.length === 0) return null;
    const slots = crossSlots(parents.map(toIndices));
    return { slots: slots.map((t) => t.map((g) => GENES[g] as string)), outcomes: resolveOutcomes(slots) };
  }, [parentsKey]);

  return (
    <section className="card" aria-labelledby="manual-title">
      <div className="card-head">
        <h2 id="manual-title">Manual cross</h2>
        <button type="button" className="ghost" onClick={() => setCells(Array(8).fill(''))} disabled={!parents.length}>Clear planter</button>
      </div>
      <p className="small mute">Type genes into the cells around the target to see what it turns into. Your clones are suggested as you type.</p>
      <div className="manual">
        <Planter
          parents={[]}
          plant={plant}
          editable={{ values: cells, suggestions, onChange: (i, v) => setCells((c) => c.map((x, j) => (j === i ? v : x))) }}
        />
        <div>
          {!out ? (
            <p className="mute">The result appears here.</p>
          ) : (
            <>
              <div className="genes lg slots" style={{ ['--slot' as string]: 'clamp(40px, 7vw, 56px)' }}>
                {out.slots.map((o, i) => <SlotTile key={i} options={o} />)}
              </div>
              {out.outcomes.length === 1 ? (
                <p>Every seedling comes out as <b>{out.outcomes[0]!.genome}</b>.</p>
              ) : (
                <>
                  <p>Tied slots are a coin flip. {out.outcomes.length} possible results:</p>
                  <ul className="outcomes">
                    {out.outcomes.slice(0, 16).map((o) => (
                      <li key={o.genome}>
                        <span className="genes sm">{[...o.genome].map((c, i) => <span key={i} className={`g ${c}`}>{c}</span>)}</span>
                        <span className="small mute">{Math.round(o.prob * 1000) / 10}%</span>
                      </li>
                    ))}
                  </ul>
                  {out.outcomes.length > 16 && <p className="small mute">…and {out.outcomes.length - 16} more.</p>}
                </>
              )}
              {out.outcomes.length === 1 && (
                <button type="button" onClick={() => onAdd(out.outcomes[0]!.genome)}>Add to clones</button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
