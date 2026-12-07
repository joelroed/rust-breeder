import { GENES, type Gene } from '../engine/genes';

const NAMES: Record<Gene, string> = { G: 'growth', Y: 'yield', H: 'hardiness', W: 'water', X: 'empty' };

interface Props {
  genome: string;
  size?: 'sm' | 'md' | 'lg';
  /** When set, tiles are buttons that cycle to the next gene. */
  onChange?: (genome: string) => void;
}

export function Genes({ genome, size = 'md', onChange }: Props) {
  const letters = [...genome];
  return (
    <span className={`genes ${size === 'md' ? '' : size}`} aria-label={onChange ? undefined : genome}>
      {letters.map((c, i) => {
        const cls = `g ${GENES.includes(c as Gene) ? c : 'unknown'}`;
        if (!onChange) return <span key={i} className={cls} aria-hidden="true">{c}</span>;
        const next = GENES[(GENES.indexOf(c as Gene) + 1) % GENES.length] as Gene;
        return (
          <button
            key={i}
            type="button"
            className={cls}
            title={`Slot ${i + 1}: ${NAMES[c as Gene] ?? c}. Click to change to ${next}.`}
            aria-label={`Slot ${i + 1} is ${c}, change to ${next}`}
            onClick={() => onChange(letters.map((l, j) => (j === i ? next : l)).join(''))}
          >
            {c}
          </button>
        );
      })}
    </span>
  );
}

/** One slot that may be a tie between several genes. */
export function SlotTile({ options }: { options: string[] }) {
  if (options.length === 0) return <span className="g unknown">?</span>;
  if (options.length === 1) return <span className={`g ${options[0]}`}>{options[0]}</span>;
  return (
    <span className="split" title={`Tie: ${options.join(' or ')}, ${Math.round(100 / options.length)}% each`}>
      {options.map((o) => (
        <span key={o} className={`g ${o}`} style={{ width: `calc(var(--slot, 56px) / ${options.length})` }}>{o}</span>
      ))}
    </span>
  );
}
