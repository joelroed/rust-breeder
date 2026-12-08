import { createPortal } from 'react-dom';
import { generationsOf, nextStep, seedsFor } from '../engine/plan';
import { plantName, type CloneList } from '../state/model';
import { Genes } from './Genes';
import { MonitorIcon, StopIcon } from './Icons';
import { recentLabel, type Scanner } from './useScanner';

interface Props {
  win: Window;
  scan: Scanner;
  list: CloneList;
  onClose: () => void;
}

/** Scanner controls in an always-on-top window, so you can watch it while in Rust. */
export function FloatingScanner({ win, scan, list, onClose }: Props) {
  const plan = list.plan;
  const next = plan ? nextStep(plan.path, new Set(plan.done)) : -1;
  const step = plan && next >= 0 ? plan.path[next] : undefined;

  return createPortal(
    <div className="pip-root">
      <div className="pip-head">
        <span className={`live-dot${scan.scanning ? '' : ' off'}`} aria-hidden="true" />
        <b>{scan.scanning ? 'Scanning' : 'Scanner off'}</b>
        <span className="grow" />
        <span className="small mute">{plantName(list.plant)}</span>
      </div>

      {scan.scanning ? (
        <button type="button" className="danger" onClick={scan.stop}>Stop scanning <StopIcon /></button>
      ) : (
        <button type="button" className="primary" onClick={() => void scan.start()}>Scan Rust <MonitorIcon /></button>
      )}

      {scan.scanning && <canvas ref={scan.canvas} className="scan-preview" aria-label="Last captured gene strip" />}
      <p className="small pip-status" aria-live="polite">
        {scan.status || 'Press Scan Rust and share the Rust window. Clones you click in game are added here.'}
      </p>
      {scan.error && <p className="small err" role="alert">{scan.error}</p>}

      {scan.recent.length > 0 && (
        <ul className="recent pip-recent">
          {scan.recent.map((r) => (
            <li key={r.at} className={r.result}>
              <Genes genome={r.genome} size="sm" />
              <span className="small mute">{recentLabel(r)}</span>
            </li>
          ))}
        </ul>
      )}

      {step && plan && (
        <div className="pip-plan">
          <span className="eyebrow">Next · generation {generationsOf(plan.path)[next]} · {plan.done.length} of {plan.path.length} bred</span>
          <div className="row">
            <span className="small">Breed</span>
            <Genes genome={step.genome} size="sm" />
            <span className="small mute">up to {seedsFor(step.prob)} tries</span>
          </div>
        </div>
      )}

      <div className="pip-foot">
        <span className="small mute">{list.clones.length} {plantName(list.plant).toLowerCase()} clones</span>
        <button type="button" className="ghost sm" onClick={onClose}>Close</button>
      </div>
    </div>,
    win.document.body,
  );
}
