import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calculator } from './components/Calculator';
import { ClonePanel } from './components/ClonePanel';
import { Guide } from './components/Guide';
import { LinkIcon, MonitorIcon } from './components/Icons';
import { ManualCross } from './components/ManualCross';
import { ScanPanel } from './components/ScannerBox';
import { SettingsDialog } from './components/SettingsDialog';
import { useScanner } from './components/useScanner';
import { isGenome } from './engine/genes';
import { clonesFromHash, clonesToHash, DEFAULT_SETTINGS, sanitizeClones, sanitizeSettings, sanitizeTarget, type Clone } from './state/model';
import { usePersistentState } from './state/persist';

type Tab = 'calc' | 'manual' | 'guide';

const TABS: [Tab, string][] = [['calc', 'Calculator'], ['manual', 'Manual cross'], ['guide', 'Guide']];

export function App() {
  const [clones, setClones] = usePersistentState<Clone[]>('clones', [], sanitizeClones);
  const [settings, setSettings] = usePersistentState('settings', DEFAULT_SETTINGS, sanitizeSettings);
  const [target, setTarget] = usePersistentState('target', 'GGGYYY', sanitizeTarget);
  const [tab, setTab] = useState<Tab>('calc');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [linkImport, setLinkImport] = useState<string[]>(() => clonesFromHash(location.hash));
  const toastId = useRef(0);

  const notify = useCallback((text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  // Clones are stored in a ref too, so the scanner callback always sees the latest list.
  const clonesRef = useRef(clones);
  clonesRef.current = clones;

  const addGenomes = useCallback((genomes: string[], source: Clone['source'], check = false) => {
    const have = new Set(clonesRef.current.map((c) => c.genome));
    const now = Date.now();
    const fresh = [...new Set(genomes)].filter((g) => isGenome(g) && !have.has(g));
    if (fresh.length) {
      const next = [...clonesRef.current, ...fresh.map((genome, i) => ({ genome, enabled: true, source, check: check || undefined, added: now + i }))];
      clonesRef.current = next;
      setClones(next);
    }
    return { added: fresh.length, dupes: genomes.length - fresh.length };
  }, [setClones]);

  const editClone = (from: string, to: string) => {
    setClones((list) => {
      if (list.some((c) => c.genome === to)) {
        notify(`${to} is already in your list, so the edited copy was merged into it.`);
        return list.filter((c) => c.genome !== from);
      }
      return list.map((c) => (c.genome === from ? { ...c, genome: to, check: undefined } : c));
    });
  };

  useEffect(() => {
    if (location.hash.startsWith('#clones=')) history.replaceState(null, '', location.pathname + location.search);
  }, []);

  const enabled = useMemo(() => clones.filter((c) => c.enabled).map((c) => c.genome), [clones]);
  const owned = useMemo(() => new Set(clones.map((c) => c.genome)), [clones]);

  const scan = useScanner((g, check) => (addGenomes([g], 'scan', check).added ? 'new' : 'dupe'), settings.sound);

  const addBred = (genome: string) => {
    const r = addGenomes([genome], 'bred');
    notify(r.added ? `${genome} added to your clones.` : `${genome} is already in your clones.`);
  };

  const copyLink = async () => {
    const value = `${location.origin}${location.pathname}${clonesToHash(clones.map((c) => c.genome))}`;
    try {
      await navigator.clipboard.writeText(value);
      notify('Share link copied. Anyone who opens it can import your clones.');
    } catch {
      notify('Could not copy. Your browser blocked clipboard access.');
    }
  };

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
            <button type="button" className="primary" onClick={copyLink} disabled={!clones.length} title={clones.length ? 'Copy a link with your clone list' : 'Add clones first'}>
              Share link <LinkIcon />
            </button>
          </div>
        </div>
      </header>

      <main className="page">
        {linkImport.length > 0 && (
          <div className="banner" role="region" aria-label="Import from link">
            <span>This link contains {linkImport.length} clone{linkImport.length > 1 ? 's' : ''}. Add them to your list?</span>
            <div className="row">
              <button type="button" className="primary" onClick={() => { const r = addGenomes(linkImport, 'link'); notify(`Imported ${r.added}${r.dupes ? `, ${r.dupes} you already had` : ''}.`); setLinkImport([]); }}>Import</button>
              <button type="button" className="ghost" onClick={() => setLinkImport([])}>Dismiss</button>
            </div>
          </div>
        )}

        <div hidden={tab !== 'calc'}>
          <Calculator
            genomes={enabled}
            owned={owned}
            settings={settings}
            target={target}
            openSettings={() => setSettingsOpen(true)}
            onAddBred={addBred}
            scanButton={
              <button
                type="button"
                className={scan.scanning ? 'live' : ''}
                onClick={scan.scanning ? scan.stop : scan.start}
                disabled={!scan.supported}
                title={scan.supported ? 'Read genes straight from the Rust window' : 'Scanning needs a desktop browser (Chrome, Edge or Firefox) on an https site.'}
              >
                {scan.scanning ? 'Stop scan' : 'Scan Rust'} <MonitorIcon />
              </button>
            }
            scanPanel={<ScanPanel scan={scan} />}
          >
            <ClonePanel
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
              onClear={() => setClones([])}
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

      <SettingsDialog open={settingsOpen} settings={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} />

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="toast">{t.text}</div>)}
      </div>
    </>
  );
}
