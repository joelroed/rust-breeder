import { describe, expect, it } from 'vitest';
import { detectStrip, type Strip } from './detect';
import type { Img } from './image';
import { readGenes } from './read';
import { readPlant, stripPitch, titleArea } from './title';
import { fixture, scaled, withTitle } from './testImages';

const base = fixture('game-red-berry-clone.png');

function plantOf(img: Img) {
  const strip = detectStrip(img) as Strip;
  expect(strip).not.toBeNull();
  return readPlant(img, titleArea(strip), stripPitch(strip));
}

describe('item name', () => {
  it('reads genes and plant from a real in-game capture', () => {
    expect(readGenes(base)?.genome).toBe('GHGGYH');
    expect(plantOf(base)).toEqual({ found: true, plant: 'red-berry' });
  });

  it.each([
    ['hemp_seed.png', 'hemp'],
    ['yellow_berry_clone.png', 'yellow-berry'],
    ['white_berry_seed.png', 'white-berry'],
    ['black_berry_clone.png', 'black-berry'],
    ['pumpkin_seed.png', 'pumpkin'],
  ])('tells %s apart from the other plants', (mask, plant) => {
    expect(plantOf(withTitle(base, mask)).plant).toBe(plant);
  });

  it.each([0.6, 0.75, 1.4])('works at other resolutions and UI scales (x%s)', (k) => {
    expect(plantOf(scaled(base, k)).plant).toBe('red-berry');
    expect(plantOf(scaled(withTitle(base, 'hemp_seed.png'), k)).plant).toBe('hemp');
  });

  it('works on a bright backdrop', () => {
    const img = withTitle(base, 'white_berry_seed.png');
    for (let i = 0; i < img.width * 58 * 4; i++) if (i % 4 < 3 && (img.data[i] as number) < 200) img.data[i] = (img.data[i] as number) + 100;
    expect(plantOf(img).plant).toBe('white-berry');
  });

  it('does not guess a plant for a name it does not know', () => {
    expect(plantOf(withTitle(base, 'wooden_box.png'))).toEqual({ found: true, plant: null });
  });

  it('reports no name when there is none above the genes', () => {
    const img = { ...base, data: Uint8ClampedArray.from(base.data) };
    for (let i = 0; i < img.width * 55 * 4; i++) if (i % 4 < 3) img.data[i] = 50;
    expect(plantOf(img)).toEqual({ found: false, plant: null });
  });
});
