import { countCombinations } from './combos';
import type { Candidate, GenerationJob, GenerationResult } from './generation';
import { mergeCandidates, runGeneration } from './generation';
import { countKey, geneCounts, genomeScore, GENES, redCount, type GeneScores, type Genome } from './genes';
import { pathCost } from './plan';

export interface CalcSettings {
  /** How many breeding rounds to plan (1 = a single cross). */
  generations: number;
  minPlants: number;
  maxPlants: number;
  repeat: boolean;
  /** How many of the best new clones are carried into the next generation. */
  perGeneration: number;
  /** Ignore outcomes with a lower chance per seed than this (0..1]. */
  minChance: number;
  scores: GeneScores;
  /** Optional goal, order does not matter (e.g. "GGGYYY"). */
  target: Genome | null;
  /** How many results to return. */
  limit: number;
}

export interface PlantRecord {
  genome: Genome;
  /** 0 for clones you own, n for clones bred in generation n. */
  gen: number;
  prob: number;
  parents: Genome[];
}

export interface RankedResult {
  record: PlantRecord;
  score: number;
  matchesTarget: boolean;
  /** Plantings in the order to do them, ending with this genome. */
  path: PlantRecord[];
  /** Lowest chance per seed among the plantings. */
  hardestStep: number;
  /** Rounds of growing to wait through (plantings in one round grow at the same time). */
  generations: number;
  /** Seeds to plant in all, for 95% confidence at each planting. */
  seeds: number;
}

export interface CalcResult {
  results: RankedResult[];
  generationsRun: number;
  targetReached: boolean;
  checked: number;
  reachable: number;
}

export type JobInput = Omit<GenerationJob, 'shard' | 'shards'>;
export type GenerationRunner = (
  job: JobInput,
  onProgress: (fraction: number) => void,
) => Promise<GenerationResult>;

export interface Progress {
  generation: number;
  generations: number;
  fraction: number;
}

/** Rough count of plantings the whole calculation will evaluate. */
export function estimateWork(poolSize: number, s: Pick<CalcSettings, 'generations' | 'minPlants' | 'maxPlants' | 'repeat' | 'perGeneration'>): number {
  const minK = Math.max(2, s.minPlants);
  let total = countCombinations(poolSize, minK, s.maxPlants, s.repeat);
  for (let g = 2; g <= s.generations; g++) total += countCombinations(poolSize + s.perGeneration, minK, s.maxPlants, s.repeat);
  return total;
}

/** Used to choose which bred clones are worth carrying into the next round. */
export function promise(genome: Genome, scores: GeneScores, target: Genome | null): number {
  let h = genomeScore(genome, scores) - 0.5 * redCount(genome);
  if (target) {
    const have = geneCounts(genome);
    const want = geneCounts(target);
    let overlap = 0;
    for (const g of GENES) overlap += Math.min(have[g], want[g]);
    h += 2 * overlap;
  }
  return h;
}

export function buildPath(genome: Genome, records: ReadonlyMap<Genome, PlantRecord>): PlantRecord[] {
  const out: PlantRecord[] = [];
  const seen = new Set<Genome>();
  const walk = (g: Genome) => {
    const r = records.get(g);
    if (!r || r.gen === 0 || seen.has(g)) return;
    seen.add(g);
    for (const p of new Set(r.parents)) walk(p);
    out.push(r);
  };
  walk(genome);
  return out;
}

export async function calculate(
  owned: Genome[],
  settings: CalcSettings,
  run: GenerationRunner,
  onProgress?: (p: Progress) => void,
): Promise<CalcResult> {
  const pool = [...new Set(owned)];
  const records = new Map<Genome, PlantRecord>(pool.map((g) => [g, { genome: g, gen: 0, prob: 1, parents: [] }]));
  const targetKey = settings.target ? countKey(settings.target) : null;
  const ownsTarget = targetKey !== null && pool.some((g) => countKey(g) === targetKey);
  let current = pool;
  let checked = 0;
  let generationsRun = 0;
  let targetReached = false;

  for (let gen = 1; gen <= settings.generations && !ownsTarget; gen++) {
    const res = await run(
      {
        pool: current,
        minPlants: settings.minPlants,
        maxPlants: settings.maxPlants,
        repeat: settings.repeat,
        minChance: settings.minChance,
        known: [...records.keys()],
      },
      (fraction) => onProgress?.({ generation: gen, generations: settings.generations, fraction }),
    );
    generationsRun = gen;
    checked += res.checked;
    const fresh = new Map<Genome, Candidate>();
    mergeCandidates(fresh, res.candidates);
    for (const c of fresh.values()) records.set(c.genome, { genome: c.genome, gen, prob: c.prob, parents: c.parents });
    if (targetKey !== null && [...fresh.keys()].some((g) => countKey(g) === targetKey)) {
      targetReached = true;
      break;
    }
    if (fresh.size === 0) break;
    const bred = [...records.values()]
      .filter((r) => r.gen > 0)
      .sort((a, b) => promise(b.genome, settings.scores, settings.target) - promise(a.genome, settings.scores, settings.target) || b.prob - a.prob)
      .slice(0, settings.perGeneration)
      .map((r) => r.genome);
    current = [...new Set([...pool, ...bred])];
  }

  const results: RankedResult[] = [];
  for (const r of records.values()) {
    if (r.gen === 0) continue;
    const path = buildPath(r.genome, records);
    results.push({
      ...pathCost(path),
      record: r,
      score: genomeScore(r.genome, settings.scores),
      matchesTarget: targetKey !== null && countKey(r.genome) === targetKey,
      path,
      hardestStep: Math.min(...path.map((p) => p.prob)),
    });
  }
  results.sort(
    (a, b) =>
      Number(b.matchesTarget) - Number(a.matchesTarget) ||
      b.score - a.score ||
      a.generations - b.generations ||
      a.seeds - b.seeds ||
      b.hardestStep - a.hardestStep ||
      a.record.parents.length - b.record.parents.length,
  );
  return { results: results.slice(0, settings.limit), generationsRun, targetReached, checked, reachable: records.size - pool.length };
}

/** Runs a generation on the current thread (tests, fallback without workers). */
export const inlineRunner: GenerationRunner = async (job) => runGeneration({ ...job, shard: 0, shards: 1 });
