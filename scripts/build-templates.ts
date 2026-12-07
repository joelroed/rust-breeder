/**
 * Turns scripts/glyphs/*.png (one tile each, 3px frame) into the letter
 * templates the scanner matches against. Run: npm run templates
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { letterFeatures, type Template } from '../src/scanner/letters';

const dir = join(import.meta.dirname, 'glyphs');
const out: Template[] = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith('.png')).sort()) {
  const letter = file.replace('.png', '').split('_').pop()!;
  const img = PNG.sync.read(readFileSync(join(dir, file)));
  const f = letterFeatures(img, { x: 3, y: 3, w: img.width - 6, h: img.height - 6 });
  if (!f) throw new Error(`No letter found in ${file}`);
  out.push({ letter, src: file.startsWith('real_') ? 'real' : 'font', f: f.map((v) => Math.round(v * 1000) / 1000) });
}
writeFileSync(join(import.meta.dirname, '../src/scanner/templates.json'), JSON.stringify(out) + '\n');
console.log(`Wrote ${out.length} templates`);
