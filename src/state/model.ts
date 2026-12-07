import { DEFAULT_SCORES, GENES, isGenome, type GeneScores, type Genome } from '../engine/genes';

export interface Clone {
  genome: Genome;
  /** Included in calculations. */
  enabled: boolean;
  source: 'typed' | 'scan' | 'bred' | 'link';
  /** Scanner was not fully sure about at least one letter. */
  check?: boolean;
  added: number;
}

export interface Settings {
  workers: number;
  minPlants: number;
  maxPlants: number;
  generations: number;
  perGeneration: number;
  minChance: number;
  repeat: boolean;
  scores: GeneScores;
  sound: boolean;
}

const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;

export const DEFAULT_SETTINGS: Settings = {
  workers: Math.min(8, Math.max(1, cores - 1)),
  minPlants: 2,
  maxPlants: 5,
  generations: 2,
  perGeneration: 20,
  minChance: 0.25,
  repeat: true,
  scores: { ...DEFAULT_SCORES },
  sound: true,
};

const clamp = (v: unknown, lo: number, hi: number, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

export function sanitizeSettings(raw: unknown): Settings | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Settings>;
  const d = DEFAULT_SETTINGS;
  const minPlants = Math.round(clamp(r.minPlants, 2, 8, d.minPlants));
  const scores = { ...d.scores };
  for (const g of GENES) scores[g] = clamp(r.scores?.[g], -10, 10, d.scores[g]);
  return {
    workers: Math.round(clamp(r.workers, 1, 16, d.workers)),
    minPlants,
    maxPlants: Math.round(clamp(r.maxPlants, minPlants, 8, Math.max(minPlants, d.maxPlants))),
    generations: Math.round(clamp(r.generations, 1, 4, d.generations)),
    perGeneration: Math.round(clamp(r.perGeneration, 1, 100, d.perGeneration)),
    minChance: clamp(r.minChance, 0.01, 1, d.minChance),
    repeat: typeof r.repeat === 'boolean' ? r.repeat : d.repeat,
    scores,
    sound: typeof r.sound === 'boolean' ? r.sound : d.sound,
  };
}

export function sanitizeClones(raw: unknown): Clone[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: Clone[] = [];
  for (const c of raw) {
    if (!c || typeof c !== 'object' || !isGenome((c as Clone).genome) || seen.has((c as Clone).genome)) continue;
    const x = c as Clone;
    seen.add(x.genome);
    out.push({
      genome: x.genome,
      enabled: x.enabled !== false,
      source: ['typed', 'scan', 'bred', 'link'].includes(x.source) ? x.source : 'typed',
      check: x.check === true || undefined,
      added: typeof x.added === 'number' ? x.added : Date.now(),
    });
  }
  return out;
}

export const sanitizeTarget = (raw: unknown): string | null => (typeof raw === 'string' && /^[GYHWX]{0,6}$/.test(raw) ? raw : null);

/** Share link format: #clones=GGYYHX.YYGGXH */
export function clonesToHash(genomes: Genome[]): string {
  return `#clones=${genomes.join('.')}`;
}

export function clonesFromHash(hash: string): Genome[] {
  const m = /^#clones=([GYHWX.]+)$/i.exec(hash);
  if (!m) return [];
  return [...new Set(m[1]!.toUpperCase().split('.').filter(isGenome))];
}
