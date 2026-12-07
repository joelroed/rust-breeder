/** Messages from the scan worker (and the fallback loop) to the app. */
export type ScanMessage =
  | { type: 'reading'; genome: string; confidence: number; preview: ImageBitmap | null }
  | { type: 'empty' }
  | { type: 'error'; message: string };

export type WorkerCommand = { type: 'start'; readable: ReadableStream<VideoFrame>; intervalMs: number } | { type: 'stop' };
