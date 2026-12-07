import type { Plant } from '../state/model';

/** Messages from the scan worker (and the fallback loop) to the app. */
export type ScanMessage =
  | {
      type: 'reading';
      genome: string;
      confidence: number;
      /** The plant named above the genes, if we recognised it. */
      plant: Plant | null;
      /** Some text was found where the item name goes (so a null plant is an unknown name, not a missing one). */
      named: boolean;
      /** Stack size in the slot you clicked, or null when there's no clicked slot (looking at a planted plant). */
      count: number | null;
      preview: ImageBitmap | null;
    }
  | { type: 'empty' }
  | { type: 'error'; message: string };

export type WorkerCommand = { type: 'start'; readable: ReadableStream<VideoFrame>; intervalMs: number } | { type: 'stop' };
