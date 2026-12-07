/**
 * Core gene definitions for Rust crossbreeding.
 *
 * Rust plants have 6 gene slots. Each slot holds one of five genes:
 *   G = growth, Y = yield, H = hardiness  (green, "good" genes, weight 0.6)
 *   W = water,  X = empty                 (red, "bad" genes,  weight 1.0)
 */
export const GENES = ['G', 'Y', 'H', 'W', 'X'] as const;
export type Gene = (typeof GENES)[number];

/** A genome is always a 6-character string over GYHWX, e.g. "GGYYHX". */
export type Genome = string;

export const SLOTS = 6;
export const GENE_WEIGHTS: readonly number[] = [0.6, 0.6, 0.6, 1, 1];
export const GREEN_GENES: readonly Gene[] = ['G', 'Y', 'H'];
export const RED_GENES: readonly Gene[] = ['W', 'X'];

const GENOME_RE = /^[GYHWX]{6}$/;
export const isGenome = (s: string): s is Genome => GENOME_RE.test(s);

export const geneIndex = (c: string): number => GENES.indexOf(c as Gene);

/** Gene indices for each slot, for fast crossing. */
export function toIndices(genome: Genome): number[] {
  const out = new Array<number>(SLOTS);
  for (let i = 0; i < SLOTS; i++) out[i] = geneIndex(genome[i] as string);
  return out;
}

export const fromIndices = (idx: readonly number[]): Genome => idx.map((i) => GENES[i]).join('');

/**
 * Parse free-form text into genomes. Accepts one per line, comma/space
 * separated lists, lower case, and spaced letters ("g g y y h x").
 * Returns unique genomes in first-seen order.
 */
export function parseGenomes(text: string): Genome[] {
  const out: Genome[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const upper = line.toUpperCase();
    // If the line is a list of 6-letter words, take each; otherwise strip
    // everything that is not a gene letter and chunk by 6.
    const words = upper.split(/[^A-Z]+/).filter(Boolean);
    const candidates = words.length > 0 && words.every((w) => w.length === 6)
      ? words
      : chunk(upper.replace(/[^GYHWX]/g, ''));
    for (const c of candidates) {
      if (isGenome(c) && !seen.has(c)) {
        seen.add(c);
        out.push(c);
      }
    }
  }
  return out;
}

function chunk(s: string): string[] {
  if (s.length === 0 || s.length % SLOTS !== 0) return [];
  const out: string[] = [];
  for (let i = 0; i < s.length; i += SLOTS) out.push(s.slice(i, i + SLOTS));
  return out;
}

export type GeneScores = Record<Gene, number>;

/** Same defaults as rustbreeder.com. */
export const DEFAULT_SCORES: GeneScores = { G: 1, Y: 1, H: 0.5, W: 0, X: 0 };

export function genomeScore(genome: Genome, scores: GeneScores): number {
  let s = 0;
  for (const c of genome) s += scores[c as Gene] ?? 0;
  return s;
}

/** Order-independent key: genomes with the same gene counts share a key. */
export function countKey(genome: Genome): number {
  let k = 0;
  for (const c of genome) k += 7 ** geneIndex(c);
  return k;
}

export function geneCounts(genome: Genome): Record<Gene, number> {
  const c: Record<Gene, number> = { G: 0, Y: 0, H: 0, W: 0, X: 0 };
  for (const ch of genome) c[ch as Gene]++;
  return c;
}

export const redCount = (genome: Genome): number => {
  let n = 0;
  for (const c of genome) if (c === 'W' || c === 'X') n++;
  return n;
};

/** Human summary like "3G 3Y". */
export function describeCounts(genome: Genome): string {
  const c = geneCounts(genome);
  return GENES.filter((g) => c[g] > 0).map((g) => `${c[g]}${g}`).join(' ');
}
