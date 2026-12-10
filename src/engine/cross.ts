import { GENE_WEIGHTS, GENES, SLOTS, type Genome } from './genes';

const EPS = 1e-9;

/**
 * Cross a set of neighbour plants into the target plant.
 *
 * For every slot, each neighbour adds its gene's weight (green 0.6, red 1.0)
 * to that gene's total. The highest total wins the slot. Equal totals are a
 * tie, and the game picks one of the tied genes at random. The target plant's
 * own genes do not take part.
 *
 * Returns, per slot, the list of gene indices that can win (length 1 when the
 * slot is certain).
 */
export function crossSlots(parents: readonly (readonly number[])[]): number[][] {
  const slots: number[][] = [];
  const sum = [0, 0, 0, 0, 0];
  for (let s = 0; s < SLOTS; s++) {
    sum.fill(0);
    for (const p of parents) {
      const g = p[s] as number;
      sum[g] = (sum[g] as number) + (GENE_WEIGHTS[g] as number);
    }
    let max = 0;
    for (let g = 0; g < 5; g++) if ((sum[g] as number) > max) max = sum[g] as number;
    const tied: number[] = [];
    if (max > 0) for (let g = 0; g < 5; g++) if (Math.abs((sum[g] as number) - max) < EPS) tied.push(g);
    slots.push(tied);
  }
  return slots;
}

export interface Outcome {
  genome: Genome;
  /** Chance that a single seed from this cross comes out as `genome`. */
  prob: number;
}

/** Expand tied slots into every possible resulting genome with its chance. */
export function resolveOutcomes(slots: readonly (readonly number[])[]): Outcome[] {
  let acc: Outcome[] = [{ genome: '', prob: 1 }];
  for (const tied of slots) {
    if (tied.length === 0) return [];
    const next: Outcome[] = [];
    const p = 1 / tied.length;
    for (const o of acc) for (const g of tied) next.push({ genome: o.genome + GENES[g], prob: o.prob * p });
    acc = next;
  }
  return acc;
}

export interface SlotVote {
  gene: number;
  /** Neighbours carrying this gene in the slot. */
  count: number;
  /** Their summed weight. */
  total: number;
  /** Has the highest total (several when tied). */
  wins: boolean;
}

/** The weighted votes behind crossSlots, per slot, highest first. */
export function slotVotes(parents: readonly (readonly number[])[]): SlotVote[][] {
  return Array.from({ length: SLOTS }, (_, s) => {
    const count = [0, 0, 0, 0, 0];
    for (const p of parents) count[p[s] as number]! += 1;
    const votes = count
      .map((n, gene) => ({ gene, count: n, total: n * (GENE_WEIGHTS[gene] as number), wins: false }))
      .filter((v) => v.count > 0)
      .sort((a, b) => b.total - a.total || a.gene - b.gene);
    const max = votes[0]?.total ?? 0;
    for (const v of votes) v.wins = Math.abs(v.total - max) < EPS;
    return votes;
  });
}
