import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { detectStrip } from './detect';
import { readGenes, TEMPLATES } from './read';

const fixture = (name: string) => PNG.sync.read(readFileSync(join(import.meta.dirname, '__fixtures__', name)));

describe('scanner', () => {
  it('finds the gene strip and its colours in a real capture', () => {
    const strip = detectStrip(fixture('rustbreeder-preview.png'));
    expect(strip?.tiles.map((t) => t.color)).toEqual(['red', 'green', 'green', 'red', 'green', 'red']);
  });

  it('reads a real capture', () => {
    expect(readGenes(fixture('rustbreeder-preview.png'))?.genome).toBe('XGGWYX');
  });

  it('reads a real capture without its own tiles in the templates', () => {
    const synthetic = TEMPLATES.filter((t) => t.src === 'font');
    expect(synthetic.length).toBeLessThan(TEMPLATES.length);
    expect(readGenes(fixture('rustbreeder-preview.png'), synthetic)?.genome).toBe('XGGWYX');
  });

  it('reads a real capture scaled down to 12px tiles, where letters split the tiles', () => {
    expect(readGenes(fixture('rustbreeder-preview-small.png'))?.genome).toBe('XGGWYX');
  });

  it.each([
    ['synthetic-ghywxh.png', 'GHYWXH'],
    ['synthetic-yyhgxw.png', 'YYHGXW'],
    ['synthetic-hgwxyg.png', 'HGWXYG'],
  ])('reads %s (unseen font, distractors, various sizes)', (file, genome) => {
    expect(readGenes(fixture(file))?.genome).toBe(genome);
  });

  it('ignores screens without a gene strip', () => {
    const img = fixture('synthetic-ghywxh.png');
    // Blank out the strip area.
    for (let y = 600; y < img.height; y++) for (let x = 1100; x < img.width; x++) {
      const p = (y * img.width + x) * 4;
      img.data[p] = img.data[p + 1] = img.data[p + 2] = 30;
    }
    expect(detectStrip(img)).toBeNull();
  });
});
