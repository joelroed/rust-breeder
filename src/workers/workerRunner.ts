import { countCombinations } from '../engine/combos';
import type { GenerationResult } from '../engine/generation';
import type { GenerationRunner } from '../engine/planner';
import type { CalcRequest, CalcResponse } from './calc.worker';

export class AbortedError extends Error {
  constructor() {
    super('Calculation stopped');
    this.name = 'AbortedError';
  }
}

/**
 * Splits each generation across `count` web workers. Each worker walks the
 * same combinations but evaluates only every n-th one, so the work is even.
 * Call dispose() when done; aborting the signal terminates the workers.
 */
export function createWorkerRunner(count: number, signal: AbortSignal): { run: GenerationRunner; dispose: () => void } {
  const workers = Array.from(
    { length: Math.max(1, count) },
    () => new Worker(new URL('./calc.worker.ts', import.meta.url), { type: 'module' }),
  );
  let nextId = 1;
  const dispose = () => workers.forEach((w) => w.terminate());

  const run: GenerationRunner = (job, onProgress) =>
    new Promise<GenerationResult>((resolve, reject) => {
      if (signal.aborted) return reject(new AbortedError());
      const total = Math.max(1, countCombinations(job.pool.length, Math.max(2, job.minPlants), Math.max(2, job.minPlants, job.maxPlants), job.repeat));
      const counters = workers.map(() => 0);
      const results: GenerationResult[] = [];
      const id = nextId++;
      let finished = false;
      const fail = (err: Error) => {
        if (finished) return;
        finished = true;
        cleanup();
        reject(err);
      };
      const onAbort = () => {
        dispose();
        fail(new AbortedError());
      };
      const handlers = workers.map((w, shard) => {
        const h = (e: MessageEvent<CalcResponse>) => {
          const m = e.data;
          if (m.id !== id || finished) return;
          if (m.type === 'progress') {
            counters[shard] = m.counter;
            onProgress(Math.min(1, counters.reduce((a, b) => a + b, 0) / workers.length / total));
          } else if (m.type === 'error') {
            fail(new Error(m.message));
          } else {
            results.push(m.result);
            if (results.length === workers.length) {
              finished = true;
              cleanup();
              onProgress(1);
              resolve({ candidates: results.flatMap((r) => r.candidates), checked: results.reduce((a, r) => a + r.checked, 0) });
            }
          }
        };
        w.addEventListener('message', h);
        return h;
      });
      const errorHandler = (e: ErrorEvent) => fail(new Error(e.message || 'A calculation worker crashed.'));
      workers.forEach((w) => w.addEventListener('error', errorHandler));
      signal.addEventListener('abort', onAbort, { once: true });
      function cleanup() {
        workers.forEach((w, i) => {
          w.removeEventListener('message', handlers[i]!);
          w.removeEventListener('error', errorHandler);
        });
        signal.removeEventListener('abort', onAbort);
      }
      workers.forEach((w, shard) => w.postMessage({ id, job: { ...job, shard, shards: workers.length } } satisfies CalcRequest));
    });

  return { run, dispose };
}
