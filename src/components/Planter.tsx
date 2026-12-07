import { Genes } from './Genes';

/** Neighbour cells around the centre, orthogonal first. Indices into a 3x3 grid. */
const ORDER = [1, 3, 5, 7, 0, 2, 6, 8];

interface Props {
  parents: string[];
  centerLabel?: string;
  /** Render an input in each neighbour cell (manual mode). */
  editable?: { values: string[]; onChange: (index: number, value: string) => void; suggestions: string[] };
}

export function Planter({ parents, centerLabel = 'Target seedling', editable }: Props) {
  const cells: (number | null)[] = Array(9).fill(null);
  ORDER.forEach((cell, i) => (cells[cell] = i));
  return (
    <div className="planter" role="group" aria-label="Planter layout, target in the middle">
      {cells.map((k, cell) => {
        if (cell === 4) return <div key={cell} className="cell target">{centerLabel}</div>;
        const i = k as number;
        if (editable) {
          return (
            <div key={cell} className="cell">
              <input
                value={editable.values[i] ?? ''}
                maxLength={6}
                placeholder="······"
                aria-label={`Neighbour ${i + 1}`}
                list="clone-suggestions"
                spellCheck={false}
                onChange={(e) => editable.onChange(i, e.target.value.toUpperCase().replace(/[^GYHWX]/g, ''))}
              />
            </div>
          );
        }
        const p = parents[i];
        return <div key={cell} className={`cell${p ? '' : ' empty'}`}>{p ? <Genes genome={p} size="sm" /> : null}</div>;
      })}
      {editable && (
        <datalist id="clone-suggestions">
          {editable.suggestions.map((s) => <option key={s} value={s} />)}
        </datalist>
      )}
    </div>
  );
}
