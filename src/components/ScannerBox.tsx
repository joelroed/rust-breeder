import { Genes } from './Genes';
import type { Scanner } from './useScanner';

/** Live scanner feedback shown under the toolbar. The start/stop button lives in the toolbar. */
export function ScanPanel({ scan }: { scan: Scanner }) {
  if (!scan.scanning && !scan.status && !scan.error && scan.recent.length === 0) return null;
  return (
    <div className="scan-panel" aria-live="polite">
      {scan.scanning ? (
        <div className="scan-live">
          <span className="live-dot" aria-hidden="true" />
          <canvas ref={scan.canvas} className="scan-preview" aria-label="Last captured gene strip" />
          <span className="small">{scan.status}</span>
        </div>
      ) : (
        scan.status && <p className="small mute">{scan.status}</p>
      )}
      {scan.error && <p className="small err" role="alert">{scan.error}</p>}
      {scan.recent.length > 0 && (
        <ul className="recent">
          {scan.recent.map((r) => (
            <li key={r.at}>
              <Genes genome={r.genome} size="sm" />
              <span className="small mute">{r.result === 'new' ? (r.check ? 'added, check it' : 'added') : 'already had'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
