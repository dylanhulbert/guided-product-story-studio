import { useSyncExternalStore } from "react";

import { clone } from "./logic";
import { localRepository, type Repository } from "./repository";
import { createSeed } from "./seed";
import type { AppData, ID } from "./types";

export type SelectionType = "objective" | "tactic" | "measure" | "team" | "commitment" | "work";
export interface Selection {
  type: SelectionType;
  id: ID;
}
export interface Session {
  userId: ID;
  periodId: ID;
  theme: "light" | "dark";
}
interface State {
  ready: boolean;
  data: AppData;
  session: Session;
  selection: Selection | null;
}

const SESSION_KEY = "leveler-ops:session:v1";
const defaultSession: Session = { userId: "u_elena", periodId: "p_q1_27", theme: "light" };

let repository: Repository = localRepository;
let state: State = { ready: false, data: createSeed(), session: defaultSession, selection: null };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const getData = () => state.data;
export const getSession = () => state.session;

/** Loads saved state in the browser. Runs once after the first render. */
export function hydrate() {
  if (state.ready) return;
  let session = defaultSession;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (raw) session = { ...defaultSession, ...(JSON.parse(raw) as Partial<Session>) };
  } catch {
    // keep defaults
  }
  set({ ready: true, data: repository.load(), session });
}

/** Every write goes through here: copy, change, save. */
export function mutate(change: (draft: AppData) => void) {
  const draft = clone(state.data);
  change(draft);
  repository.save(draft);
  set({ data: draft });
}

export function replaceData(data: AppData) {
  repository.save(data);
  set({ data });
}

export function resetData() {
  set({ data: repository.reset(), selection: null });
}

export function setSession(patch: Partial<Session>) {
  const session = { ...state.session, ...patch };
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
  set({ session });
}

export const select = (selection: Selection | null) => set({ selection });

export function setRepository(next: Repository) {
  repository = next;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => state;

export function useStore() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
export const useData = () => useStore().data;

export function useCurrentUser() {
  const { data, session } = useStore();
  const user = data.users.find((u) => u.id === session.userId) ?? data.users[0];
  return {
    user,
    isLeadership: user?.role === "leadership",
    teamId: user?.teamId ?? null,
    periodId: session.periodId,
  };
}
