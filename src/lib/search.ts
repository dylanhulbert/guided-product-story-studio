// URL-backed filters: each route lists its keys, and "all" (or null) clears one.
export function searchOf<K extends string>(keys: readonly K[]) {
  return (raw: Record<string, unknown>): Partial<Record<K, string>> => {
    const out: Partial<Record<K, string>> = {};
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === "string" && value) out[key] = value;
      else if (typeof value === "number") out[key] = String(value);
    }
    return out;
  };
}

export function patchSearch<T extends Partial<Record<string, string>>>(prev: T, key: keyof T, value: string | null): T {
  const next = { ...prev };
  if (value == null || value === "all") delete next[key];
  else next[key] = value as T[keyof T];
  return next;
}
