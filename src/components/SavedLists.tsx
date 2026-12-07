import { useState } from 'react';
import { PLANTS, plantName, type CloneList, type Plant } from '../state/model';

interface Props {
  lists: CloneList[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreate: (name: string, plant: Plant) => void;
  onUpdate: (id: string, patch: Partial<Pick<CloneList, 'name' | 'plant'>>) => void;
  onDelete: (id: string) => void;
}

export function PlantSelect({ value, onChange, label }: { value: Plant; onChange: (p: Plant) => void; label: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Plant)}>
      {PLANTS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  );
}

export function SavedLists({ lists, activeId, onSelect, onCreate, onUpdate, onDelete }: Props) {
  const [name, setName] = useState('');
  const [plant, setPlant] = useState<Plant>('hemp');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <div className="saved">
      <ul className="lists">
        {lists.map((l) => {
          const active = l.id === activeId;
          return (
            <li key={l.id} className={active ? 'active' : ''}>
              {editing === l.id ? (
                <form
                  className="list-edit"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onUpdate(l.id, { name: draft.trim() || plantName(l.plant) });
                    setEditing(null);
                  }}
                >
                  <input aria-label="List name" value={draft} maxLength={40} autoFocus onChange={(e) => setDraft(e.target.value)} />
                  <PlantSelect label="Plant type" value={l.plant} onChange={(p) => onUpdate(l.id, { plant: p })} />
                  <button type="submit" className="sm">Done</button>
                </form>
              ) : (
                <>
                  <button type="button" className="list-pick" onClick={() => onSelect(l.id)} aria-current={active ? 'true' : undefined}>
                    <span className="list-name">{l.name}</span>
                    <span className="list-meta">
                      {plantName(l.plant)} · {l.clones.length} clone{l.clones.length === 1 ? '' : 's'}
                      {l.plan ? ` · plan ${l.plan.done.length}/${l.plan.path.length}` : ''}
                    </span>
                  </button>
                  {active && <span className="tag active-tag">active</span>}
                  <button type="button" className="ghost sm" onClick={() => { setEditing(l.id); setDraft(l.name); }}>Edit</button>
                  {lists.length > 1 && (confirmDelete === l.id ? (
                    <>
                      <button type="button" className="danger sm" onClick={() => { onDelete(l.id); setConfirmDelete(null); }}>Delete?</button>
                      <button type="button" className="ghost sm" onClick={() => setConfirmDelete(null)}>Keep</button>
                    </>
                  ) : (
                    <button type="button" className="ghost danger sm" onClick={() => setConfirmDelete(l.id)}>Delete</button>
                  ))}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <form
        className="list-new"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate(name, plant);
          setName('');
        }}
      >
        <input aria-label="New list name" placeholder="New list, e.g. Main server" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <PlantSelect label="Plant type for the new list" value={plant} onChange={setPlant} />
        <button type="submit" className="primary">New list</button>
      </form>
      <p className="hint">Rust only crossbreeds plants of the same kind, so keep one list per plant. Calculations and scans use the active list.</p>
    </div>
  );
}
