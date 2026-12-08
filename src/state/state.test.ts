import { describe, expect, it } from 'vitest';
import { generationsOf, neededLater, nextStep, pathCost, seedsFor, shortfalls } from '../engine/plan';
import type { PlantRecord } from '../engine/planner';
import { clonesToHash, libraryFrom, linkFromHash, newList, selectPlant, sanitizeLibrary, sanitizePlan, type CloneList, type Library } from './model';

const step = (genome: string, parents: string[], prob = 0.5, gen = 1): PlantRecord => ({ genome, gen, prob, parents });

describe('seed planning', () => {
  it('counts seeds for 95% confidence', () => {
    expect(seedsFor(1)).toBe(1);
    expect(seedsFor(0.5)).toBe(5);
    expect(seedsFor(0.25)).toBe(11);
    expect(seedsFor(0.125)).toBe(23);
  });

  // GGYYHX bred from 2x A + B, then used twice next to B to make the goal.
  const path = [step('GGYYHX', ['AAAAAA', 'AAAAAA', 'BBBBBB']), step('GGGYYY', ['GGYYHX', 'GGYYHX', 'BBBBBB'], 0.25, 2)];

  it('finds owned clones without enough copies', () => {
    expect(shortfalls(path, new Map([['AAAAAA', 1], ['BBBBBB', 1]]))).toEqual([{ genome: 'AAAAAA', need: 2, have: 1 }]);
    expect(shortfalls(path, new Map([['AAAAAA', 2], ['BBBBBB', 1]]))).toEqual([]);
  });
  it('counts copies of a bred clone that later steps need', () => {
    expect(neededLater(path, 0)).toBe(2);
    expect(neededLater(path, 1)).toBe(0);
  });
  it('finds the next step whose inputs are ready', () => {
    expect(nextStep(path, new Set())).toBe(0);
    expect(nextStep(path, new Set([0]))).toBe(1);
    expect(nextStep(path, new Set([0, 1]))).toBe(-1);
  });
});

describe('clones per plant', () => {
  it('keeps clones from before plant types under Other plant', () => {
    const lib = libraryFrom([{ genome: 'GGYYHX', enabled: true, source: 'typed', added: 1 }]);
    expect(lib.lists).toHaveLength(1);
    expect(lib.lists[0]!.clones[0]!.genome).toBe('GGYYHX');
    expect(lib.lists[0]!.plant).toBe('other');
    expect(lib.active).toBe(lib.lists[0]!.id);
  });
  it('merges old saved lists of the same plant into one', () => {
    const c = (genome: string, count?: number) => ({ genome, enabled: true, source: 'typed', added: 1, count });
    const plan = { genome: 'GGGYYY', path: [step('GGGYYY', ['GGYYHX', 'GGYYHX'])], done: [], pinned: 1 };
    const lib = sanitizeLibrary({
      active: 'b',
      lists: [
        { id: 'a', name: 'Main', plant: 'hemp', clones: [c('GGYYHX'), c('YYGGXH', 2)] },
        { id: 'b', name: 'Wipe 2', plant: 'hemp', clones: [c('YYGGXH', 3), c('HHGGYY')], plan },
        { id: 'c', name: 'Berries', plant: 'red-berry', clones: [c('GGGGGG')] },
      ],
    })!;
    expect(lib.lists.map((l) => [l.id, l.plant, l.clones.map((x) => x.genome + 'x' + (x.count ?? 1)).join()])).toEqual([
      ['a', 'hemp', 'GGYYHXx1,YYGGXHx3,HHGGYYx1'],
      ['c', 'red-berry', 'GGGGGGx1'],
    ]);
    expect(lib.lists[0]!.plan?.genome).toBe('GGGYYY');
    expect(lib.active).toBe('a');
  });
  it('repairs bad stored data', () => {
    expect(sanitizeLibrary({ lists: [] })).toBeNull();
    const lib = sanitizeLibrary({ active: 'nope', lists: [{ id: 'a', name: '', plant: 'tomato', clones: [{ genome: 'bad' }, { genome: 'GGYYHX', count: 4 }] }] })!;
    expect(lib.active).toBe('a');
    expect(lib.lists[0]!.plant).toBe('other');
    expect(lib.lists[0]!.clones).toHaveLength(1);
    expect(lib.lists[0]!.clones[0]!.count).toBe(4);
  });
  it('drops a plan with a broken path', () => {
    expect(sanitizePlan({ genome: 'GGGYYY', path: [{ genome: 'GGGYYY', gen: 1, prob: 2, parents: [] }], done: [] })).toBeUndefined();
    expect(sanitizePlan({ genome: 'GGGYYY', path: [step('GGGYYY', ['GGYYHX', 'GGYYHX'])], done: [0, 5] })?.done).toEqual([0]);
  });
  it('round-trips share links with a plant type', () => {
    expect(linkFromHash(clonesToHash(['GGYYHX', 'YYGGXH'], 'hemp'))).toEqual({ genomes: ['GGYYHX', 'YYGGXH'], plant: 'hemp' });
    expect(linkFromHash('#clones=GGYYHX')).toEqual({ genomes: ['GGYYHX'], plant: null });
    expect(linkFromHash('#clones=GGYYHX&plant=tomato').plant).toBeNull();
  });
});

describe('selectPlant', () => {
  const lib = (lists: CloneList[], active = lists[0]!.id): Library => ({ active, lists });
  const hemp = { ...newList('hemp'), id: 'h' };
  const berry = { ...newList('red-berry'), id: 'r' };

  it('stays on the plant already shown', () => {
    const l = lib([hemp, berry]);
    expect(selectPlant(l, 'hemp', 'x')).toEqual({ lib: l, listId: 'h', created: false });
  });

  it("switches to a plant's existing clones", () => {
    const r = selectPlant(lib([hemp, berry]), 'red-berry', 'x');
    expect(r).toMatchObject({ listId: 'r', created: false });
    expect(r.lib.active).toBe('r');
  });

  it('starts a plant the first time, with the given id', () => {
    const r = selectPlant(lib([hemp]), 'blue-berry', 'x');
    expect(r).toMatchObject({ listId: 'x', created: true });
    expect(r.lib.active).toBe('x');
    expect(r.lib.lists.map((l) => l.plant)).toEqual(['hemp', 'blue-berry']);
  });
});

describe('generations', () => {
  it('puts plantings that only need clones you own in generation 1, and the rest after what they need', () => {
    // A and B only use owned clones; C needs A and B; D needs C.
    const path = [step('AAAAAA', ['XXXXXX', 'YYYYYY']), step('BBBBBB', ['XXXXXX', 'GGGGGG']), step('CCCCCC', ['AAAAAA', 'BBBBBB'], 0.25), step('DDDDDD', ['CCCCCC', 'XXXXXX'])];
    expect(generationsOf(path)).toEqual([1, 1, 2, 3]);
    expect(pathCost(path)).toEqual({ generations: 3, seeds: 5 + 5 + 11 + 5 });
  });
});
