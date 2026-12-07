import { combinations } from './combos';
import { crossSlots, resolveOutcomes } from './cross';
import { toIndices, type Genome } from './genes';

export interface GenerationJob {
  /** Clones available to plant this generation (unique). */
  pool: Genome[];
  minPlants: number;
  maxPlants: number;
  /** Allow the same clone to be planted more than once. */
  repeat: boolean;
  /** Ignore outcomes whose chance per seed is below this (0..1]. */
  minChance: number;
  /** Genomes already reachable; outcomes equal to these are skipped. */
  known: Genome[];
  /** Work split: this run handles combinations where counter % shards === shard. */
  shard: number;
  shards: number;
}

export interface Candidate {
  genome: Genome;
  /** Chance per seed of getting this genome from the cross. */
  prob: number;
  /** Neighbour plants, with repeats (e.g. [A, A, B]). */
  parents: Genome[];
}

export interface GenerationResult {
  candidates: Candidate[];
  /** Combinations evaluated by this shard. */
  checked: number;
}

const EPS = 1e-9;

/** Higher chance wins; on equal chance, fewer plants wins. */
export function isBetterCandidate(a: Candidate, b: Candidate): boolean {
  if (a.prob > b.prob + EPS) return true;
  if (b.prob > a.prob + EPS) return false;
  return a.parents.length < b.parents.length;
}

export function mergeCandidates(into: Map<Genome, Candidate>, list: Iterable<Candidate>): void {
  for (const c of list) {
    const cur = into.get(c.genome);
    if (!cur || isBetterCandidate(c, cur)) into.set(c.genome, c);
  }
}

/**
 * Evaluate every planting combination for one generation (or one shard of it)
 * and keep the best way to reach each new genome.
 */
export function runGeneration(
  job: GenerationJob,
  onProgress?: (counter: number) => void,
  shouldStop?: () => boolean,
): GenerationResult {
  const { pool, repeat, minChance, shard, shards } = job;
  const minK = Math.max(2, job.minPlants);
  const maxK = Math.max(minK, job.maxPlants);
  const known = new Set(job.known);
  const idx = pool.map(toIndices);
  const best = new Map<Genome, Candidate>();
  const parents: number[][] = [];
  let counter = 0;
  let checked = 0;

  for (let k = minK; k <= maxK; k++) {
    for (const combo of combinations(pool.length, k, repeat)) {
      const mine = counter % shards === shard;
      counter++;
      if ((counter & 4095) === 0) {
        onProgress?.(counter);
        if (shouldStop?.()) return { candidates: [...best.values()], checked };
      }
      if (!mine) continue;
      // Planting only copies of one clone just reproduces it.
      if (combo[0] === combo[k - 1]) continue;
      checked++;
      parents.length = 0;
      for (const i of combo) parents.push(idx[i] as number[]);
      for (const o of resolveOutcomes(crossSlots(parents))) {
        if (o.prob < minChance - EPS || known.has(o.genome)) continue;
        const cur = best.get(o.genome);
        if (cur && (cur.prob > o.prob + EPS || (Math.abs(cur.prob - o.prob) <= EPS && cur.parents.length <= k))) continue;
        best.set(o.genome, { genome: o.genome, prob: o.prob, parents: combo.map((i) => pool[i] as Genome) });
      }
    }
  }
  onProgress?.(counter);
  return { candidates: [...best.values()], checked };
}
