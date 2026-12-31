// All writes to application data. Screens call these; none of them edit data directly.
import {
  byId,
  capacity,
  conflicts,
  pendingDecisionForCommitment,
  pendingDecisionForTactic,
  periodName,
  previewScenario,
  priorityChangeNeedsDecision,
  rerank,
  suggestScenarios,
  syncTacticStatuses,
  teamName,
} from "./logic";
import { createBlank, DEMO_TACTIC_TITLE } from "./seed";
import { createOwnWorkspace, getData, mutate, replaceData, resetData } from "./store";
import type {
  AppData,
  Commitment,
  CommitmentTerms,
  Decision,
  ExecutionStatus,
  ID,
  Measure,
  MessageKind,
  Objective,
  Resolution,
  Strength,
  TeamCapacity,
  WorkItem,
  WorkStatus,
} from "./types";

const uid = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
const now = () => new Date().toISOString();

function say(d: AppData, commitmentId: ID, authorId: ID | null, kind: MessageKind, body: string) {
  d.messages.push({ id: uid("msg"), commitmentId, authorId, kind, body, createdAt: now() });
}

function newDecision(d: AppData, input: Pick<Decision, "title" | "description" | "kind" | "trigger" | "ownerId" | "subject" | "expectedOutcome">): Decision {
  const decision: Decision = {
    ...input,
    id: uid("d"),
    createdAt: now(),
    decidedAt: null,
    tradeoffs: "",
    rationale: "",
    status: "In Review",
    reviewDate: null,
    chosenScenarioId: null,
    appliedChanges: [],
    capacityImpact: [],
  };
  d.decisions.push(decision);
  return decision;
}

const leadershipOwner = (d: AppData, userId: ID) => {
  const u = byId(d.users, userId);
  return u?.role === "leadership" ? u.id : (d.users.find((x) => x.role === "leadership")?.id ?? userId);
};

// ---------- Strategy ----------

export type ObjectiveInput = Omit<Objective, "id" | "orgId" | "order" | "archived"> & { id: ID | null };
export function saveObjective(input: ObjectiveInput) {
  mutate((d) => {
    const { id, ...fields } = input;
    const existing = byId(d.objectives, id);
    if (existing) Object.assign(existing, fields);
    else
      d.objectives.push({
        ...fields,
        id: uid("o"),
        orgId: d.organizations[0]?.id ?? "",
        order: Math.max(0, ...d.objectives.map((o) => o.order)) + 1,
        archived: false,
      });
  });
}
export function archiveObjective(id: ID, archived: boolean) {
  mutate((d) => {
    const o = byId(d.objectives, id);
    if (o) o.archived = archived;
  });
}
export function moveObjective(id: ID, direction: -1 | 1) {
  mutate((d) => {
    const list = d.objectives.filter((o) => !o.archived).sort((a, b) => a.order - b.order);
    const i = list.findIndex((o) => o.id === id);
    const a = list[i];
    const b = list[i + direction];
    if (!a || !b) return;
    [a.order, b.order] = [b.order, a.order];
  });
}
export function saveMeasure(input: Omit<Measure, "id"> & { id: ID | null }) {
  mutate((d) => {
    const { id, ...fields } = input;
    const existing = byId(d.measures, id);
    if (existing) Object.assign(existing, fields);
    else d.measures.push({ ...fields, id: uid("m") });
  });
}
export function addObservation(measureId: ID, value: number, note: string) {
  mutate((d) => {
    d.observations.push({ id: uid("ob"), measureId, value, note, date: now().slice(0, 10) });
  });
}
export function setRelation(objectiveId: ID, tacticId: ID, strength: Strength | null) {
  mutate((d) => {
    d.objectiveTactics = d.objectiveTactics.filter((r) => !(r.objectiveId === objectiveId && r.tacticId === tacticId));
    if (strength) d.objectiveTactics.push({ objectiveId, tacticId, strength });
  });
}
export function setTacticMeasure(tacticId: ID, measureId: ID, strength: Strength | null) {
  mutate((d) => {
    d.tacticMeasures = d.tacticMeasures.filter((r) => !(r.tacticId === tacticId && r.measureId === measureId));
    if (strength) d.tacticMeasures.push({ tacticId, measureId, strength });
  });
}

// ---------- Tactics ----------

export interface TacticInput {
  id: ID | null;
  title: string;
  description: string;
  expectedOutcome: string;
  ownerId: ID;
  targetPeriodId: ID;
  executionStatus: ExecutionStatus;
  objectives: { objectiveId: ID; strength: Strength }[];
  measureIds: ID[];
  dependsOn: ID[];
}

function writeTacticLinks(d: AppData, tacticId: ID, input: Pick<TacticInput, "objectives" | "measureIds" | "dependsOn">) {
  d.objectiveTactics = [
    ...d.objectiveTactics.filter((r) => r.tacticId !== tacticId),
    ...input.objectives.map((o) => ({ ...o, tacticId })),
  ];
  const previous = d.tacticMeasures.filter((r) => r.tacticId === tacticId);
  d.tacticMeasures = [
    ...d.tacticMeasures.filter((r) => r.tacticId !== tacticId),
    ...input.measureIds.map((measureId) => ({
      tacticId,
      measureId,
      strength: previous.find((p) => p.measureId === measureId)?.strength ?? ("secondary" as Strength),
    })),
  ];
  const oldDeps = d.dependencies.filter((x) => x.kind === "tactic" && x.fromId === tacticId);
  d.dependencies = [
    ...d.dependencies.filter((x) => !(x.kind === "tactic" && x.fromId === tacticId)),
    ...input.dependsOn.map((toId) => oldDeps.find((o) => o.toId === toId) ?? { id: uid("dep"), kind: "tactic" as const, fromId: tacticId, toId, note: "" }),
  ];
}

export function saveTactic(input: TacticInput) {
  mutate((d) => {
    const { id, objectives, measureIds, dependsOn, ...fields } = input;
    let tactic = byId(d.tactics, id);
    if (tactic) Object.assign(tactic, fields);
    else {
      tactic = {
        ...fields,
        id: uid("t"),
        rationale: "",
        rank: d.tactics.length + 1,
        proposedRank: null,
        commitmentStatus: "Draft",
      };
      d.tactics.push(tactic);
    }
    writeTacticLinks(d, tactic.id, { objectives, measureIds, dependsOn });
  });
}

export function setExecutionStatus(tacticId: ID, status: ExecutionStatus) {
  mutate((d) => {
    const t = byId(d.tactics, tacticId);
    if (t) t.executionStatus = status;
  });
}

export interface ProposalInput {
  title: string;
  description: string;
  rationale: string;
  expectedOutcome: string;
  ownerId: ID;
  periodId: ID;
  proposedRank: number;
  objectives: { objectiveId: ID; strength: Strength }[];
  teams: { teamId: ID; allocation: number; contribution: string }[];
}

/** Introducing a tactic never commits anyone: it creates proposals and a decision to settle them. */
export function proposeTactic(input: ProposalInput, authorId: ID): ID {
  let decisionId = "";
  mutate((d) => {
    const tacticId = uid("t");
    d.tactics.push({
      id: tacticId,
      title: input.title,
      description: input.description,
      expectedOutcome: input.expectedOutcome,
      rationale: input.rationale,
      ownerId: input.ownerId,
      rank: d.tactics.length + 1,
      proposedRank: input.proposedRank,
      targetPeriodId: input.periodId,
      commitmentStatus: "Proposed",
      executionStatus: "Not Started",
    });
    writeTacticLinks(d, tacticId, { objectives: input.objectives, measureIds: [], dependsOn: [] });
    const commitmentIds = input.teams.map((t) => {
      const id = uid("c");
      d.commitments.push({
        id,
        tacticId,
        teamId: t.teamId,
        contribution: t.contribution,
        allocation: t.allocation,
        periodId: input.periodId,
        deliveryWindow: periodName(d, input.periodId),
        dependencyNote: "",
        risks: "",
        status: "Proposed",
        teamResponse: "Pending",
        counter: null,
        createdAt: now(),
      });
      say(d, id, authorId, "proposal", `Proposed: ${t.allocation}% of ${teamName(d, t.teamId)} capacity in ${periodName(d, input.periodId)}. ${t.contribution}`);
      return id;
    });
    decisionId = newDecision(d, {
      title: `Introduce “${input.title}” at priority #${input.proposedRank}`,
      description: input.description,
      kind: "new_tactic",
      trigger: "New tactic proposed by leadership",
      ownerId: leadershipOwner(d, authorId),
      subject: { tacticId, proposedRank: input.proposedRank, commitmentIds },
      expectedOutcome: input.expectedOutcome,
    }).id;
    const decision = byId(d.decisions, decisionId);
    if (decision) decision.rationale = input.rationale;
  });
  return decisionId;
}

/** Returns a decision id when the reorder touches committed work, otherwise applies it and returns null. */
export function requestReorder(tacticId: ID, toRank: number, authorId: ID): ID | null {
  const data = getData();
  const tactic = byId(data.tactics, tacticId);
  if (!tactic || tactic.rank === toRank) return null;
  if (!priorityChangeNeedsDecision(data, tacticId, toRank)) {
    mutate((d) => rerank(d.tactics, tacticId, toRank));
    return null;
  }
  let decisionId = "";
  mutate((d) => {
    const t = byId(d.tactics, tacticId);
    if (!t) return;
    const existing = d.decisions.find((x) => x.status === "In Review" && x.kind === "priority_change" && x.subject.tacticId === tacticId);
    t.proposedRank = toRank;
    if (existing) {
      existing.subject.proposedRank = toRank;
      existing.title = `Move “${t.title}” from #${t.rank} to #${toRank}`;
      decisionId = existing.id;
      return;
    }
    decisionId = newDecision(d, {
      title: `Move “${t.title}” from #${t.rank} to #${toRank}`,
      description: "A change in priority that affects tactics with committed team capacity.",
      kind: "priority_change",
      trigger: "Priority change in the tactics ranking",
      ownerId: leadershipOwner(d, authorId),
      subject: { tacticId, proposedRank: toRank, commitmentIds: [] },
      expectedOutcome: "",
    }).id;
    d.scenarios.push({
      id: uid("s"),
      decisionId,
      name: "Reorder only",
      description: "Change the ranking. Team commitments and capacity stay as they are.",
      proposedById: authorId,
      resolutions: [],
    });
  });
  return decisionId;
}

// ---------- Commitments and catchball ----------

export function requestContribution(tacticId: ID, teamId: ID, allocation: number, contribution: string, periodId: ID, authorId: ID) {
  mutate((d) => {
    const id = uid("c");
    d.commitments.push({
      id,
      tacticId,
      teamId,
      contribution,
      allocation,
      periodId,
      deliveryWindow: periodName(d, periodId),
      dependencyNote: "",
      risks: "",
      status: "Proposed",
      teamResponse: "Pending",
      counter: null,
      createdAt: now(),
    });
    say(d, id, authorId, "proposal", `Proposed: ${allocation}% of ${teamName(d, teamId)} capacity in ${periodName(d, periodId)}. ${contribution}`);
    const t = byId(d.tactics, tacticId);
    if (t && t.commitmentStatus === "Draft") t.commitmentStatus = "Proposed";
    syncTacticStatuses(d);
  });
}

function ensureDecision(d: AppData, c: Commitment, authorId: ID) {
  if (pendingDecisionForCommitment(d, c.id)) return;
  const tactic = byId(d.tactics, c.tacticId);
  newDecision(d, {
    title: `${teamName(d, c.teamId)} contribution to “${tactic?.title ?? "tactic"}” needs a prioritization decision`,
    description: `${teamName(d, c.teamId)} was asked for ${c.allocation}% in ${periodName(d, c.periodId)} and has ${Math.max(0, capacity(d, c.teamId, c.periodId).remaining)}% available.`,
    kind: "commitment",
    trigger: `Prioritization decision requested by ${teamName(d, c.teamId)}`,
    ownerId: tactic?.ownerId ?? leadershipOwner(d, authorId),
    subject: { tacticId: c.tacticId, proposedRank: null, commitmentIds: [c.id] },
    expectedOutcome: "",
  });
}

/** A team's acceptance becomes a commitment only when it fits and no decision is pending. */
function settleAcceptance(d: AppData, c: Commitment) {
  c.teamResponse = "Accepted";
  c.counter = null;
  if (pendingDecisionForCommitment(d, c.id)) return;
  if (capacity(d, c.teamId, c.periodId).remaining >= c.allocation) c.status = "Committed";
  else c.status = "In Negotiation";
}

export type TeamReply =
  | { type: "accept"; note: string }
  | { type: "counter"; note: string; terms: CommitmentTerms }
  | { type: "decline"; note: string }
  | { type: "escalate"; note: string };

export function canAccept(d: AppData, commitmentId: ID): boolean {
  const c = byId(d.commitments, commitmentId);
  if (!c) return false;
  return !!pendingDecisionForCommitment(d, c.id) || capacity(d, c.teamId, c.periodId).remaining >= c.allocation;
}

export function respondToCommitment(commitmentId: ID, authorId: ID, reply: TeamReply) {
  mutate((d) => {
    const c = byId(d.commitments, commitmentId);
    if (!c) return;
    switch (reply.type) {
      case "accept":
        settleAcceptance(d, c);
        say(d, c.id, authorId, "accept", reply.note || `Accepted: ${c.allocation}% in ${c.deliveryWindow}.`);
        break;
      case "counter":
        c.counter = reply.terms;
        c.teamResponse = "Countered";
        c.status = "In Negotiation";
        say(d, c.id, authorId, "counter", `Alternative proposed: ${reply.terms.allocation}% in ${reply.terms.deliveryWindow}. ${reply.note}`.trim());
        break;
      case "decline":
        c.teamResponse = "Declined";
        c.status = "Rejected";
        c.counter = null;
        say(d, c.id, authorId, "decline", reply.note);
        break;
      case "escalate":
        c.teamResponse = "Escalated";
        c.status = "In Negotiation";
        ensureDecision(d, c, authorId);
        say(d, c.id, authorId, "escalate", reply.note || "Requested a prioritization decision.");
        break;
    }
    syncTacticStatuses(d);
  });
}

export function acceptCounter(commitmentId: ID, authorId: ID) {
  mutate((d) => {
    const c = byId(d.commitments, commitmentId);
    if (!c || !c.counter) return;
    const terms = c.counter;
    c.allocation = terms.allocation;
    c.deliveryWindow = terms.deliveryWindow;
    if (terms.contribution) c.contribution = terms.contribution;
    settleAcceptance(d, c);
    say(d, c.id, authorId, "accept", `Leadership accepted the team's alternative: ${terms.allocation}% in ${terms.deliveryWindow}.`);
    syncTacticStatuses(d);
  });
}

export function declineCounter(commitmentId: ID, authorId: ID, note: string) {
  mutate((d) => {
    const c = byId(d.commitments, commitmentId);
    if (!c) return;
    c.counter = null;
    c.teamResponse = "Pending";
    say(d, c.id, authorId, "comment", note || "Leadership asked the team to reconsider the original proposal.");
  });
}

export function addComment(commitmentId: ID, authorId: ID, body: string) {
  mutate((d) => say(d, commitmentId, authorId, "comment", body));
}

export function updateCommitmentNotes(commitmentId: ID, patch: Pick<Commitment, "risks" | "dependencyNote" | "contribution">) {
  mutate((d) => {
    const c = byId(d.commitments, commitmentId);
    if (c) Object.assign(c, patch);
  });
}

/** Committed allocations only change through a decision; open proposals can be edited directly. */
export function proposeAllocationChange(commitmentId: ID, allocation: number, reason: string, authorId: ID): ID | null {
  const current = byId(getData().commitments, commitmentId);
  if (!current || current.allocation === allocation) return null;
  if (current.status !== "Committed") {
    mutate((d) => {
      const c = byId(d.commitments, commitmentId);
      if (!c) return;
      say(d, c.id, authorId, "comment", `Changed the proposed capacity from ${c.allocation}% to ${allocation}%. ${reason}`.trim());
      c.allocation = allocation;
    });
    return null;
  }
  let decisionId = "";
  mutate((d) => {
    const c = byId(d.commitments, commitmentId);
    const tactic = byId(d.tactics, c?.tacticId);
    if (!c) return;
    decisionId = newDecision(d, {
      title: `Change ${teamName(d, c.teamId)} capacity on “${tactic?.title ?? "tactic"}” from ${c.allocation}% to ${allocation}%`,
      description: reason,
      kind: "commitment",
      trigger: `Allocation change proposed by ${byId(d.users, authorId)?.name ?? "a team"}`,
      ownerId: tactic?.ownerId ?? leadershipOwner(d, authorId),
      subject: { tacticId: c.tacticId, proposedRank: null, commitmentIds: [] },
      expectedOutcome: "",
    }).id;
    d.scenarios.push({
      id: uid("s"),
      decisionId,
      name: `Set capacity to ${allocation}%`,
      description: reason,
      proposedById: authorId,
      resolutions: [{ type: "setAllocation", commitmentId, allocation }],
    });
    say(d, c.id, authorId, "system", `Proposed changing capacity from ${c.allocation}% to ${allocation}%. Sent for decision.`);
  });
  return decisionId;
}

// ---------- Decisions ----------

export function addScenario(decisionId: ID, input: { name: string; description: string; resolutions: Resolution[] }, authorId: ID | null) {
  mutate((d) => {
    d.scenarios.push({ ...input, id: uid("s"), decisionId, proposedById: authorId });
  });
}
export function deleteScenario(id: ID) {
  mutate((d) => {
    d.scenarios = d.scenarios.filter((s) => s.id !== id);
  });
}
export function generateScenarios(decisionId: ID): number {
  let added = 0;
  mutate((d) => {
    const decision = byId(d.decisions, decisionId);
    if (!decision) return;
    const names = new Set(d.scenarios.filter((s) => s.decisionId === decisionId).map((s) => s.name));
    for (const s of suggestScenarios(d, decision)) {
      if (names.has(s.name)) continue;
      d.scenarios.push({ ...s, id: uid("s") });
      added += 1;
    }
  });
  return added;
}

export interface ApprovalInput {
  rationale: string;
  tradeoffs: string;
  expectedOutcome: string;
  reviewDate: string | null;
}

/** Applies the chosen scenario to every affected entity in one step and records what changed. */
export function approveDecision(decisionId: ID, scenarioId: ID, input: ApprovalInput): string[] {
  const at = now();
  const data = getData();
  const preview = previewScenario(data, decisionId, scenarioId, at);
  if (preview.blockers.length) return preview.blockers;
  const after = preview.after;
  const decision = byId(after.decisions, decisionId);
  const scenario = byId(after.scenarios, scenarioId);
  if (!decision || !scenario) return ["Decision not found."];
  Object.assign(decision, input);
  decision.status = scenario.resolutions.some((r) => r.type === "rejectProposal") ? "Rejected" : "Approved";
  decision.decidedAt = at;
  decision.chosenScenarioId = scenarioId;
  decision.appliedChanges = preview.changes;
  decision.capacityImpact = preview.capacityImpact;
  replaceData(after);
  return [];
}

export function rejectDecision(decisionId: ID, rationale: string, authorId: ID) {
  const scenarioId = uid("s");
  mutate((d) => {
    d.scenarios.push({
      id: scenarioId,
      decisionId,
      name: "Reject the proposal",
      description: "Do not proceed. Existing commitments stay unchanged.",
      proposedById: authorId,
      resolutions: [{ type: "rejectProposal" }],
    });
  });
  return approveDecision(decisionId, scenarioId, { rationale, tradeoffs: "", expectedOutcome: "", reviewDate: null });
}

// ---------- Operational work ----------

export function saveWorkItem(input: Omit<WorkItem, "id"> & { id: ID | null }) {
  mutate((d) => {
    const { id, ...fields } = input;
    const existing = byId(d.workItems, id);
    if (existing) Object.assign(existing, fields);
    else d.workItems.push({ ...fields, id: uid("w") });
  });
}
export function setWorkStatus(id: ID, status: WorkStatus) {
  mutate((d) => {
    const w = byId(d.workItems, id);
    if (w) w.status = status;
  });
}

// ---------- Teams and reviews ----------

export function saveTeamCapacity(input: TeamCapacity) {
  mutate((d) => {
    const existing = d.teamCapacities.find((c) => c.teamId === input.teamId && c.periodId === input.periodId);
    if (existing) Object.assign(existing, input);
    else d.teamCapacities.push(input);
  });
}
export interface TeamInput {
  name: string;
  description: string;
  leaderName: string;
  leaderTitle: string;
  operational: number;
  reserve: number;
  obligations: string;
}
/** Adds a team with its lead and a capacity baseline for every planning period. */
export function addTeam(input: TeamInput): ID {
  const teamId = uid("tm");
  mutate((d) => {
    const leaderId = uid("u");
    d.users.push({ id: leaderId, name: input.leaderName, title: input.leaderTitle, role: "team_lead", teamId });
    d.teams.push({ id: teamId, name: input.name, leaderId, description: input.description });
    for (const p of d.periods) {
      d.teamCapacities.push({ teamId, periodId: p.id, total: 100, operational: input.operational, reserve: input.reserve, obligations: input.obligations });
    }
  });
  return teamId;
}
/** Sets up the person's own, empty organization and opens it. The example stays available. */
export function startOwnOrganization(input: { organization: string; person: string; title: string }) {
  createOwnWorkspace(createBlank(input, new Date()));
}
export function updateOrganization(name: string, vision: string) {
  mutate((d) => {
    const org = d.organizations[0];
    if (org) Object.assign(org, { name, vision });
  });
}
export function addReview(notes: string, authorId: ID, periodId: ID) {
  mutate((d) => {
    d.reviews.push({ id: uid("r"), notes, authorId, periodId, date: now().slice(0, 10) });
  });
}

// ---------- Guided demonstration ----------

export const findDemo = (d: AppData) => {
  const tactic = d.tactics.find((t) => t.title === DEMO_TACTIC_TITLE);
  const decision = tactic ? d.decisions.find((x) => x.kind === "new_tactic" && x.subject.tacticId === tactic.id) : undefined;
  return { tactic, decision };
};

export function startDemo(): ID {
  const existing = findDemo(getData()).decision;
  if (existing) return existing.id;
  return proposeTactic(
    {
      title: DEMO_TACTIC_TITLE,
      description: "Use an AI assistant to resolve routine customer questions and prepare cases for agents.",
      rationale: "Support volume grew 18% last year. Automating routine answers improves response time and frees operational capacity.",
      expectedOutcome: "40% of routine support contacts resolved without an agent.",
      ownerId: "u_david",
      periodId: "p_q1_27",
      proposedRank: 3,
      objectives: [
        { objectiveId: "o1", strength: "primary" },
        { objectiveId: "o2", strength: "secondary" },
      ],
      teams: [
        { teamId: "tm_eng", allocation: 25, contribution: "Integrate the assistant with the portal, case system and identity services." },
        { teamId: "tm_cx", allocation: 15, contribution: "Design conversation flows, hand-off rules and service standards." },
        { teamId: "tm_da", allocation: 15, contribution: "Prepare knowledge data, evaluate answer quality and monitor outcomes." },
      ],
    },
    "u_elena",
  );
}

const DEMO_REPLIES: Record<string, string> = {
  tm_cx: "We can take this on with our remaining 15%. It uses all of our available capacity this quarter, so nothing else can be added.",
  tm_da: "Accepted. We have the capacity. Answer quality will depend on the customer master data work staying on schedule.",
  tm_eng:
    "We are fully committed this quarter. To take on 25% something has to move. Our alternative: defer legacy consolidation and we can give 15% now, or defer standards work as well for the full 25%. Requesting a prioritization decision.",
};

/** Plays each team's side of catchball so the demonstration can run from one seat. */
export function simulateCatchball(decisionId: ID) {
  const data = getData();
  const decision = byId(data.decisions, decisionId);
  if (!decision) return;
  const deficits = conflicts(data, decision);
  for (const id of decision.subject.commitmentIds) {
    const c = byId(getData().commitments, id);
    if (!c || c.teamResponse !== "Pending") continue;
    const leaderId = byId(data.teams, c.teamId)?.leaderId ?? "";
    const short = deficits.find((x) => x.teamId === c.teamId && x.periodId === c.periodId)?.deficit ?? 0;
    const note = DEMO_REPLIES[c.teamId] ?? "";
    respondToCommitment(id, leaderId, short > 0 ? { type: "escalate", note } : { type: "accept", note });
  }
  generateScenarios(decisionId);
}

export function resetDemo() {
  resetData();
}

export { pendingDecisionForTactic };
