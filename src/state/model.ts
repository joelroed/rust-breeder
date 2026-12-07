import { DEFAULT_SCORES, GENES, isGenome, type GeneScores, type Genome } from '../engine/genes';
import type { PlantRecord } from '../engine/planner';

/** Rust only crossbreeds plants of the same species, so each list holds one. */
export const PLANTS = [
  ['hemp', 'Hemp'],
  ['corn', 'Corn'],
  ['pumpkin', 'Pumpkin'],
  ['potato', 'Potato'],
  ['red-berry', 'Red berry'],
  ['blue-berry', 'Blue berry'],
  ['yellow-berry', 'Yellow berry'],
  ['green-berry', 'Green berry'],
  ['white-berry', 'White berry'],
  ['black-berry', 'Black berry'],
  ['other', 'Other plant'],
] as const;
export type Plant = (typeof PLANTS)[number][0];
const PLANT_IDS: readonly string[] = PLANTS.map(([id]) => id);
export const isPlant = (v: unknown): v is Plant => typeof v === 'string' && PLANT_IDS.includes(v);
export const plantName = (p: Plant): string => PLANTS.find(([id]) => id === p)?.[1] ?? 'Other plant';

export interface Clone {
  genome: Genome;
  /** Included in calculations. */
  enabled: boolean;
  source: 'typed' | 'scan' | 'bred' | 'link';
  /** Scanner was not fully sure about at least one letter. */
  check?: boolean;
  added: number;
  /** Copies you have planted or in storage. Missing means 1. */
  count?: number;
}

/** A result pinned as a checklist. */
export interface Plan {
  genome: Genome;
  path: PlantRecord[];
  /** Indices of finished steps. */
  done: number[];
  pinned: number;
}

export interface CloneList {
  id: string;
  name: string;
  plant: Plant;
  clones: Clone[];
  plan?: Plan;
  created: number;
}

export interface Library {
  active: string;
  lists: CloneList[];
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
  /** File scanned clones into the list for their plant, read from the item name. */
  sortScans: boolean;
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
  sortScans: true,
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
    sortScans: typeof r.sortScans === 'boolean' ? r.sortScans : d.sortScans,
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
      count: typeof x.count === 'number' && x.count > 1 ? Math.min(99, Math.round(x.count)) : undefined,
    });
  }
  return out;
}

export const sanitizeTarget = (raw: unknown): string | null => (typeof raw === 'string' && /^[GYHWX]{0,6}$/.test(raw) ? raw : null);

const isProb = (v: unknown): v is number => typeof v === 'number' && v > 0 && v <= 1;

function sanitizeRecord(raw: unknown): PlantRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as PlantRecord;
  if (!isGenome(r.genome) || typeof r.gen !== 'number' || !isProb(r.prob) || !Array.isArray(r.parents)) return null;
  if (r.parents.length < 1 || r.parents.length > 8 || !r.parents.every(isGenome)) return null;
  return { genome: r.genome, gen: r.gen, prob: r.prob, parents: [...r.parents] };
}

export function sanitizePlan(raw: unknown): Plan | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Plan;
  if (!isGenome(p.genome) || !Array.isArray(p.path) || p.path.length === 0) return undefined;
  const path = p.path.map(sanitizeRecord);
  if (path.some((r) => r === null)) return undefined;
  const done = Array.isArray(p.done) ? [...new Set(p.done.filter((i) => Number.isInteger(i) && i >= 0 && i < path.length))] : [];
  return { genome: p.genome, path: path as PlantRecord[], done, pinned: typeof p.pinned === 'number' ? p.pinned : Date.now() };
}

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function newList(name: string, plant: Plant, clones: Clone[] = []): CloneList {
  return { id: newId(), name: name.trim().slice(0, 40) || plantName(plant), plant, clones, created: Date.now() };
}

/**
 * Pick the list a scanned clone of `plant` belongs in and make it active:
 * the active list if it's for that plant, else the newest list for it. An
 * empty list without a plant is claimed; otherwise a new list is made, with
 * id `id` (passed in so a repeated call gives the same result).
 */
export function routeScan(lib: Library, plant: Plant, id: string): { lib: Library; listId: string; created: boolean } {
  const active = lib.lists.find((l) => l.id === lib.active) ?? lib.lists[0];
  if (active?.plant === plant) return { lib, listId: active.id, created: false };
  const existing = lib.lists.findLast((l) => l.plant === plant);
  if (existing) return { lib: { ...lib, active: existing.id }, listId: existing.id, created: false };
  if (active && active.plant === 'other' && active.clones.length === 0) {
    const name = active.name === 'My clones' ? plantName(plant) : active.name;
    return { lib: { ...lib, lists: lib.lists.map((l) => (l === active ? { ...l, plant, name } : l)) }, listId: active.id, created: false };
  }
  const made = { ...newList(plantName(plant), plant, []), id };
  return { lib: { active: id, lists: [...lib.lists, made] }, listId: id, created: true };
}

export function sanitizeLibrary(raw: unknown): Library | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Library;
  if (!Array.isArray(r.lists)) return null;
  const ids = new Set<string>();
  const lists: CloneList[] = [];
  for (const l of r.lists) {
    if (!l || typeof l !== 'object' || typeof l.id !== 'string' || ids.has(l.id)) continue;
    ids.add(l.id);
    lists.push({
      id: l.id,
      name: typeof l.name === 'string' && l.name.trim() ? l.name.trim().slice(0, 40) : 'Clones',
      plant: isPlant(l.plant) ? l.plant : 'other',
      clones: sanitizeClones(l.clones) ?? [],
      plan: sanitizePlan(l.plan),
      created: typeof l.created === 'number' ? l.created : Date.now(),
    });
  }
  if (lists.length === 0) return null;
  return { active: lists.some((l) => l.id === r.active) ? r.active : lists[0]!.id, lists };
}

/** First run of this version: turn the old single clone list into the first saved list. */
export function libraryFrom(legacyClones: Clone[] | null): Library {
  const first = newList(legacyClones?.length ? 'My clones' : 'Hemp', legacyClones?.length ? 'other' : 'hemp', legacyClones ?? []);
  return { active: first.id, lists: [first] };
}

/** Share link format: #clones=GGYYHX.YYGGXH&plant=hemp (plant is optional). */
export function clonesToHash(genomes: Genome[], plant?: Plant): string {
  return `#clones=${genomes.join('.')}${plant && plant !== 'other' ? `&plant=${plant}` : ''}`;
}

export function linkFromHash(hash: string): { genomes: Genome[]; plant: Plant | null } {
  const m = /^#clones=([GYHWX.]+)(?:&plant=([a-z-]+))?$/i.exec(hash);
  if (!m) return { genomes: [], plant: null };
  const plant = m[2]?.toLowerCase();
  return { genomes: [...new Set(m[1]!.toUpperCase().split('.').filter(isGenome))], plant: isPlant(plant) ? plant : null };
}

export const clonesFromHash = (hash: string): Genome[] => linkFromHash(hash).genomes;
