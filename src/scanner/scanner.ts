import { FrameReader } from './pipeline';
import type { ScanMessage, WorkerCommand } from './protocol';

const INTERVAL_MS = 200;

/** Chromium exposes this on the main thread; TypeScript only types it for workers. */
type ProcessorCtor = new (init: { track: MediaStreamTrack; maxBufferSize?: number }) => { readable: ReadableStream<VideoFrame> };
const Processor = (globalThis as unknown as { MediaStreamTrackProcessor?: ProcessorCtor }).MediaStreamTrackProcessor;

export const canScanScreen = (): boolean =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia && window.isSecureContext;

/**
 * Captures a window (Rust) and reports gene readings.
 * Chromium browsers read frames in a worker (not slowed down in background
 * tabs). Others fall back to sampling a <video> element on the main thread,
 * which browsers slow to about once a second while the tab is hidden.
 */
export class ScreenScanner {
  private stream: MediaStream | null = null;
  private worker: Worker | null = null;
  private timer: number | null = null;
  private video: HTMLVideoElement | null = null;
  public mode: 'worker' | 'fallback' | null = null;

  constructor(private onMessage: (m: ScanMessage) => void, private onEnded: () => void) {}

  get active(): boolean {
    return this.stream !== null;
  }

  async start(): Promise<void> {
    if (this.stream) return;
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 10, max: 15 } },
      audio: false,
    });
    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    if (!track) throw new Error('No video track was shared.');
    track.addEventListener('ended', () => this.stop());

    if (Processor) {
      this.mode = 'worker';
      const processor = new Processor({ track, maxBufferSize: 1 });
      this.worker = new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<ScanMessage>) => this.onMessage(e.data);
      this.worker.onerror = (e) => this.onMessage({ type: 'error', message: e.message || 'Scanner worker failed.' });
      const cmd: WorkerCommand = { type: 'start', readable: processor.readable, intervalMs: INTERVAL_MS };
      this.worker.postMessage(cmd, [processor.readable as unknown as Transferable]);
    } else {
      this.mode = 'fallback';
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      this.video = video;
      const reader = new FrameReader();
      this.timer = window.setInterval(async () => {
        try {
          const res = reader.read(video, video.videoWidth, video.videoHeight);
          if (res?.reading) {
            const preview = await createImageBitmap(res.crop);
            this.onMessage({ type: 'reading', genome: res.reading.genome, confidence: res.reading.confidence, plant: res.plant.plant, named: res.plant.found, count: res.count, preview });
          } else this.onMessage({ type: 'empty' });
        } catch (err) {
          this.onMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
        }
      }, INTERVAL_MS);
    }
  }

  stop(): void {
    if (!this.stream) return;
    this.worker?.postMessage({ type: 'stop' } satisfies WorkerCommand);
    this.worker?.terminate();
    this.worker = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (this.video) this.video.srcObject = null;
    this.video = null;
    for (const t of this.stream.getTracks()) t.stop();
    this.stream = null;
    this.mode = null;
    this.onEnded();
  }
}
