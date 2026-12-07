import type { Genome } from './genes';
import type { PlantRecord } from './planner';

/** Seeds to plant so at least one hits with the given confidence. */
export function seedsFor(prob: number, confidence = 0.95): number {
  if (prob >= 0.999) return 1;
  if (prob <= 0) return Infinity;
  return Math.max(1, Math.ceil(Math.log(1 - confidence) / Math.log(1 - prob)));
}

/** How many copies of each genome are planted at the same time in one step. Crossbreeding doesn't use up neighbours. */
function copiesPerStep(path: readonly PlantRecord[]): Map<Genome, number> {
  const need = new Map<Genome, number>();
  for (const step of path) {
    const counts = new Map<Genome, number>();
    for (const p of step.parents) counts.set(p, (counts.get(p) ?? 0) + 1);
    for (const [g, n] of counts) need.set(g, Math.max(need.get(g) ?? 0, n));
  }
  return need;
}

export interface Shortfall {
  genome: Genome;
  need: number;
  have: number;
}

/** Clones you own but don't have enough copies of for this path. Clone them before you start. */
export function shortfalls(path: readonly PlantRecord[], have: ReadonlyMap<Genome, number>): Shortfall[] {
  const bred = new Set(path.map((s) => s.genome));
  const out: Shortfall[] = [];
  for (const [genome, need] of copiesPerStep(path)) {
    if (bred.has(genome)) continue;
    const h = have.get(genome) ?? 0;
    if (h > 0 && h < need) out.push({ genome, need, have: h });
  }
  return out;
}

/** Copies of a bred genome needed in later steps (planted together in one step). */
export function neededLater(path: readonly PlantRecord[], index: number): number {
  const genome = path[index]?.genome;
  if (!genome) return 0;
  return Math.max(0, ...path.slice(index + 1).map((s) => s.parents.filter((p) => p === genome).length));
}

/** Index of the first step that isn't done and whose bred parents are all done, or -1 when finished. */
export function nextStep(path: readonly PlantRecord[], done: ReadonlySet<number>): number {
  const stepOf = new Map(path.map((s, i) => [s.genome, i]));
  for (let i = 0; i < path.length; i++) {
    if (done.has(i)) continue;
    const ready = path[i]!.parents.every((p) => !stepOf.has(p) || done.has(stepOf.get(p)!));
    if (ready) return i;
  }
  return -1;
}
