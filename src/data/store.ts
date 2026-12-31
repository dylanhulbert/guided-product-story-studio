import { useSyncExternalStore } from "react";

import { byId, clone, currentPeriodId, personas } from "./logic";
import { localRepository, type Repository, type WorkspaceId } from "./repository";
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
  workspace: WorkspaceId;
}
interface State {
  ready: boolean;
  data: AppData;
  /** Name of the organization the person set up themselves, or null if they have not yet. */
  ownName: string | null;
  session: Session;
  selection: Selection | null;
}

const SESSION_KEY = "leveler-ops:session:v1";
const defaultSession: Session = { userId: "u_elena", periodId: "p_q1_27", theme: "light", workspace: "example" };

let repository: Repository = localRepository;
let state: State = { ready: false, data: createSeed(), ownName: null, session: defaultSession, selection: null };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const getData = () => state.data;
export const getSession = () => state.session;

const nameOf = (data: AppData | null) => data?.organizations[0]?.name ?? null;
const own = (data: AppData) => (state.session.workspace === "own" ? { ownName: nameOf(data) } : {});

function saveSession(session: Session) {
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore
  }
}

/** Keeps the viewing seat and period valid for the organization that is open. */
function fit(session: Session, data: AppData): Session {
  return {
    ...session,
    userId: byId(data.users, session.userId)?.id ?? personas(data)[0]?.id ?? "",
    periodId: byId(data.periods, session.periodId)?.id ?? currentPeriodId(data),
  };
}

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
  const saved = repository.load("own");
  const workspace: WorkspaceId = session.workspace === "own" && saved ? "own" : "example";
  const data = workspace === "own" && saved ? saved : (repository.load("example") ?? createSeed());
  set({ ready: true, data, ownName: nameOf(saved), session: fit({ ...session, workspace }, data) });
}

/** Every write goes through here: copy, change, save. */
export function mutate(change: (draft: AppData) => void) {
  const draft = clone(state.data);
  change(draft);
  repository.save(state.session.workspace, draft);
  set({ data: draft, ...own(draft) });
}

export function replaceData(data: AppData) {
  repository.save(state.session.workspace, data);
  set({ data, ...own(data) });
}

/** Restores the example organization. A person's own organization is never reset. */
export function resetData() {
  const seed = repository.resetExample();
  if (state.session.workspace === "example") set({ data: seed, selection: null });
}

/** Opens the example or the person's own organization. */
export function openWorkspace(workspace: WorkspaceId) {
  const data = repository.load(workspace);
  if (!data) return;
  const session = fit({ ...state.session, workspace, userId: "", periodId: "" }, data);
  saveSession(session);
  set({ data, session, selection: null });
}

/** Saves a new organization as the person's own and opens it. */
export function createOwnWorkspace(data: AppData) {
  repository.save("own", data);
  set({ ownName: nameOf(data) });
  openWorkspace("own");
}

export function setSession(patch: Partial<Session>) {
  const session = { ...state.session, ...patch };
  saveSession(session);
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
    isExample: session.workspace === "example",
  };
}
