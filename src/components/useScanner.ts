import { useCallback, useEffect, useRef, useState } from 'react';
import { canScanScreen, ScreenScanner } from '../scanner/scanner';
import type { ScanMessage } from '../scanner/protocol';
import { blip, unlockAudio } from '../state/sound';

/** Readings must repeat this many times in a row before we trust them. */
const STABLE_READS = 2;
const LOW_CONFIDENCE = 0.15;
const LOOKING = 'Looking for genes. Click a seed or look at a plant in Rust.';

export interface Recent {
  genome: string;
  result: 'new' | 'dupe';
  check: boolean;
  at: number;
}

export interface Scanner {
  supported: boolean;
  scanning: boolean;
  status: string;
  error: string;
  recent: Recent[];
  canvas: React.RefObject<HTMLCanvasElement | null>;
  start: () => Promise<void>;
  stop: () => void;
}

export function useScanner(onScan: (genome: string, check: boolean) => 'new' | 'dupe', sound: boolean): Scanner {
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [recent, setRecent] = useState<Recent[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scanner = useRef<ScreenScanner | null>(null);
  const stable = useRef({ last: '', streak: 0, accepted: '' });
  const cb = useRef({ onScan, sound });
  cb.current = { onScan, sound };

  useEffect(() => () => scanner.current?.stop(), []);

  const handle = useCallback((m: ScanMessage) => {
    const s = stable.current;
    if (m.type === 'error') {
      setError(m.message);
      return;
    }
    if (m.type === 'empty') {
      s.last = '';
      s.streak = 0;
      s.accepted = '';
      setStatus(LOOKING);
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
  }, []);

  const start = useCallback(async () => {
    setError('');
    unlockAudio();
    const sc = new ScreenScanner(handle, () => {
      scanner.current = null;
      setScanning(false);
      setStatus('Scanner stopped.');
    });
    try {
      await sc.start();
      scanner.current = sc;
      setScanning(true);
      setStatus(LOOKING);
    } catch (err) {
      const e = err as DOMException;
      setError(e.name === 'NotAllowedError' ? 'Screen sharing was cancelled.' : `Could not start the scanner: ${e.message}`);
    }
  }, [handle]);

  const stop = useCallback(() => scanner.current?.stop(), []);

  return { supported: canScanScreen(), scanning, status, error, recent, canvas, start, stop };
}
