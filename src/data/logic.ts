// Pure rules of Leveler Ops. Nothing here touches storage or React, so the same
// functions preview a scenario and apply an approved decision.
import type {
  AppData,
  CapacityImpact,
  CapacitySummary,
  ChangeRecord,
  Commitment,
  Decision,
  DecisionScenario,
  ID,
  Measure,
  Resolution,
  Tactic,
} from "./types";

export const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const byId = <T extends { id: ID }>(list: T[], id: ID | null | undefined) =>
  id == null ? undefined : list.find((x) => x.id === id);

export const userName = (d: AppData, id: ID | null) => byId(d.users, id)?.name ?? "—";
export const teamName = (d: AppData, id: ID | null) => byId(d.teams, id)?.name ?? "—";
export const periodName = (d: AppData, id: ID | null) => byId(d.periods, id)?.name ?? "—";
export const tacticTitle = (d: AppData, id: ID | null) => byId(d.tactics, id)?.title ?? "—";

/** The first leadership user, then every team lead: the seats the app can be viewed from. */
export const personas = (d: AppData) => {
  const lead = d.users.find((u) => u.role === "leadership");
  return d.users.filter((u) => u.role === "team_lead" || u.id === lead?.id);
};
export const currentPeriodId = (d: AppData): ID => (d.periods.find((p) => p.state === "current") ?? d.periods[0])?.id ?? "";

export const sortedTactics = (d: AppData) => [...d.tactics].sort((a, b) => a.rank - b.rank);
export const sortedObjectives = (d: AppData, includeArchived = false) =>
  d.objectives
    .filter((o) => includeArchived || !o.archived)
    .sort((a, b) => a.order - b.order);

export function nextPeriodId(d: AppData, periodId: ID): ID | null {
  const i = d.periods.findIndex((p) => p.id === periodId);
  return d.periods[i + 1]?.id ?? null;
}

// ---------- Capacity ----------

const PENDING = ["Proposed", "In Negotiation", "Deferred"];

/** Capacity is always derived from commitments; nothing here is stored. */
export function capacity(d: AppData, teamId: ID, periodId: ID): CapacitySummary {
  const base = d.teamCapacities.find((c) => c.teamId === teamId && c.periodId === periodId);
  const total = base?.total ?? 100;
  const operational = base?.operational ?? 0;
  const reserve = base?.reserve ?? 0;
  let committed = 0;
  let proposed = 0;
  for (const c of d.commitments) {
    if (c.teamId !== teamId || c.periodId !== periodId) continue;
    if (c.status === "Committed") committed += c.allocation;
    else if (PENDING.includes(c.status)) proposed += c.allocation;
  }
  const exception = d.capacityExceptions
    .filter((e) => e.teamId === teamId && e.periodId === periodId)
    .reduce((sum, e) => sum + e.percent, 0);
  const remaining = total - operational - reserve - committed;
  const over = Math.max(0, -remaining);
  return {
    total,
    operational,
    reserve,
    committed,
    proposed,
    exception,
    remaining,
    projected: remaining - proposed,
    over,
    unresolved: Math.max(0, over - exception),
  };
}

export type CapacityLevel = "over" | "full" | "tight" | "ok";
export function capacityLevel(c: CapacitySummary): CapacityLevel {
  if (c.remaining < 0) return "over";
  if (c.remaining === 0) return "full";
  if (c.remaining <= 5 || c.projected < 0) return "tight";
  return "ok";
}

// ---------- Measures ----------

export function currentValue(d: AppData, measure: Measure): number {
  const obs = d.observations
    .filter((o) => o.measureId === measure.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  return obs.at(-1)?.value ?? measure.baseline;
}

/** Share of the baseline-to-target gap closed so far, 0 to 1. */
export function measureProgress(d: AppData, measure: Measure): number {
  const span = measure.target - measure.baseline;
  if (span === 0) return 1;
  const p = (currentValue(d, measure) - measure.baseline) / span;
  return Math.min(1, Math.max(0, p));
}

/** Activity and outcome are reported separately: finishing work never implies the measure moved. */
export function objectiveProgress(d: AppData, objectiveId: ID) {
  const measures = d.measures.filter((m) => m.objectiveId === objectiveId);
  const outcome = measures.length
    ? measures.reduce((s, m) => s + measureProgress(d, m), 0) / measures.length
    : 0;
  const tacticIds = d.objectiveTactics.filter((r) => r.objectiveId === objectiveId).map((r) => r.tacticId);
  const commitmentIds = d.commitments.filter((c) => tacticIds.includes(c.tacticId)).map((c) => c.id);
  const items = d.workItems.filter((w) => commitmentIds.includes(w.commitmentId));
  const done = items.filter((w) => w.status === "Done").length;
  return { outcome, activity: items.length ? done / items.length : 0, done, items: items.length };
}

// ---------- Ranking ----------

export function rerank(tactics: Tactic[], tacticId: ID, toRank: number) {
  const ordered = [...tactics].sort((a, b) => a.rank - b.rank);
  const from = ordered.findIndex((t) => t.id === tacticId);
  if (from < 0) return;
  const [moved] = ordered.splice(from, 1);
  if (!moved) return;
  ordered.splice(Math.min(Math.max(toRank - 1, 0), ordered.length), 0, moved);
  ordered.forEach((t, i) => {
    t.rank = i + 1;
  });
}

const hasCommitted = (d: AppData, tacticId: ID) =>
  d.commitments.some((c) => c.tacticId === tacticId && c.status === "Committed");

/** A reorder that moves any tactic with committed work needs a decision instead of a silent change. */
export function priorityChangeNeedsDecision(d: AppData, tacticId: ID, toRank: number): boolean {
  const before = new Map(d.tactics.map((t) => [t.id, t.rank]));
  const copy = clone(d.tactics);
  rerank(copy, tacticId, toRank);
  return copy.some((t) => before.get(t.id) !== t.rank && hasCommitted(d, t.id));
}

// ---------- Decisions ----------

export const pendingDecisionForCommitment = (d: AppData, commitmentId: ID) =>
  d.decisions.find((x) => x.status === "In Review" && x.subject.commitmentIds.includes(commitmentId));

export const pendingDecisionForTactic = (d: AppData, tacticId: ID) =>
  d.decisions.find((x) => x.status === "In Review" && x.subject.tacticId === tacticId);

export interface Conflict {
  teamId: ID;
  periodId: ID;
  requested: number;
  available: number;
  deficit: number;
}

/** What the decision's pending commitments ask of each team, against what that team has left. */
export function conflicts(d: AppData, decision: Decision): Conflict[] {
  const groups = new Map<string, Conflict>();
  for (const id of decision.subject.commitmentIds) {
    const c = byId(d.commitments, id);
    if (!c || c.status === "Committed" || c.status === "Rejected") continue;
    const key = `${c.teamId}|${c.periodId}`;
    const row = groups.get(key) ?? {
      teamId: c.teamId,
      periodId: c.periodId,
      requested: 0,
      available: capacity(d, c.teamId, c.periodId).remaining,
      deficit: 0,
    };
    row.requested += c.allocation;
    row.deficit = Math.max(0, row.requested - Math.max(0, row.available));
    groups.set(key, row);
  }
  return [...groups.values()];
}

/** A tactic's commitment status follows its team commitments unless it was deferred, rejected or is still a draft. */
export function syncTacticStatuses(d: AppData) {
  for (const t of d.tactics) {
    if (t.commitmentStatus === "Deferred" || t.commitmentStatus === "Rejected") continue;
    const active = d.commitments.filter((c) => c.tacticId === t.id && c.status !== "Rejected");
    if (!active.length) continue;
    if (active.every((c) => c.status === "Committed")) t.commitmentStatus = "Committed";
    else if (active.every((c) => c.status === "Proposed")) t.commitmentStatus = "Proposed";
    else t.commitmentStatus = "In Negotiation";
  }
}

const shiftDate = (iso: string, days: number) => {
  const t = new Date(`${iso}T00:00:00Z`).getTime() + days * 86400000;
  return new Date(t).toISOString().slice(0, 10);
};

function holdWork(d: AppData, commitmentId: ID, hold: boolean) {
  for (const w of d.workItems) {
    if (w.commitmentId !== commitmentId || w.status === "Done") continue;
    if (hold) w.status = "On Hold";
    w.targetDate = shiftDate(w.targetDate, 91);
  }
}

function applyResolution(d: AppData, decision: Decision, r: Resolution, at: string) {
  switch (r.type) {
    case "deferTactic": {
      const t = byId(d.tactics, r.tacticId);
      if (!t) return;
      t.commitmentStatus = "Deferred";
      t.targetPeriodId = r.toPeriodId;
      for (const c of d.commitments) {
        if (c.tacticId !== r.tacticId || c.status === "Rejected" || c.periodId === r.toPeriodId) continue;
        c.status = "Deferred";
        c.periodId = r.toPeriodId;
        c.deliveryWindow = periodName(d, r.toPeriodId);
        holdWork(d, c.id, true);
      }
      return;
    }
    case "setAllocation": {
      const c = byId(d.commitments, r.commitmentId);
      if (c) c.allocation = r.allocation;
      return;
    }
    case "moveCommitment": {
      const c = byId(d.commitments, r.commitmentId);
      if (!c) return;
      c.periodId = r.toPeriodId;
      c.deliveryWindow = periodName(d, r.toPeriodId);
      holdWork(d, c.id, false);
      return;
    }
    case "changeTeam": {
      const c = byId(d.commitments, r.commitmentId);
      if (!c) return;
      c.teamId = r.toTeamId;
      // A reassigned team has not agreed to anything yet.
      c.status = "Proposed";
      c.teamResponse = "Pending";
      d.messages.push({
        id: `msg_${decision.id}_${c.id}`,
        commitmentId: c.id,
        authorId: decision.ownerId,
        kind: "proposal",
        createdAt: at,
        body: `Reassigned to ${teamName(d, r.toTeamId)} by decision “${decision.title}”. Awaiting the team's response.`,
      });
      return;
    }
    case "capacityException":
      d.capacityExceptions.push({
        id: `ex_${decision.id}_${r.teamId}`,
        teamId: r.teamId,
        periodId: r.periodId,
        percent: r.percent,
        decisionId: decision.id,
        note: r.note,
      });
      return;
    case "deferProposal":
    case "rejectProposal":
      return;
  }
}

/** Returns the data as it would be after approving the scenario. Never mutates its input. */
export function applyScenario(source: AppData, decisionId: ID, scenarioId: ID, at: string): AppData {
  const d = clone(source);
  const decision = byId(d.decisions, decisionId);
  const scenario = byId(d.scenarios, scenarioId);
  if (!decision || !scenario) return d;
  const subjectTactic = byId(d.tactics, decision.subject.tacticId);
  const subject = decision.subject.commitmentIds
    .map((id) => byId(d.commitments, id))
    .filter((c): c is Commitment => !!c && c.status !== "Rejected");
  const rejects = scenario.resolutions.some((r) => r.type === "rejectProposal");
  const defer = scenario.resolutions.find((r) => r.type === "deferProposal");

  if (rejects) {
    subject.forEach((c) => (c.status = "Rejected"));
    if (subjectTactic) subjectTactic.proposedRank = null;
    if (decision.kind === "new_tactic" && subjectTactic) subjectTactic.commitmentStatus = "Rejected";
  } else if (defer && defer.type === "deferProposal") {
    for (const c of subject) {
      c.status = "Deferred";
      c.periodId = defer.toPeriodId;
      c.deliveryWindow = periodName(d, defer.toPeriodId);
    }
    if (decision.kind === "new_tactic" && subjectTactic) {
      subjectTactic.commitmentStatus = "Deferred";
      subjectTactic.targetPeriodId = defer.toPeriodId;
      subjectTactic.proposedRank = null;
    }
  } else {
    for (const c of subject) {
      c.status = "Committed";
      c.teamResponse = "Accepted";
      c.counter = null;
    }
    if (subjectTactic) {
      if (decision.subject.proposedRank != null) {
        rerank(d.tactics, subjectTactic.id, decision.subject.proposedRank);
        subjectTactic.proposedRank = null;
      }
      if (subject.length) subjectTactic.commitmentStatus = "Committed";
    }
  }

  for (const r of scenario.resolutions) applyResolution(d, decision, r, at);

  syncTacticStatuses(d);

  // Newly committed work gets a first operational item so it shows up in team plans.
  for (const c of d.commitments) {
    if (c.status !== "Committed" || d.workItems.some((w) => w.commitmentId === c.id)) continue;
    const period = byId(d.periods, c.periodId);
    d.workItems.push({
      id: `w_${c.id}`,
      commitmentId: c.id,
      title: `Plan and start: ${tacticTitle(d, c.tacticId)} (${teamName(d, c.teamId)})`,
      description: c.contribution,
      owner: userName(d, byId(d.teams, c.teamId)?.leaderId ?? null),
      targetDate: period ? shiftDate(period.start, 21) : at.slice(0, 10),
      status: "Backlog",
      deliverable: "Agreed delivery plan with milestones",
    });
  }
  return d;
}

export function diff(before: AppData, after: AppData) {
  const changes: ChangeRecord[] = [];
  const push = (entity: ChangeRecord["entity"], entityId: ID, label: string, field: string, from: string, to: string) => {
    if (from !== to) changes.push({ entity, entityId, label, field, from, to });
  };
  for (const a of after.tactics) {
    const b = byId(before.tactics, a.id);
    if (!b) continue;
    const fromRank = b.proposedRank != null ? `Proposed #${b.proposedRank}` : `#${b.rank}`;
    const toRank = a.proposedRank != null ? `Proposed #${a.proposedRank}` : `#${a.rank}`;
    if (b.rank !== a.rank || b.proposedRank !== a.proposedRank) push("ranking", a.id, a.title, "Priority", fromRank, toRank);
    push("tactic", a.id, a.title, "Commitment status", b.commitmentStatus, a.commitmentStatus);
    push("tactic", a.id, a.title, "Target period", periodName(before, b.targetPeriodId), periodName(after, a.targetPeriodId));
  }
  for (const a of after.commitments) {
    const b = byId(before.commitments, a.id);
    if (!b) continue;
    const label = `${teamName(before, b.teamId)} → ${tacticTitle(after, a.tacticId)}`;
    push("commitment", a.id, label, "Team", teamName(before, b.teamId), teamName(after, a.teamId));
    push("commitment", a.id, label, "Capacity", `${b.allocation}%`, `${a.allocation}%`);
    push("commitment", a.id, label, "Status", b.status, a.status);
    push("commitment", a.id, label, "Period", periodName(before, b.periodId), periodName(after, a.periodId));
  }
  for (const a of after.workItems) {
    const b = byId(before.workItems, a.id);
    if (!b) {
      push("work", a.id, a.title, "Work item", "—", `Created (${a.status})`);
      continue;
    }
    push("work", a.id, a.title, "Status", b.status, a.status);
    push("work", a.id, a.title, "Target date", b.targetDate, a.targetDate);
  }

  const capacityImpact: CapacityImpact[] = [];
  for (const team of after.teams) {
    for (const period of after.periods) {
      const b = capacity(before, team.id, period.id);
      const a = capacity(after, team.id, period.id);
      if (b.committed !== a.committed || b.proposed !== a.proposed || b.exception !== a.exception) {
        capacityImpact.push({ teamId: team.id, periodId: period.id, before: b, after: a });
      }
    }
  }
  return { changes, capacityImpact };
}

export interface ScenarioPreview {
  after: AppData;
  changes: ChangeRecord[];
  capacityImpact: CapacityImpact[];
  blockers: string[];
  affectedTacticIds: ID[];
  affectedTeamIds: ID[];
  affectedObjectiveIds: ID[];
}

export function previewScenario(d: AppData, decisionId: ID, scenarioId: ID, at = "2027-01-01T00:00:00.000Z"): ScenarioPreview {
  const after = applyScenario(d, decisionId, scenarioId, at);
  const { changes, capacityImpact } = diff(d, after);
  const decision = byId(d.decisions, decisionId);
  const scenario = byId(d.scenarios, scenarioId);
  const blockers: string[] = [];
  const closes = scenario?.resolutions.some((r) => r.type === "rejectProposal" || r.type === "deferProposal") ?? false;

  // Catchball first: leadership cannot commit a team that has not answered.
  if (decision && !closes) {
    for (const id of decision.subject.commitmentIds) {
      const c = byId(d.commitments, id);
      if (!c) continue;
      if (c.teamResponse === "Pending") blockers.push(`${teamName(d, c.teamId)} has not responded to the proposed commitment.`);
      if (c.teamResponse === "Countered") blockers.push(`${teamName(d, c.teamId)} proposed an alternative that has not been resolved.`);
    }
  }
  // The central rule: more committed work must fit, or be covered by a documented exception.
  for (const impact of capacityImpact) {
    if (impact.after.committed > impact.before.committed && impact.after.unresolved > 0) {
      blockers.push(
        `${teamName(d, impact.teamId)} would be ${impact.after.unresolved}% over capacity in ${periodName(d, impact.periodId)}.`,
      );
    }
  }

  const tacticIds = new Set<ID>();
  const teamIds = new Set<ID>();
  if (decision?.subject.tacticId) tacticIds.add(decision.subject.tacticId);
  for (const c of changes) {
    if (c.entity === "tactic") tacticIds.add(c.entityId);
    if (c.entity === "commitment") {
      const com = byId(after.commitments, c.entityId);
      const prev = byId(d.commitments, c.entityId);
      if (com) {
        tacticIds.add(com.tacticId);
        teamIds.add(com.teamId);
      }
      if (prev) teamIds.add(prev.teamId);
    }
  }
  capacityImpact.forEach((i) => teamIds.add(i.teamId));
  const objectiveIds = new Set(
    d.objectiveTactics.filter((r) => tacticIds.has(r.tacticId)).map((r) => r.objectiveId),
  );
  return {
    after,
    changes,
    capacityImpact,
    blockers,
    affectedTacticIds: [...tacticIds],
    affectedTeamIds: [...teamIds],
    affectedObjectiveIds: [...objectiveIds],
  };
}

/** Options the system can offer without anyone having to invent them. */
export function suggestScenarios(d: AppData, decision: Decision): Omit<DecisionScenario, "id">[] {
  const base = { decisionId: decision.id, proposedById: null };
  const deficits = conflicts(d, decision).filter((c) => c.deficit > 0);
  if (!deficits.length) return [];
  const subjectTactic = byId(d.tactics, decision.subject.tacticId);
  const threshold = decision.subject.proposedRank ?? subjectTactic?.rank ?? 0;
  const out: Omit<DecisionScenario, "id">[] = [];
  const firstPeriod = deficits[0]?.periodId ?? "";
  const next = nextPeriodId(d, firstPeriod);

  const candidates = (teamId: ID, periodId: ID) =>
    d.commitments
      .filter((c) => c.teamId === teamId && c.periodId === periodId && c.status === "Committed" && c.tacticId !== decision.subject.tacticId)
      .map((c) => ({ c, rank: byId(d.tactics, c.tacticId)?.rank ?? 0 }))
      .filter((x) => x.rank > threshold)
      .sort((a, b) => b.rank - a.rank);

  if (next) {
    // A: free the full amount by deferring the lowest-priority work.
    const deferIds = new Set<ID>();
    let covered = true;
    for (const def of deficits) {
      let freed = 0;
      for (const { c } of candidates(def.teamId, def.periodId)) {
        if (freed >= def.deficit) break;
        deferIds.add(c.tacticId);
        freed += c.allocation;
      }
      if (freed < def.deficit) covered = false;
    }
    if (covered && deferIds.size) {
      const names = [...deferIds].map((id) => tacticTitle(d, id));
      out.push({
        ...base,
        name: "Defer lower-priority work",
        description: `Keep the full scope. Defer ${names.join(" and ")} to ${periodName(d, next)}.`,
        resolutions: [...deferIds].map((tacticId) => ({ type: "deferTactic", tacticId, toPeriodId: next })),
      });
    }

    // B: defer one tactic and shrink the request to what that frees.
    const resolutions: Resolution[] = [];
    const parts: string[] = [];
    for (const def of deficits) {
      const best = [...candidates(def.teamId, def.periodId)].sort((a, b) => b.c.allocation - a.c.allocation)[0];
      const freed = best?.c.allocation ?? 0;
      const fit = Math.min(def.requested, Math.max(0, def.available) + freed);
      const own = decision.subject.commitmentIds
        .map((id) => byId(d.commitments, id))
        .filter((c) => c && c.teamId === def.teamId && c.periodId === def.periodId);
      const target = own[0];
      if (own.length !== 1 || !target || fit <= 0 || fit === def.requested) continue;
      if (best) {
        resolutions.push({ type: "deferTactic", tacticId: best.c.tacticId, toPeriodId: next });
        parts.push(`defer ${tacticTitle(d, best.c.tacticId)}`);
      }
      resolutions.push({ type: "setAllocation", commitmentId: target.id, allocation: fit });
      parts.push(`reduce the ${teamName(d, def.teamId)} contribution to ${fit}%`);
    }
    if (resolutions.length) {
      const text = parts.join(", ");
      out.push({
        ...base,
        name: "Reduce scope to fit",
        description: `${text.charAt(0).toUpperCase()}${text.slice(1)}.`,
        resolutions,
      });
    }

    out.push({
      ...base,
      name: `Defer to ${periodName(d, next)}`,
      description: "Change nothing this period. Revisit the proposal when planning the next one.",
      resolutions: [{ type: "deferProposal", toPeriodId: next }],
    });
  }

  out.push({
    ...base,
    name: "Approve a capacity exception",
    description: "Proceed at full scope and knowingly overcommit. The exception stays on record against each team.",
    resolutions: deficits.map((def) => ({
      type: "capacityException",
      teamId: def.teamId,
      periodId: def.periodId,
      percent: def.deficit,
      note: `Accepted overcommitment for “${decision.title}”.`,
    })),
  });
  return out;
}

export function describeResolution(d: AppData, r: Resolution): string {
  switch (r.type) {
    case "deferTactic":
      return `Defer “${tacticTitle(d, r.tacticId)}” to ${periodName(d, r.toPeriodId)}`;
    case "setAllocation": {
      const c = byId(d.commitments, r.commitmentId);
      return `Set ${teamName(d, c?.teamId ?? null)} capacity on “${tacticTitle(d, c?.tacticId ?? null)}” to ${r.allocation}%`;
    }
    case "moveCommitment": {
      const c = byId(d.commitments, r.commitmentId);
      return `Move ${teamName(d, c?.teamId ?? null)} commitment on “${tacticTitle(d, c?.tacticId ?? null)}” to ${periodName(d, r.toPeriodId)}`;
    }
    case "changeTeam": {
      const c = byId(d.commitments, r.commitmentId);
      return `Reassign “${tacticTitle(d, c?.tacticId ?? null)}” contribution from ${teamName(d, c?.teamId ?? null)} to ${teamName(d, r.toTeamId)}`;
    }
    case "capacityException":
      return `Capacity exception: ${teamName(d, r.teamId)} +${r.percent}% in ${periodName(d, r.periodId)}`;
    case "deferProposal":
      return `Defer the proposal to ${periodName(d, r.toPeriodId)}`;
    case "rejectProposal":
      return "Reject the proposal";
  }
}
