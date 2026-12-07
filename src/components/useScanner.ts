import { useCallback, useEffect, useRef, useState } from 'react';
import { canScanScreen, ScreenScanner } from '../scanner/scanner';
import type { ScanMessage } from '../scanner/protocol';
import type { Plant } from '../state/model';
import { blip, unlockAudio } from '../state/sound';

/** Readings must repeat this many times in a row before we trust them. */
const STABLE_READS = 2;
const LOW_CONFIDENCE = 0.15;
const LOOKING = 'Looking for genes. Click a seed or look at a plant in Rust.';

export interface ScanHit {
  genome: string;
  /** Low confidence in the letters: flag the clone for checking. */
  check: boolean;
  /** The plant named above the genes, if recognised. */
  plant: Plant | null;
  /** An item name was there but we didn't recognise it. */
  unknownName: boolean;
  /** Stack size in the clicked slot, if there was one. */
  count: number | null;
}

export interface ScanOutcome {
  /** 'updated': already in the list, but its number of copies changed. */
  result: 'new' | 'dupe' | 'updated';
  /** Name of the list the clone went to. */
  list: string;
  /** Copies now recorded. */
  copies: number;
}

export interface Recent extends ScanOutcome {
  genome: string;
  check: boolean;
  unknownName: boolean;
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

export function useScanner(onScan: (hit: ScanHit) => ScanOutcome, sound: boolean): Scanner {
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
    // The genes, item name and stack size must all read the same twice in a row.
    const key = `${m.genome}|${m.plant ?? ''}|${m.count ?? ''}`;
    s.streak = key === s.last ? s.streak + 1 : 1;
    s.last = key;
    if (s.accepted === key) return; // Keep showing where it went.
    setStatus(`Reading ${m.genome}…`);
    if (s.streak < STABLE_READS) return;
    s.accepted = key;
    const hit: ScanHit = { genome: m.genome, check: m.confidence < LOW_CONFIDENCE, plant: m.plant, unknownName: m.named && !m.plant, count: m.count };
    const out = cb.current.onScan(hit);
    if (cb.current.sound) blip(out.result === 'dupe' ? 'dupe' : 'new');
    setStatus(
      out.result === 'new' ? `Added ${m.genome} ×${out.copies} to ${out.list}`
      : out.result === 'updated' ? `${m.genome} in ${out.list} is now ×${out.copies}`
      : `Already have ${m.genome} ×${out.copies} in ${out.list}`,
    );
    setRecent((r) => [{ ...out, genome: m.genome, check: hit.check, unknownName: hit.unknownName, at: Date.now() }, ...r].slice(0, 6));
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

/** Short note for a recent scan, such as "added to Red berry". */
export function recentLabel(r: Recent): string {
  const base =
    r.result === 'new' ? `×${r.copies} added to ${r.list}${r.check ? ', check it' : ''}`
    : r.result === 'updated' ? `now ×${r.copies} in ${r.list}`
    : `already in ${r.list}`;
  return r.unknownName ? `${base} (item name not recognised)` : base;
}
