import { useMemo, useState } from 'react';
import { genomeScore, isGenome, parseGenomes, type GeneScores } from '../engine/genes';
import { plantName, type Clone, type CloneList, type Plant } from '../state/model';
import { Genes } from './Genes';
import { PlantSelect, SavedLists } from './SavedLists';

const PRESETS = ['GGGYYY', 'GGGGYY', 'GGYYYY', 'GGGGGY', 'YYYYYG'];

interface Props {
  list: CloneList;
  lists: CloneList[];
  onSelectList: (id: string) => void;
  onCreateList: (name: string, plant: Plant) => void;
  onUpdateList: (id: string, patch: Partial<Pick<CloneList, 'name' | 'plant'>>) => void;
  onDeleteList: (id: string) => void;
  onSetCount: (genome: string, count: number) => void;
  clones: Clone[];
  scores: GeneScores;
  target: string;
  setTarget: (t: string) => void;
  onAdd: (genomes: string[], source: Clone['source'], check?: boolean) => { added: number; dupes: number };
  onRemove: (genome: string) => void;
  onToggle: (genome: string) => void;
  onSetAll: (enabled: boolean) => void;
  onEdit: (from: string, to: string) => void;
  onClear: () => void;
  notify: (text: string) => void;
}

export function ClonePanel(p: Props) {
  const [view, setView] = useState<'current' | 'target' | 'saved'>('current');
  const [text, setText] = useState('');
  const [sort, setSort] = useState<'new' | 'best'>('new');
  const [confirmClear, setConfirmClear] = useState(false);
  const enabled = p.clones.filter((c) => c.enabled).length;
  const goal = isGenome(p.target) ? p.target : null;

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

  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(p.clones.map((c) => c.genome).join('\n'));
      p.notify('Clone list copied.');
    } catch {
      p.notify('Could not copy. Your browser blocked clipboard access.');
    }
  };

  return (
    <section className="clone-box" aria-label="Clones and target">
      <div className="subtabs" role="tablist" aria-label="Clone box">
        <button type="button" role="tab" aria-selected={view === 'current'} onClick={() => setView('current')}>
          Current{p.clones.length ? <span className="count-pill">{enabled}/{p.clones.length}</span> : null}
        </button>
        <button type="button" role="tab" aria-selected={view === 'target'} onClick={() => setView('target')}>
          Target{goal ? <span className="count-pill">{goal}</span> : null}
        </button>
        <button type="button" role="tab" aria-selected={view === 'saved'} onClick={() => setView('saved')}>
          Saved<span className="count-pill">{p.lists.length}</span>
        </button>
        <span className="grow" />
        <div className="list-switch">
          <select aria-label="Active list" value={p.list.id} onChange={(e) => p.onSelectList(e.target.value)}>
            {p.lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <PlantSelect label={`Plant type of ${p.list.name}`} value={p.list.plant} onChange={(plant) => p.onUpdateList(p.list.id, { plant })} />
        </div>
      </div>

      <div className="box">
        {view === 'saved' ? (
          <SavedLists
            lists={p.lists}
            activeId={p.list.id}
            onSelect={(id) => { p.onSelectList(id); setView('current'); }}
            onCreate={(name, plant) => { p.onCreateList(name, plant); setView('current'); }}
            onUpdate={p.onUpdateList}
            onDelete={p.onDeleteList}
          />
        ) : view === 'current' ? (
          <>
            <form className={`entry${p.clones.length ? '' : ' empty'}`} onSubmit={(e) => { e.preventDefault(); add(); }}>
              <label htmlFor="clone-input" className="sr-only">Add clones, one per line</label>
              <textarea
                id="clone-input"
                value={text}
                spellCheck={false}
                autoComplete="off"
                placeholder={`Add your ${plantName(p.list.plant).toLowerCase()} genes here...`}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (text.trim()) add();
                  }
                }}
              />
              {text.trim() && <button type="submit" className="primary sm">Add</button>}
            </form>
            {p.clones.length > 0 && (
              <ul className="clones">
                {sorted.map((c) => (
                  <li key={c.genome} className={c.enabled ? '' : 'off'}>
                    <input type="checkbox" checked={c.enabled} onChange={() => p.onToggle(c.genome)} aria-label={`Use ${c.genome} in calculations`} />
                    <Genes genome={c.genome} onChange={(g) => p.onEdit(c.genome, g)} />
                    <span className="small mute score" title="Gene score, used by Best score first">{genomeScore(c.genome, p.scores)} pts</span>
                    <label className="have" title="Copies you have">
                      <span aria-hidden="true">×</span>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={c.count ?? 1}
                        aria-label={`Copies of ${c.genome} you have`}
                        onChange={(e) => p.onSetCount(c.genome, Math.min(99, Math.max(1, Math.round(Number(e.target.value) || 1))))}
                      />
                    </label>
                    {c.check && <span className="tag" title="The scanner wasn't fully sure. Click a tile to fix it.">check</span>}
                    {c.source === 'bred' && <span className="tag bred">bred</span>}
                    <button type="button" className="ghost x" aria-label={`Remove ${c.genome}`} onClick={() => p.onRemove(c.genome)}>×</button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className="target-pane">
            <label htmlFor="goal" className="small mute">
              The clone you want, in any order. Leave it empty to find the best clones you can reach.
            </label>
            <input
              id="goal"
              value={p.target}
              maxLength={6}
              placeholder="GGGYYY"
              spellCheck={false}
              autoComplete="off"
              className="goal-input"
              onChange={(e) => p.setTarget(e.target.value.toUpperCase().replace(/[^GYHWX]/g, ''))}
            />
            {p.target && !goal && <p className="small err">A target needs exactly 6 letters.</p>}
            <div className="row">
              {PRESETS.map((t) => (
                <button key={t} type="button" className={`chip${p.target === t ? ' on' : ''}`} onClick={() => p.setTarget(p.target === t ? '' : t)}>{t}</button>
              ))}
              {p.target && <button type="button" className="ghost chip" onClick={() => p.setTarget('')}>Clear</button>}
            </div>
          </div>
        )}
      </div>

      {view === 'current' && p.clones.length > 0 && (
        <div className="box-tools">
          <select aria-label="Sort clones" value={sort} onChange={(e) => setSort(e.target.value as 'new' | 'best')}>
            <option value="new">Newest first</option>
            <option value="best">Best score first</option>
          </select>
          <button type="button" className="ghost" onClick={() => p.onSetAll(true)}>Use all</button>
          <button type="button" className="ghost" onClick={() => p.onSetAll(false)}>Use none</button>
          <button type="button" className="ghost" onClick={copyList}>Copy</button>
          <span className="grow" />
          {confirmClear ? (
            <>
              <button type="button" className="danger" onClick={() => { p.onClear(); setConfirmClear(false); }}>Clear all?</button>
              <button type="button" className="ghost" onClick={() => setConfirmClear(false)}>Cancel</button>
            </>
          ) : (
            <button type="button" className="ghost danger" onClick={() => setConfirmClear(true)}>Clear</button>
          )}
        </div>
      )}
      {view === 'current' && (
        <p className="hint">
          {p.clones.length
            ? 'Click a tile to change a gene, and untick clones you don’t want planted. ×N is how many copies you have: scanning reads it from the stack you click, or set it yourself.'
            : 'Type 6 letters per clone (G Y H W X) and press Enter, paste a list, or use Scan Rust.'}
        </p>
      )}
    </section>
  );
}
