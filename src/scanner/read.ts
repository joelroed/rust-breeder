import type { Genome } from '../engine/genes';
import { detectStrip, type Strip } from './detect';
import type { Img, Rect } from './image';
import { classifyLetter, letterFeatures, type Template } from './letters';
import templatesJson from './templates.json';

export const TEMPLATES = templatesJson as Template[];

export interface Reading {
  genome: Genome;
  /** Lowest per-tile confidence, 0..1. */
  confidence: number;
}

/** Read the six letters, given tile rects in `img` coordinates. */
export function readTiles(img: Img, strip: Strip, templates: readonly Template[] = TEMPLATES): Reading | null {
  let genome = '';
  let confidence = 1;
  for (const t of strip.tiles) {
    const f = letterFeatures(img, t);
    if (!f) return null;
    const g = classifyLetter(f, t.color, templates);
    genome += g.letter;
    confidence = Math.min(confidence, g.confidence);
  }
  return { genome, confidence };
}

/** Detect and read in one go (same resolution). */
export function readGenes(img: Img, templates: readonly Template[] = TEMPLATES): (Reading & { strip: Strip }) | null {
  const strip = detectStrip(img);
  if (!strip) return null;
  const r = readTiles(img, strip, templates);
  return r ? { ...r, strip } : null;
}

export function scaleStrip(strip: Strip, k: number, dx = 0, dy = 0): Strip {
  const s = (r: Rect): Rect => ({ x: r.x * k - dx, y: r.y * k - dy, w: r.w * k, h: r.h * k });
  return { box: s(strip.box), tiles: strip.tiles.map((t) => ({ ...s(t), color: t.color })) };
}
