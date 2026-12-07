/// <reference lib="webworker" />
import { FrameReader } from './pipeline';
import type { ScanMessage, WorkerCommand } from './protocol';

// Runs off the main thread, so it keeps scanning at full speed while the
// browser tab is in the background and you are in the game.
const ctx = self as unknown as DedicatedWorkerGlobalScope;
const reader = new FrameReader();
let streamReader: ReadableStreamDefaultReader<VideoFrame> | null = null;

const post = (m: ScanMessage, transfer: Transferable[] = []) => ctx.postMessage(m, transfer);

ctx.onmessage = async (e: MessageEvent<WorkerCommand>) => {
  const cmd = e.data;
  if (cmd.type === 'stop') {
    await streamReader?.cancel().catch(() => undefined);
    streamReader = null;
    return;
  }
  streamReader = cmd.readable.getReader();
  let last = 0;
  try {
    while (streamReader) {
      const { value: frame, done } = await streamReader.read();
      if (done || !frame) break;
      const now = performance.now();
      if (now - last < cmd.intervalMs) {
        frame.close();
        continue;
      }
      last = now;
      try {
        const res = reader.read(frame, frame.displayWidth, frame.displayHeight);
        if (res?.reading) {
          const preview = await createImageBitmap(res.crop);
          post({ type: 'reading', genome: res.reading.genome, confidence: res.reading.confidence, plant: res.plant.plant, named: res.plant.found, count: res.count, preview }, [preview]);
        } else post({ type: 'empty' });
      } finally {
        frame.close();
      }
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
