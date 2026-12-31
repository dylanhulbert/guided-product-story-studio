import { beforeEach, describe, expect, it } from "vitest";

import {
  approveDecision,
  generateScenarios,
  proposeAllocationChange,
  requestReorder,
  respondToCommitment,
  addTeam,
  simulateCatchball,
  startDemo,
  startOwnOrganization,
} from "@/data/actions";
import { byId, capacity, conflicts, objectiveProgress, previewScenario, sortedTactics } from "@/data/logic";
import { createSeed } from "@/data/seed";
import { getData, getSession, openWorkspace, replaceData } from "@/data/store";

const Q1 = "p_q1_27";
const titles = () => sortedTactics(getData()).map((t) => t.title);

beforeEach(() => {
  openWorkspace("example");
  replaceData(createSeed());
});

describe("capacity", () => {
  it("is derived from commitments: Engineering is fully committed, Data & Analytics has room", () => {
    const d = getData();
    expect(capacity(d, "tm_eng", Q1)).toMatchObject({ committed: 50, remaining: 0 });
    expect(capacity(d, "tm_da", Q1).remaining).toBe(20);
  });

  it("shows committed and proposed allocations separately", () => {
    expect(capacity(getData(), "tm_ops", Q1)).toMatchObject({ committed: 30, proposed: 10, remaining: 5, projected: -5 });
  });
});

describe("introducing a new tactic", () => {
  it("creates a proposal and leaves commitments, ranking and capacity untouched", () => {
    const before = titles();
    const decisionId = startDemo();
    const d = getData();
    const decision = byId(d.decisions, decisionId);
    expect(decision?.status).toBe("In Review");
    expect(titles().slice(0, 8)).toEqual(before);
    expect(capacity(d, "tm_eng", Q1).committed).toBe(50);
    expect(decision && conflicts(d, decision).find((c) => c.teamId === "tm_eng")?.deficit).toBe(25);
  });

  it("cannot be approved before the teams have responded", () => {
    const decisionId = startDemo();
    generateScenarios(decisionId);
    const scenario = getData().scenarios.find((s) => s.decisionId === decisionId);
    const blockers = approveDecision(decisionId, scenario?.id ?? "", { rationale: "", tradeoffs: "", expectedOutcome: "", reviewDate: null });
    expect(blockers.some((b) => b.includes("has not responded"))).toBe(true);
    expect(byId(getData().decisions, decisionId)?.status).toBe("In Review");
  });

  it("does not change committed plans while scenarios are modelled", () => {
    const decisionId = startDemo();
    simulateCatchball(decisionId);
    const snapshot = JSON.stringify(getData());
    for (const s of getData().scenarios.filter((x) => x.decisionId === decisionId)) previewScenario(getData(), decisionId, s.id);
    expect(JSON.stringify(getData())).toBe(snapshot);
  });

  it("applies the approved tradeoff everywhere and records it", () => {
    const decisionId = startDemo();
    simulateCatchball(decisionId);
    const scenario = getData().scenarios.find((s) => s.decisionId === decisionId && s.name === "Reduce scope to fit");
    expect(approveDecision(decisionId, scenario?.id ?? "", { rationale: "r", tradeoffs: "t", expectedOutcome: "e", reviewDate: "2027-04-01" })).toEqual([]);
    const d = getData();
    expect(titles()[2]).toBe("AI-Powered Customer Support");
    expect(capacity(d, "tm_eng", Q1)).toMatchObject({ committed: 50, remaining: 0 });
    const legacy = d.tactics.find((t) => t.title === "Consolidate legacy applications");
    expect(legacy?.commitmentStatus).toBe("Deferred");
    expect(d.workItems.find((w) => w.id === "w19")?.status).toBe("On Hold");
    const decision = byId(d.decisions, decisionId);
    expect(decision?.status).toBe("Approved");
    expect(decision?.appliedChanges.length).toBeGreaterThan(0);
    const demo = d.tactics.find((t) => t.title === "AI-Powered Customer Support");
    expect(d.workItems.some((w) => byId(d.commitments, w.commitmentId)?.tacticId === demo?.id)).toBe(true);
  });

  it("refuses to overcommit a team without a documented exception", () => {
    const decisionId = startDemo();
    simulateCatchball(decisionId);
    const d = getData();
    const exception = d.scenarios.find((s) => s.decisionId === decisionId && s.name === "Approve a capacity exception");
    expect(previewScenario(d, decisionId, exception?.id ?? "").blockers).toEqual([]);
    replaceData({ ...d, scenarios: [...d.scenarios, { id: "plain", decisionId, name: "As proposed", description: "", proposedById: null, resolutions: [] }] });
    expect(previewScenario(getData(), decisionId, "plain").blockers[0]).toContain("Engineering would be 25% over capacity");
  });
});

describe("changes to committed work go through a decision", () => {
  it("opens a decision instead of reordering committed tactics", () => {
    const before = titles();
    const decisionId = requestReorder("t6", 2, "u_elena");
    expect(decisionId).not.toBeNull();
    expect(titles()).toEqual(before);
  });

  it("opens a decision when a team changes a committed allocation", () => {
    const decisionId = proposeAllocationChange("c9", 25, "More dashboards requested", "u_hannah");
    expect(decisionId).not.toBeNull();
    expect(byId(getData().commitments, "c9")?.allocation).toBe(15);
  });

  it("does not treat a proposal as accepted: only a team that has room commits", () => {
    expect(byId(getData().commitments, "c15")?.status).toBe("Proposed");
    respondToCommitment("c15", "u_aisha", { type: "accept", note: "" });
    expect(byId(getData().commitments, "c15")?.status).toBe("Committed");
    expect(capacity(getData(), "tm_plat", Q1).remaining).toBe(0);
  });
});

describe("outcomes", () => {
  it("keeps finished work separate from measured outcome", () => {
    const d = getData();
    d.workItems.forEach((w) => (w.status = "Done"));
    const p = objectiveProgress(d, "o1");
    expect(p.activity).toBe(1);
    expect(p.outcome).toBeLessThan(0.5);
  });
});

describe("starting your own organization", () => {
  it("opens an empty organization with the person as leadership and leaves the example intact", () => {
    startOwnOrganization({ organization: "Harbor Clinic", person: "Dana Reyes", title: "Director" });
    const own = getData();
    expect(getSession().workspace).toBe("own");
    expect(own.organizations[0]).toMatchObject({ name: "Harbor Clinic", example: false });
    expect(own.users).toEqual([expect.objectContaining({ name: "Dana Reyes", role: "leadership" })]);
    expect([own.objectives, own.tactics, own.teams, own.commitments, own.decisions].every((l) => l.length === 0)).toBe(true);
    expect(own.periods).toHaveLength(4);
    expect(own.periods.filter((p) => p.state === "current")).toHaveLength(1);

    openWorkspace("example");
    expect(getData().organizations[0]?.example).toBe(true);
    expect(getData().tactics).toHaveLength(8);
    openWorkspace("own");
    expect(getData().organizations[0]?.name).toBe("Harbor Clinic");
  });

  it("gives a new team finite capacity in every planning period", () => {
    startOwnOrganization({ organization: "Harbor Clinic", person: "Dana Reyes", title: "Director" });
    const teamId = addTeam({ name: "Front Desk", description: "", leaderName: "Sam Ito", leaderTitle: "Lead", operational: 60, reserve: 10, obligations: "Patient scheduling" });
    const d = getData();
    for (const p of d.periods) expect(capacity(d, teamId, p.id)).toMatchObject({ operational: 60, reserve: 10, committed: 0, remaining: 30 });
  });
});
