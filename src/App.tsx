import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator } from './components/Calculator';
import { ClonePanel } from './components/ClonePanel';
import { FloatingScanner } from './components/FloatingScanner';
import { Guide } from './components/Guide';
import { LinkIcon, MonitorIcon, PopOutIcon } from './components/Icons';
import { ManualCross } from './components/ManualCross';
import { PlanPanel } from './components/PlanPanel';
import { ScanPanel } from './components/ScannerBox';
import { SettingsDialog } from './components/SettingsDialog';
import { usePip } from './components/usePip';
import { useScanner, type ScanHit, type ScanOutcome } from './components/useScanner';
import { isGenome } from './engine/genes';
import type { RankedResult } from './engine/planner';
import {
  clonesToHash,
  DEFAULT_SETTINGS,
  libraryFrom,
  linkFromHash,
  newId,
  newList,
  plantName,
  routeScan,
  sanitizeClones,
  sanitizeLibrary,
  sanitizeSettings,
  sanitizeTarget,
  type Clone,
  type CloneList,
  type Library,
  type Plant,
} from './state/model';
import { load, usePersistentState } from './state/persist';

type Tab = 'calc' | 'manual' | 'guide';

const TABS: [Tab, string][] = [['calc', 'Calculator'], ['manual', 'Manual cross'], ['guide', 'Guide']];

/** Before saved lists existed, clones were stored under 'clones'. */
const initialLibrary = () => libraryFrom(load<Clone[] | null>('clones', null, sanitizeClones));

export function App() {
  const [library, setLibrary] = usePersistentState<Library>('library', initialLibrary, sanitizeLibrary);
  const [settings, setSettings] = usePersistentState('settings', DEFAULT_SETTINGS, sanitizeSettings);
  const [target, setTarget] = usePersistentState('target', 'GGGYYY', sanitizeTarget);
  const [tab, setTab] = useState<Tab>('calc');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [linkImport, setLinkImport] = useState(() => linkFromHash(location.hash));
  const toastId = useRef(0);

  const list = library.lists.find((l) => l.id === library.active) ?? library.lists[0]!;
  const clones = list.clones;

  const notify = useCallback((text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  // The library is kept in a ref too, so the scanner callback sees clones added moments ago, before React re-renders.
  const libraryRef = useRef(library);
  libraryRef.current = library;

  const updateList = useCallback((fn: (l: CloneList) => CloneList, id?: string) => {
    setLibrary((lib) => {
      const target = id ?? lib.active;
      return { ...lib, lists: lib.lists.map((l) => (l.id === target ? fn(l) : l)) };
    });
  }, [setLibrary]);

  const setClones = useCallback((fn: (c: Clone[]) => Clone[]) => updateList((l) => ({ ...l, clones: fn(l.clones) })), [updateList]);

  const addGenomes = useCallback((genomes: string[], source: Clone['source'], check = false, listId?: string, count?: number) => {
    const lib = libraryRef.current;
    const current = lib.lists.find((l) => l.id === (listId ?? lib.active)) ?? lib.lists[0]!;
    const have = new Set(current.clones.map((c) => c.genome));
    const now = Date.now();
    const fresh = [...new Set(genomes)].filter((g) => isGenome(g) && !have.has(g));
    if (fresh.length) {
      const copies = count && count > 1 ? Math.min(99, count) : undefined;
      const added: Clone[] = fresh.map((genome, i) => ({ genome, enabled: true, source, check: check || undefined, count: copies, added: now + i }));
      libraryRef.current = { ...lib, lists: lib.lists.map((l) => (l.id === current.id ? { ...l, clones: [...l.clones, ...added] } : l)) };
      updateList((l) => {
        const known = new Set(l.clones.map((c) => c.genome));
        return { ...l, clones: [...l.clones, ...added.filter((c) => !known.has(c.genome))] };
      }, current.id);
    }
    return { added: fresh.length, dupes: genomes.length - fresh.length, list: current.name, listId: current.id };
  }, [updateList]);

  // Scanned clones go into the list for the plant named in game, which becomes the active list.
  const sortScans = settings.sortScans;
  const addScanned = useCallback((hit: ScanHit): ScanOutcome => {
    let listId: string | undefined;
    if (sortScans && hit.plant) {
      const plant = hit.plant;
      const id = newId();
      const routed = routeScan(libraryRef.current, plant, id);
      listId = routed.listId;
      if (routed.lib !== libraryRef.current) {
        libraryRef.current = routed.lib;
        setLibrary((lib) => routeScan(lib, plant, id).lib);
      }
      if (routed.created) notify(`Made a new list for ${plantName(plant).toLowerCase()} clones.`);
    }
    const r = addGenomes([hit.genome], 'scan', hit.check, listId, hit.count ?? undefined);
    const stored = () => libraryRef.current.lists.find((l) => l.id === r.listId)?.clones.find((c) => c.genome === hit.genome);
    const before = stored()?.count ?? 1;
    if (r.added || hit.count === null) return { result: r.added ? 'new' : 'dupe', list: r.list, copies: before };
    // Already listed: the slot you clicked shows how many you have now.
    const copies = Math.min(99, Math.max(1, hit.count));
    if (copies === before) return { result: 'dupe', list: r.list, copies };
    const setCount = (cs: Clone[]) => cs.map((c) => (c.genome === hit.genome ? { ...c, count: copies > 1 ? copies : undefined } : c));
    const lib = libraryRef.current;
    libraryRef.current = { ...lib, lists: lib.lists.map((l) => (l.id === r.listId ? { ...l, clones: setCount(l.clones) } : l)) };
    updateList((l) => ({ ...l, clones: setCount(l.clones) }), r.listId);
    return { result: 'updated', list: r.list, copies };
  }, [sortScans, addGenomes, updateList, setLibrary, notify]);

  const editClone = (from: string, to: string) => {
    if (clones.some((c) => c.genome === to)) {
      notify(`${to} is already in your list, so the edited copy was merged into it.`);
      setClones((l) => l.filter((c) => c.genome !== from));
    } else {
      setClones((l) => l.map((c) => (c.genome === from ? { ...c, genome: to, check: undefined } : c)));
    }
  };

  // Read share links on load and when one is pasted into an open tab, then tidy the address bar.
  useEffect(() => {
    const read = () => {
      if (!location.hash.startsWith('#clones=')) return;
      const link = linkFromHash(location.hash);
      if (link.genomes.length) setLinkImport(link);
      history.replaceState(null, '', location.pathname + location.search);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const enabled = useMemo(() => clones.filter((c) => c.enabled).map((c) => c.genome), [clones]);
  const owned = useMemo(() => new Set(clones.map((c) => c.genome)), [clones]);
  const have = useMemo(() => new Map(clones.map((c) => [c.genome, c.count ?? 1])), [clones]);

  const scan = useScanner(addScanned, settings.sound);
  const pip = usePip();

  const addBred = (genome: string) => {
    const r = addGenomes([genome], 'bred');
    notify(r.added ? `${genome} added to your clones.` : `${genome} is already in your clones.`);
  };

  // Lists
  const selectList = (id: string) => setLibrary((lib) => ({ ...lib, active: id }));
  const createList = (name: string, plant: Plant, start: Clone[] = []) => {
    const l = newList(name, plant, start);
    setLibrary((lib) => ({ active: l.id, lists: [...lib.lists, l] }));
    return l;
  };
  const updateListMeta = (id: string, patch: Partial<Pick<CloneList, 'name' | 'plant'>>) => updateList((l) => ({ ...l, ...patch }), id);
  const deleteList = (id: string) =>
    setLibrary((lib) => {
      const lists = lib.lists.filter((l) => l.id !== id);
      if (lists.length === 0) return lib;
      return { active: lib.active === id ? lists[0]!.id : lib.active, lists };
    });

  // Plan
  const pin = (r: RankedResult) => {
    const replacing = list.plan && list.plan.genome !== r.record.genome;
    updateList((l) => ({ ...l, plan: { genome: r.record.genome, path: r.path, done: [], pinned: Date.now() } }));
    notify(`${replacing ? 'Replaced your plan. ' : ''}Pinned ${r.record.genome}. Tick off each clone as you breed it.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const togglePlanStep = (i: number) => {
    const plan = list.plan;
    const step = plan?.path[i];
    if (!plan || !step) return;
    const wasDone = plan.done.includes(i);
    updateList((l) => (l.plan ? { ...l, plan: { ...l.plan, done: wasDone ? l.plan.done.filter((x) => x !== i) : [...l.plan.done, i] } } : l));
    if (!wasDone && addGenomes([step.genome], 'bred').added) notify(`${step.genome} added to your clones.`);
  };

  const copyLink = async () => {
    const value = `${location.origin}${location.pathname}${clonesToHash(clones.map((c) => c.genome), list.plant)}`;
    try {
      await navigator.clipboard.writeText(value);
      notify(`Share link for ${list.name} copied. Anyone who opens it can import your clones.`);
    } catch {
      notify('Could not copy. Your browser blocked clipboard access.');
    }
  };

  const importHere = () => {
    const r = addGenomes(linkImport.genomes, 'link');
    notify(`Imported ${r.added} into ${list.name}${r.dupes ? `, ${r.dupes} you already had` : ''}.`);
    setLinkImport({ genomes: [], plant: null });
  };
  const importAsList = () => {
    const plant = linkImport.plant ?? list.plant;
    const now = Date.now();
    const l = createList(`Shared ${plantName(plant).toLowerCase()}`, plant, linkImport.genomes.map((genome, i) => ({ genome, enabled: true, source: 'link', added: now + i })));
    notify(`Saved ${linkImport.genomes.length} clones as "${l.name}".`);
    setLinkImport({ genomes: [], plant: null });
  };
  const linkMismatch = linkImport.plant !== null && linkImport.plant !== list.plant;

  const openPip = () => pip.open().catch((e: Error) => notify(`Could not open the floating window: ${e.message}`));

  return (
    <>
      <header className="top">
        <div className="top-inner">
          <a className="brand" href="./" onClick={(e) => { e.preventDefault(); setTab('calc'); }}>
            <img src="/favicon.svg" alt="" width={40} height={40} />
            <h1>Rust Breeder</h1>
          </a>
          <nav className="nav" role="tablist" aria-label="Pages">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
            ))}
          </nav>
          <div className="top-actions">
            <button type="button" className="primary" onClick={copyLink} disabled={!clones.length} title={clones.length ? `Copy a link with ${list.name}` : 'Add clones first'}>
              Share link <LinkIcon />
            </button>
          </div>
        </div>
      </header>

      <main className="page">
        {linkImport.genomes.length > 0 && (
          <div className="banner" role="region" aria-label="Import from link">
            <span>
              This link has {linkImport.genomes.length} {linkImport.plant ? `${plantName(linkImport.plant).toLowerCase()} ` : ''}clone{linkImport.genomes.length > 1 ? 's' : ''}.
              {linkMismatch ? ` Your active list "${list.name}" is ${plantName(list.plant).toLowerCase()}, so save them as a new list.` : ''}
            </span>
            <div className="row">
              {!linkMismatch && <button type="button" className="primary" onClick={importHere}>Add to {list.name}</button>}
              <button type="button" className={linkMismatch ? 'primary' : ''} onClick={importAsList}>Save as new list</button>
              <button type="button" className="ghost" onClick={() => setLinkImport({ genomes: [], plant: null })}>Dismiss</button>
            </div>
          </div>
        )}

        <div hidden={tab !== 'calc'}>
          <Calculator
            key={list.id}
            genomes={enabled}
            owned={owned}
            have={have}
            settings={settings}
            target={target}
            openSettings={() => setSettingsOpen(true)}
            onAddBred={addBred}
            pinned={list.plan?.genome ?? null}
            onPin={pin}
            planPanel={
              list.plan && (
                <PlanPanel
                  plan={list.plan}
                  owned={owned}
                  have={have}
                  onToggle={togglePlanStep}
                  onUnpin={() => updateList((l) => ({ ...l, plan: undefined }))}
                  onAdd={addBred}
                />
              )
            }
            scanButton={
              <>
                <button
                  type="button"
                  className={scan.scanning ? 'live' : ''}
                  onClick={scan.scanning ? scan.stop : scan.start}
                  disabled={!scan.supported}
                  title={scan.supported ? 'Read genes straight from the Rust window' : 'Scanning needs a desktop browser (Chrome, Edge or Firefox) on an https site.'}
                >
                  {scan.scanning ? 'Stop scan' : 'Scan Rust'} <MonitorIcon />
                </button>
                {pip.supported && scan.supported && (
                  <button
                    type="button"
                    className={pip.win ? 'live' : ''}
                    onClick={pip.win ? pip.close : openPip}
                    title="Show the scanner in a small window that stays on top of Rust"
                  >
                    {pip.win ? 'Dock' : 'Pop out'} <PopOutIcon />
                  </button>
                )}
              </>
            }
            scanPanel={
              pip.win ? (
                <div className="scan-panel row">
                  <span className="small mute grow">The scanner is in the floating window.</span>
                  <button type="button" className="ghost sm" onClick={pip.close}>Bring it back</button>
                </div>
              ) : (
                <ScanPanel scan={scan} />
              )
            }
          >
            <ClonePanel
              list={list}
              lists={library.lists}
              onSelectList={selectList}
              onCreateList={(name, plant) => { const l = createList(name, plant); notify(`Created "${l.name}". It's now your active list.`); }}
              onUpdateList={updateListMeta}
              onDeleteList={deleteList}
              onSetCount={(g, n) => setClones((l) => l.map((c) => (c.genome === g ? { ...c, count: n > 1 ? n : undefined } : c)))}
              clones={clones}
              scores={settings.scores}
              target={target}
              setTarget={setTarget}
              notify={notify}
              onAdd={addGenomes}
              onRemove={(g) => setClones((l) => l.filter((c) => c.genome !== g))}
              onToggle={(g) => setClones((l) => l.map((c) => (c.genome === g ? { ...c, enabled: !c.enabled } : c)))}
              onSetAll={(on) => setClones((l) => l.map((c) => ({ ...c, enabled: on })))}
              onEdit={editClone}
              onClear={() => setClones(() => [])}
            />
          </Calculator>
        </div>
        <div hidden={tab !== 'manual'}>
          <ManualCross suggestions={clones.map((c) => c.genome)} onAdd={addBred} />
        </div>
        <div hidden={tab !== 'guide'}>
          <Guide />
        </div>
      </main>

      {pip.win && <FloatingScanner win={pip.win} scan={scan} list={list} onClose={pip.close} />}

      <SettingsDialog open={settingsOpen} settings={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} />

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}
      </div>
    </>
  );
}
