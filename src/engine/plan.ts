import type { Genome } from './genes';
import type { PlantRecord } from './planner';

/** Seeds to plant so at least one hits with the given confidence. */
export function seedsFor(prob: number, confidence = 0.95): number {
  if (prob >= 0.999) return 1;
  if (prob <= 0) return Infinity;
  return Math.max(1, Math.ceil(Math.log(1 - confidence) / Math.log(1 - prob)));
}

/** How many copies of each genome one planting puts around a seedling at once. Crossbreeding doesn't use up neighbours. */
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

/** Copies of a bred genome needed at once by a later planting. */
export function neededLater(path: readonly PlantRecord[], index: number): number {
  const genome = path[index]?.genome;
  if (!genome) return 0;
  return Math.max(0, ...path.slice(index + 1).map((s) => s.parents.filter((p) => p === genome).length));
}

/** Index of the first planting that isn't done and whose bred parents are all done, or -1 when finished. */
export function nextStep(path: readonly PlantRecord[], done: ReadonlySet<number>): number {
  const stepOf = new Map(path.map((s, i) => [s.genome, i]));
  for (let i = 0; i < path.length; i++) {
    if (done.has(i)) continue;
    const ready = path[i]!.parents.every((p) => !stepOf.has(p) || done.has(stepOf.get(p)!));
    if (ready) return i;
  }
  return -1;
}

/**
 * The generation each planting is in: one after the latest planting whose
 * clone it needs. Plantings in the same generation grow at the same time.
 */
export function generationsOf(path: readonly PlantRecord[]): number[] {
  const at = new Map(path.map((s, i) => [s.genome, i]));
  const gen: number[] = [];
  const of = (i: number, seen = new Set<number>()): number => {
    if (gen[i] !== undefined) return gen[i];
    seen.add(i);
    let g = 1;
    for (const p of path[i]!.parents) {
      const j = at.get(p);
      if (j !== undefined && !seen.has(j)) g = Math.max(g, of(j, seen) + 1);
    }
    return (gen[i] = g);
  };
  path.forEach((_, i) => of(i));
  return gen;
}

/** How long a path takes (generations to wait through) and how much planting it is (seeds for 95% confidence). */
export function pathCost(path: readonly PlantRecord[]): { generations: number; seeds: number } {
  return {
    generations: Math.max(0, ...generationsOf(path)),
    seeds: path.reduce((n, s) => n + seedsFor(s.prob), 0),
  };
}
