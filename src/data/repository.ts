// Data access boundary. The app only talks to a Repository, so swapping browser
// storage for a database means writing another implementation of this interface.
import { createSeed, DATA_VERSION } from "./seed";
import type { AppData } from "./types";

/** "example" is the sample organization; "own" is the organization a person sets up themselves. */
export type WorkspaceId = "example" | "own";

export interface Repository {
  /** The example always loads (from its starting state if never changed); "own" is null until created. */
  load(workspace: WorkspaceId): AppData | null;
  save(workspace: WorkspaceId, data: AppData): void;
  /** Restores the example organization to its starting state. */
  resetExample(): AppData;
}

const key = (workspace: WorkspaceId) => `leveler-ops:data:v${DATA_VERSION}:${workspace}`;

export const localRepository: Repository = {
  load(workspace) {
    try {
      const raw = window.localStorage.getItem(key(workspace));
      if (raw) {
        const parsed = JSON.parse(raw) as AppData;
        if (parsed.version === DATA_VERSION) return parsed;
      }
    } catch {
      // Unreadable storage falls back to the starting state.
    }
    return workspace === "example" ? createSeed() : null;
  },
  save(workspace, data) {
    try {
      window.localStorage.setItem(key(workspace), JSON.stringify(data));
    } catch {
      // Storage can be full or blocked; the session keeps working in memory.
    }
  },
  resetExample() {
    const seed = createSeed();
    this.save("example", seed);
    return seed;
  },
};
