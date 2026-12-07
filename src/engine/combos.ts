/**
 * Enumerate k-combinations of indices 0..n-1 in lexicographic order.
 * With `repeat`, an index may appear more than once (multiset), which models
 * planting several clones of the same plant.
 *
 * The yielded array is reused between iterations: copy it if you keep it.
 */
export function* combinations(n: number, k: number, repeat: boolean): Generator<number[]> {
  if (k <= 0 || n <= 0) return;
  if (!repeat && k > n) return;
  const a = repeat ? new Array<number>(k).fill(0) : Array.from({ length: k }, (_, i) => i);
  while (true) {
    yield a;
    let i = k - 1;
    if (repeat) {
      while (i >= 0 && a[i] === n - 1) i--;
      if (i < 0) return;
      const v = (a[i] as number) + 1;
      for (let j = i; j < k; j++) a[j] = v;
    } else {
      while (i >= 0 && a[i] === n - k + i) i--;
      if (i < 0) return;
      a[i] = (a[i] as number) + 1;
      for (let j = i + 1; j < k; j++) a[j] = (a[j - 1] as number) + 1;
    }
  }
}

export function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/** Total combinations for sizes minK..maxK. */
export function countCombinations(n: number, minK: number, maxK: number, repeat: boolean): number {
  let total = 0;
  for (let k = minK; k <= maxK; k++) total += repeat ? binomial(n + k - 1, k) : binomial(n, k);
  return total;
}
