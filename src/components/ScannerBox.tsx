import { useEffect, useRef, useState } from 'react';
import { canScanScreen, ScreenScanner } from '../scanner/scanner';
import type { ScanMessage } from '../scanner/protocol';
import { blip, unlockAudio } from '../state/sound';
import { Genes } from './Genes';

/** Readings must repeat this many times in a row before we trust them. */
const STABLE_READS = 2;
const LOW_CONFIDENCE = 0.15;

interface Props {
  onScan: (genome: string, check: boolean) => 'new' | 'dupe';
  sound: boolean;
}

interface Recent {
  genome: string;
  result: 'new' | 'dupe';
  check: boolean;
  at: number;
}

export function ScannerBox({ onScan, sound }: Props) {
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [recent, setRecent] = useState<Recent[]>([]);
  const [help, setHelp] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scanner = useRef<ScreenScanner | null>(null);
  const stable = useRef({ last: '', streak: 0, accepted: '' });
  const cb = useRef({ onScan, sound });
  cb.current = { onScan, sound };

  useEffect(() => () => scanner.current?.stop(), []);

  const handle = (m: ScanMessage) => {
    const s = stable.current;
    if (m.type === 'error') {
      setError(m.message);
      return;
    }
    if (m.type === 'empty') {
      s.last = '';
      s.streak = 0;
      s.accepted = '';
      setStatus('Looking for genes. Click a seed or look at a plant in Rust.');
      return;
    }
    if (m.preview) {
      const c = canvas.current;
      if (c) {
        c.width = m.preview.width;
        c.height = m.preview.height;
        c.getContext('2d')?.drawImage(m.preview, 0, 0);
      }
      m.preview.close();
    }
    s.streak = m.genome === s.last ? s.streak + 1 : 1;
    s.last = m.genome;
    setStatus(`Reading ${m.genome}…`);
    if (s.streak < STABLE_READS || s.accepted === m.genome) return;
    s.accepted = m.genome;
    const check = m.confidence < LOW_CONFIDENCE;
    const result = cb.current.onScan(m.genome, check);
    if (cb.current.sound) blip(result);
    setStatus(result === 'new' ? `Added ${m.genome}` : `Already have ${m.genome}`);
    setRecent((r) => [{ genome: m.genome, result, check, at: Date.now() }, ...r].slice(0, 6));
  };

  const start = async () => {
    setError('');
    unlockAudio();
    const sc = new ScreenScanner(handle, () => {
      setScanning(false);
      setStatus('Scanner stopped.');
    });
    try {
      await sc.start();
      scanner.current = sc;
      setScanning(true);
      setStatus('Looking for genes. Click a seed or look at a plant in Rust.');
    } catch (err) {
      const e = err as DOMException;
      setError(e.name === 'NotAllowedError' ? 'Screen sharing was cancelled.' : `Could not start the scanner: ${e.message}`);
    }
  };

  if (!canScanScreen()) {
    return <p className="small mute">Scanning needs a desktop browser (Chrome, Edge or Firefox) on an https site.</p>;
  }

  return (
    <div className="scanner">
      <div className="row">
        {scanning ? (
          <button type="button" className="danger grow" onClick={() => scanner.current?.stop()}>Stop scanning</button>
        ) : (
          <button type="button" className="primary grow" onClick={start}>Scan from Rust</button>
        )}
        <button type="button" className="ghost" aria-expanded={help} onClick={() => setHelp(!help)}>How it works</button>
      </div>
      {help && (
        <ol className="small help">
          <li>Press <b>Scan from Rust</b> and share the <b>Rust window</b> (or the whole screen).</li>
          <li>In Rust, click seeds or clones in your inventory or a box, or look at planted plants. Each one is added within a second, and ones you already have are skipped.</li>
          <li>Works at any resolution and UI scale; it finds the gene tiles anywhere on screen. Windows HDR changes colours, so turn it off if nothing is found.</li>
          <li>Best in Chrome or Edge: it keeps scanning at full speed while you're in the game. Firefox slows down to about one read a second.</li>
        </ol>
      )}
      {scanning && (
        <div className="scan-live" aria-live="polite">
          <canvas ref={canvas} className="scan-preview" aria-label="Last captured gene strip" />
          <span className="small">{status}</span>
        </div>
      )}
      {!scanning && status && <p className="small mute">{status}</p>}
      {error && <p className="small err" role="alert">{error}</p>}
      {recent.length > 0 && (
        <ul className="recent">
          {recent.map((r) => (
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
