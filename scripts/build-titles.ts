/**
 * Turns scripts/titles/<plant>__<NAME>.png (light text on dark, from
 * make-titles.py) into the item name templates in src/scanner/titles.json.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { NORM_H, resample, type TitleTemplate } from '../src/scanner/title';
import { glyphFeatures, type DigitTemplate } from '../src/scanner/stack';
import { isPlant } from '../src/state/model';

const dir = join(import.meta.dirname, 'titles');
const out: TitleTemplate[] = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith('.png')).sort()) {
  const [plant, raw] = file.replace('.png', '').split('__') as [string, string];
  if (plant !== 'none' && !isPlant(plant)) throw new Error(`Unknown plant in ${file}`);
  const img = PNG.sync.read(readFileSync(join(dir, file)));
  const { width: W, height: H, data } = img;
  const v = new Float32Array(W * H);
  for (let i = 0; i < v.length; i++) v[i] = Math.min(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
  const bg = Math.min(...v);
  const fg = Math.max(...v);
  const thr = (bg + fg) / 2;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (v[y * W + x]! < thr) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  const crop = new Float32Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) crop[y * cw + x] = (v[(y0 + y) * W + x0 + x]! - bg) / (fg - bg);
  const w = Math.round((cw * NORM_H) / ch);
  const px = resample(crop, cw, ch, w, NORM_H);
  out.push({ name: raw.replace(/_/g, ' '), plant: plant === 'none' ? null : plant, w, ink: Array.from(px, (p) => Math.round(Math.max(0, Math.min(1, p)) * 9)).join('') });
}
writeFileSync(join(import.meta.dirname, '../src/scanner/titles.json'), JSON.stringify(out, null, 0).replace(/\},\{/g, '},\n{') + '\n');
console.log(`Wrote ${out.length} title templates`);

// Stack-count digits from scripts/digits/<size>_<digit>.png -> src/scanner/digits.json
const ddir = join(import.meta.dirname, 'digits');
const digits: DigitTemplate[] = [];
for (const file of readdirSync(ddir).filter((f) => f.endsWith('.png')).sort()) {
  const d = Number(file.replace('.png', '').split('_')[1]);
  const { width: W, height: H, data } = PNG.sync.read(readFileSync(join(ddir, file)));
  const v = new Float32Array(W * H);
  for (let i = 0; i < v.length; i++) v[i] = Math.min(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
  const bg = Math.min(...v);
  const fg = Math.max(...v);
  const thr = (bg + fg) / 2;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (v[y * W + x]! < thr) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const f = glyphFeatures(v, W, { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, bg, fg);
  digits.push({ d, f: f.map((n) => Math.round(n * 1000) / 1000) });
}
writeFileSync(join(import.meta.dirname, '../src/scanner/digits.json'), JSON.stringify(digits) + '\n');
console.log(`Wrote ${digits.length} digit templates`);
