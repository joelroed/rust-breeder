/// <reference lib="webworker" />
import { runGeneration, type GenerationJob, type GenerationResult } from '../engine/generation';

export type CalcRequest = { id: number; job: GenerationJob };
export type CalcResponse =
  | { id: number; type: 'progress'; counter: number }
  | { id: number; type: 'done'; result: GenerationResult }
  | { id: number; type: 'error'; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<CalcRequest>) => {
  const { id, job } = e.data;
  try {
    const result = runGeneration(job, (counter) => ctx.postMessage({ id, type: 'progress', counter } satisfies CalcResponse));
    ctx.postMessage({ id, type: 'done', result } satisfies CalcResponse);
  } catch (err) {
    ctx.postMessage({ id, type: 'error', message: err instanceof Error ? err.message : String(err) } satisfies CalcResponse);
  }
};
