import { useEffect, useState } from 'react';

const PREFIX = 'rust-breeder:v1:';

export function load<T>(key: string, fallback: T, sanitize: (raw: unknown) => T | null): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return sanitize(JSON.parse(raw)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: the app still works for this session */
  }
}

/** useState that survives reloads. `sanitize` guards against old or hand-edited data. */
export function usePersistentState<T>(key: string, fallback: T, sanitize: (raw: unknown) => T | null) {
  const [value, setValue] = useState<T>(() => load(key, fallback, sanitize));
  useEffect(() => save(key, value), [key, value]);
  return [value, setValue] as const;
}
