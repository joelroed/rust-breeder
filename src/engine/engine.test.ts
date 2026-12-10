import { describe, expect, it } from 'vitest';
import { binomial, combinations, countCombinations } from './combos';
import { crossSlots, resolveOutcomes, slotVotes } from './cross';
import { DEFAULT_SCORES, countKey, describeCounts, genomeScore, isGenome, parseGenomes, toIndices } from './genes';
import { runGeneration } from './generation';
import { calculate, estimateWork, inlineRunner, type CalcSettings } from './planner';

const cross = (...g: string[]) =>
  crossSlots(g.map(toIndices)).map((t) => t.map((i) => 'GYHWX'[i]).join('/'));

const base: CalcSettings = {
  generations: 1, minPlants: 2, maxPlants: 4, repeat: true, perGeneration: 20,
  minChance: 0.25, scores: DEFAULT_SCORES, target: null, limit: 50,
};

describe('genes', () => {
  it('validates genomes', () => {
    expect(isGenome('GGYYHX')).toBe(true);
    expect(isGenome('GGYYH')).toBe(false);
    expect(isGenome('ggyyhx')).toBe(false);
    expect(isGenome('GGYYHA')).toBe(false);
  });
  it('parses messy input and removes duplicates', () => {
    expect(parseGenomes('ggyyhx\nGGYYHX, yyggxh\n g g y y h x \nnope\nGGYYHXYYGGXH')).toEqual(['GGYYHX', 'YYGGXH']);
    expect(parseGenomes('GGGYYY WWXXHH')).toEqual(['GGGYYY', 'WWXXHH']);
  });
  it('scores and counts', () => {
    expect(genomeScore('GGGYYY', DEFAULT_SCORES)).toBe(6);
    expect(genomeScore('GGHYXW', DEFAULT_SCORES)).toBe(3.5);
    expect(countKey('GGGYYY')).toBe(countKey('YGYGYG'));
    expect(countKey('GGGYYY')).not.toBe(countKey('GGYYYY'));
    expect(describeCounts('YGYGYX')).toBe('2G 3Y 1X');
  });
});

describe('cross', () => {
  it('stacks identical genes and lets red outweigh a single green', () => {
    expect(cross('GGYYHX', 'GGYYHW', 'YGXYHH')).toEqual(['G', 'G', 'Y', 'Y', 'H', 'W/X']);
  });
  it('two greens beat one red', () => {
    expect(cross('GXXXXX', 'GXXXXX', 'XXXXXX')[0]).toBe('G');
  });
  it('tied slots expand into every outcome, red beats single green', () => {
    const outs = resolveOutcomes(crossSlots(['GGYYHX', 'YYGGXH'].map(toIndices)));
    expect(outs).toHaveLength(16);
    expect(outs.every((o) => o.genome.endsWith('XX') && o.prob === 1 / 16)).toBe(true);
    expect(outs.reduce((a, o) => a + o.prob, 0)).toBeCloseTo(1);
  });
  it('votes explain every slot the same way crossSlots decides it', () => {
    const parents = ['GGYYHX', 'GGYYHW', 'YGXYHH', 'XXGGWY'].map(toIndices);
    const votes = slotVotes(parents);
    const slots = crossSlots(parents);
    votes.forEach((vs, s) => expect(vs.filter((v) => v.wins).map((v) => v.gene)).toEqual(slots[s]));
    expect(votes[0]!.map((v) => [v.gene, v.count, Math.round(v.total * 10) / 10])).toEqual([[0, 2, 1.2], [4, 1, 1], [1, 1, 0.6]]);
  });
});

describe('combinations', () => {
  it('enumerates with and without repeats', () => {
    const list = (n: number, k: number, r: boolean) => Array.from(combinations(n, k, r), (a) => a.join(''));
    expect(list(3, 2, false)).toEqual(['01', '02', '12']);
    expect(list(2, 2, true)).toEqual(['00', '01', '11']);
    expect(list(2, 3, false)).toEqual([]);
  });
  it('counts match enumeration', () => {
    for (const r of [true, false]) {
      let n = 0;
      for (let k = 2; k <= 5; k++) for (const _ of combinations(6, k, r)) n++;
      expect(countCombinations(6, 2, 5, r)).toBe(n);
    }
    expect(binomial(10, 3)).toBe(120);
  });
});

describe('generation search', () => {
  it('finds a god clone in one cross', () => {
    const { candidates } = runGeneration({
      pool: ['GGXYYY', 'GGGYYH', 'YGGHYY'], minPlants: 2, maxPlants: 4, repeat: true,
      minChance: 1, known: [], shard: 0, shards: 1,
    });
    const god = candidates.find((c) => c.genome === 'GGGYYY');
    expect(god).toBeDefined();
    expect(god!.prob).toBe(1);
  });
  it('shards cover exactly the same work as one run', () => {
    const job = { pool: ['GGXYYY', 'GGGYYH', 'YGGHYY', 'XYGGHW'], minPlants: 2, maxPlants: 5, repeat: true, minChance: 0.25, known: [] };
    const one = runGeneration({ ...job, shard: 0, shards: 1 });
    const parts = [0, 1, 2].map((s) => runGeneration({ ...job, shard: s, shards: 3 }));
    expect(parts.reduce((a, p) => a + p.checked, 0)).toBe(one.checked);
    const union = new Set(parts.flatMap((p) => p.candidates.map((c) => c.genome)));
    expect(union).toEqual(new Set(one.candidates.map((c) => c.genome)));
  });
});

describe('planner', () => {
  it('needs several generations from three good clones, via stepping stones', async () => {
    const res = await calculate(['WGGGGH', 'YHYWGG', 'YYHGHG'], { ...base, generations: 3, target: 'GGGYYY' }, inlineRunner);
    expect(res.targetReached).toBe(true);
    const top = res.results[0]!;
    expect(top.matchesTarget).toBe(true);
    expect(top.path.length).toBeGreaterThan(1);
    // Every parent in the path is either owned or bred in an earlier step.
    const available = new Set(['WGGGGH', 'YHYWGG', 'YYHGHG']);
    for (const step of top.path) {
      for (const p of step.parents) expect(available.has(p)).toBe(true);
      available.add(step.genome);
    }
  });
  it('a single generation cannot reach it', async () => {
    const res = await calculate(['WGGGGH', 'YHYWGG', 'YYHGHG'], { ...base, target: 'GGGYYY' }, inlineRunner);
    expect(res.targetReached).toBe(false);
  });
  it('ranks by score without a target', async () => {
    const res = await calculate(['GGXYYY', 'GGGYYH', 'YGGHYY'], base, inlineRunner);
    expect(res.results[0]!.record.genome).toBe('GGGYYY');
  });
  it('estimates work', () => {
    expect(estimateWork(2, { generations: 1, minPlants: 2, maxPlants: 3, repeat: true, perGeneration: 20 })).toBe(3 + 4);
  });
});
