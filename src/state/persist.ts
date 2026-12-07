import { useEffect, useState } from 'react';

const PREFIX = 'rust-breeder:v1:';

type Fallback<T> = T | (() => T);
const resolve = <T,>(f: Fallback<T>): T => (typeof f === 'function' ? (f as () => T)() : f);

export function load<T>(key: string, fallback: Fallback<T>, sanitize: (raw: unknown) => T | null): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return resolve(fallback);
    return sanitize(JSON.parse(raw)) ?? resolve(fallback);
  } catch {
    return resolve(fallback);
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: the app still works for this session */
  }
}

/** useState that survives reloads. `sanitize` guards against old or hand-edited data. `fallback` may be a function, called only when nothing valid is stored. */
export function usePersistentState<T>(key: string, fallback: Fallback<T>, sanitize: (raw: unknown) => T | null) {
  const [value, setValue] = useState<T>(() => load(key, fallback, sanitize));
  useEffect(() => save(key, value), [key, value]);
  return [value, setValue] as const;
}
