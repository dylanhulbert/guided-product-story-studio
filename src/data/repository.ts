// Data access boundary. The app only talks to a Repository, so swapping browser
// storage for a database means writing another implementation of this interface.
import { createSeed, DATA_VERSION } from "./seed";
import type { AppData } from "./types";

export interface Repository {
  load(): AppData;
  save(data: AppData): void;
  reset(): AppData;
}

const KEY = "leveler-ops:data:v1";

export const localRepository: Repository = {
  load() {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppData;
        if (parsed.version === DATA_VERSION) return parsed;
      }
    } catch {
      // Unreadable storage falls back to the sample organization.
    }
    return createSeed();
  },
  save(data) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      // Storage can be full or blocked; the session keeps working in memory.
    }
  },
  reset() {
    const seed = createSeed();
    this.save(seed);
    return seed;
  },
};
