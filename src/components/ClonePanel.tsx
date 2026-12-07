import { useMemo, useState } from 'react';
import { genomeScore, parseGenomes, type GeneScores } from '../engine/genes';
import { clonesToHash, type Clone } from '../state/model';
import { Genes } from './Genes';
import { ScannerBox } from './ScannerBox';

interface Props {
  clones: Clone[];
  scores: GeneScores;
  sound: boolean;
  onAdd: (genomes: string[], source: Clone['source'], check?: boolean) => { added: number; dupes: number };
  onRemove: (genome: string) => void;
  onToggle: (genome: string) => void;
  onSetAll: (enabled: boolean) => void;
  onEdit: (from: string, to: string) => void;
  onClear: () => void;
  notify: (text: string) => void;
}

export function ClonePanel(p: Props) {
  const [text, setText] = useState('');
  const [sort, setSort] = useState<'new' | 'best'>('new');
  const [confirmClear, setConfirmClear] = useState(false);
  const enabled = p.clones.filter((c) => c.enabled).length;

  const sorted = useMemo(() => {
    const list = [...p.clones];
    return sort === 'best'
      ? list.sort((a, b) => genomeScore(b.genome, p.scores) - genomeScore(a.genome, p.scores))
      : list.sort((a, b) => b.added - a.added);
  }, [p.clones, p.scores, sort]);

  const add = () => {
    const found = parseGenomes(text);
    if (found.length === 0) {
      p.notify('No gene strings found. Use 6 letters of G, Y, H, W, X, e.g. GGYYHX.');
      return;
    }
    const r = p.onAdd(found, 'typed');
    p.notify(`Added ${r.added}${r.dupes ? `, ${r.dupes} already in the list` : ''}.`);
    setText('');
  };

  const copy = async (what: 'list' | 'link') => {
    const genomes = p.clones.map((c) => c.genome);
    const value = what === 'list' ? genomes.join('\n') : `${location.origin}${location.pathname}${clonesToHash(genomes)}`;
    try {
      await navigator.clipboard.writeText(value);
      p.notify(what === 'list' ? 'Clone list copied.' : 'Share link copied. Anyone who opens it can import your clones.');
    } catch {
      p.notify('Could not copy. Your browser blocked clipboard access.');
    }
  };

  return (
    <section className="card" aria-labelledby="clones-title">
      <div className="card-head">
        <h2 id="clones-title">Your clones</h2>
        <span className="small mute">{p.clones.length ? `${enabled} of ${p.clones.length} in use` : 'none yet'}</span>
      </div>

      <ScannerBox sound={p.sound} onScan={(g, check) => (p.onAdd([g], 'scan', check).added ? 'new' : 'dupe')} />

      <form className="add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label htmlFor="clone-input" className="small mute">Or type or paste genes, one clone per line</label>
        <textarea
          id="clone-input"
          value={text}
          spellCheck={false}
          placeholder={'GGYYHX\nYYGGXH'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add(); }}
        />
        <button type="submit" disabled={!text.trim()}>Add clones</button>
      </form>

      {p.clones.length > 0 && (
        <>
          <div className="row list-tools">
            <select aria-label="Sort clones" value={sort} onChange={(e) => setSort(e.target.value as 'new' | 'best')}>
              <option value="new">Newest first</option>
              <option value="best">Best score first</option>
            </select>
            <button type="button" className="ghost" onClick={() => p.onSetAll(true)}>Use all</button>
            <button type="button" className="ghost" onClick={() => p.onSetAll(false)}>Use none</button>
          </div>
          <ul className="clones">
            {sorted.map((c) => (
              <li key={c.genome} className={c.enabled ? '' : 'off'}>
                <input type="checkbox" checked={c.enabled} onChange={() => p.onToggle(c.genome)} aria-label={`Use ${c.genome} in calculations`} />
                <Genes genome={c.genome} onChange={(g) => p.onEdit(c.genome, g)} />
                <span className="small mute score">{genomeScore(c.genome, p.scores)}</span>
                {c.check && <span className="tag" title="The scanner wasn't fully sure. Click a tile to fix it.">check</span>}
                {c.source === 'bred' && <span className="tag bred">bred</span>}
                <button type="button" className="ghost x" aria-label={`Remove ${c.genome}`} onClick={() => p.onRemove(c.genome)}>×</button>
              </li>
            ))}
          </ul>
          <p className="small mute">Click a tile to fix a gene. Untick clones you don't want planted.</p>
          <div className="row">
            <button type="button" onClick={() => copy('list')}>Copy list</button>
            <button type="button" onClick={() => copy('link')}>Copy share link</button>
            {confirmClear ? (
              <>
                <button type="button" className="danger" onClick={() => { p.onClear(); setConfirmClear(false); }}>Yes, clear all</button>
                <button type="button" className="ghost" onClick={() => setConfirmClear(false)}>Cancel</button>
              </>
            ) : (
              <button type="button" className="ghost danger" onClick={() => setConfirmClear(true)}>Clear</button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
