let ac: AudioContext | null = null;

/** Call from a click so browsers allow audio later. */
export function unlockAudio(): void {
  try {
    ac ??= new AudioContext();
    void ac.resume();
  } catch {
    ac = null;
  }
}

/** Short blip: rising for a new clone, low for one you already have. */
export function blip(kind: 'new' | 'dupe'): void {
  if (!ac) return;
  const t = ac.currentTime;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(kind === 'new' ? 660 : 260, t);
  if (kind === 'new') o.frequency.exponentialRampToValueAtTime(990, t + 0.09);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.15, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + 0.18);
}
