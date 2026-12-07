import { describe, expect, it } from 'vitest';
import type { Img } from './image';
import { findSelectedSlot, readStackCount } from './stack';
import { fixture, scaled, withCount } from './testImages';

/** Gene tile pitch in the 1080p capture these come from. */
const PITCH = 27;
const base = fixture('game-inventory.png');

function countOf(img: Img, pitch = PITCH) {
  const slot = findSelectedSlot(img, pitch);
  expect(slot).not.toBeNull();
  return readStackCount(img, slot!, pitch);
}

describe('stack count', () => {
  it('finds the selected slot among the others, and reads its count in a real capture', () => {
    expect(findSelectedSlot(base, PITCH)).toMatchObject({ x: expect.closeTo(101, -1), w: expect.closeTo(90, -1) });
    expect(countOf(base)).toBe(2);
  });

  it.each([
    ['x7.png', 7],
    ['x9.png', 9],
    ['x13.png', 13],
    ['x48.png', 48],
    ['x56.png', 56],
    ['x100.png', 100],
  ])('reads %s', (mask, n) => {
    expect(countOf(withCount(base, mask))).toBe(n);
  });

  it('counts a slot without a number as one', () => {
    expect(countOf(withCount(base, null))).toBe(1);
  });

  it.each([0.667, 0.75, 1.333])('works at other resolutions and UI scales (x%s)', (k) => {
    expect(countOf(scaled(base, k), PITCH * k)).toBe(2);
    expect(countOf(scaled(withCount(base, 'x48.png'), k), PITCH * k)).toBe(48);
  });

  it('finds no slot when nothing is selected', () => {
    expect(findSelectedSlot(fixture('game-red-berry-clone.png'), PITCH)).toBeNull();
  });
});
