// Central relational data model for Leveler Ops. Every entity is a flat table-like
// list keyed by id so it can move to PostgreSQL without reshaping.
export type ID = string;

export type Strength = "primary" | "secondary";
export type Priority = "High" | "Medium" | "Low";
export type ObjectiveStatus = "On Track" | "At Risk" | "Off Track" | "Achieved";
export type CommitmentStatus =
  | "Draft"
  | "Proposed"
  | "In Negotiation"
  | "Committed"
  | "Deferred"
  | "Rejected";
export type ExecutionStatus = "Not Started" | "In Progress" | "At Risk" | "Blocked" | "Complete";
export type WorkStatus = "Backlog" | "In Progress" | "Blocked" | "On Hold" | "Done";
export type TeamResponse = "Pending" | "Accepted" | "Countered" | "Declined" | "Escalated";
export type DecisionStatus = "In Review" | "Approved" | "Rejected";
export type DecisionKind = "new_tactic" | "priority_change" | "commitment";

export const COMMITMENT_STATUSES: CommitmentStatus[] = [
  "Draft",
  "Proposed",
  "In Negotiation",
  "Committed",
  "Deferred",
  "Rejected",
];
export const EXECUTION_STATUSES: ExecutionStatus[] = [
  "Not Started",
  "In Progress",
  "At Risk",
  "Blocked",
  "Complete",
];
export const WORK_STATUSES: WorkStatus[] = ["Backlog", "In Progress", "Blocked", "On Hold", "Done"];
export const OBJECTIVE_STATUSES: ObjectiveStatus[] = [
  "On Track",
  "At Risk",
  "Off Track",
  "Achieved",
];
export const PRIORITIES: Priority[] = ["High", "Medium", "Low"];

export interface Organization {
  id: ID;
  name: string;
  vision: string;
  /** True for the sample organization people explore before setting up their own. */
  example: boolean;
}
export interface User {
  id: ID;
  name: string;
  title: string;
  role: "leadership" | "team_lead";
  teamId: ID | null;
}
export interface PlanningPeriod {
  id: ID;
  name: string;
  start: string;
  end: string;
  state: "closed" | "current" | "future";
}
export interface Objective {
  id: ID;
  orgId: ID;
  title: string;
  description: string;
  intent: string;
  leaderId: ID;
  periodId: ID;
  priority: Priority;
  expectedOutcome: string;
  status: ObjectiveStatus;
  order: number;
  archived: boolean;
}
export interface Measure {
  id: ID;
  objectiveId: ID;
  name: string;
  unit: string;
  direction: "increase" | "decrease";
  baseline: number;
  target: number;
}
export interface MeasureObservation {
  id: ID;
  measureId: ID;
  date: string;
  value: number;
  note: string;
}
export interface Tactic {
  id: ID;
  title: string;
  description: string;
  expectedOutcome: string;
  rationale: string;
  ownerId: ID;
  rank: number;
  proposedRank: number | null;
  targetPeriodId: ID;
  commitmentStatus: CommitmentStatus;
  executionStatus: ExecutionStatus;
}
export interface ObjectiveTactic {
  objectiveId: ID;
  tacticId: ID;
  strength: Strength;
}
export interface TacticMeasure {
  tacticId: ID;
  measureId: ID;
  strength: Strength;
}
export interface Team {
  id: ID;
  name: string;
  leaderId: ID;
  description: string;
}
export interface TeamCapacity {
  teamId: ID;
  periodId: ID;
  total: number;
  operational: number;
  reserve: number;
  obligations: string;
}
export interface CapacityException {
  id: ID;
  teamId: ID;
  periodId: ID;
  percent: number;
  decisionId: ID;
  note: string;
}
export interface CommitmentTerms {
  allocation: number;
  deliveryWindow: string;
  contribution: string;
}
export interface Commitment {
  id: ID;
  tacticId: ID;
  teamId: ID;
  contribution: string;
  allocation: number;
  periodId: ID;
  deliveryWindow: string;
  dependencyNote: string;
  risks: string;
  status: CommitmentStatus;
  teamResponse: TeamResponse;
  counter: CommitmentTerms | null;
  createdAt: string;
}
export type DependencyKind = "tactic" | "work";
export interface Dependency {
  id: ID;
  kind: DependencyKind;
  fromId: ID;
  toId: ID;
  note: string;
}
export type MessageKind =
  | "proposal"
  | "accept"
  | "counter"
  | "decline"
  | "escalate"
  | "comment"
  | "system";
export interface CatchballMessage {
  id: ID;
  commitmentId: ID;
  authorId: ID | null;
  kind: MessageKind;
  body: string;
  createdAt: string;
}
export interface WorkItem {
  id: ID;
  title: string;
  description: string;
  commitmentId: ID;
  owner: string;
  targetDate: string;
  status: WorkStatus;
  deliverable: string;
}

export type Resolution =
  | { type: "deferTactic"; tacticId: ID; toPeriodId: ID }
  | { type: "setAllocation"; commitmentId: ID; allocation: number }
  | { type: "moveCommitment"; commitmentId: ID; toPeriodId: ID }
  | { type: "changeTeam"; commitmentId: ID; toTeamId: ID }
  | { type: "capacityException"; teamId: ID; periodId: ID; percent: number; note: string }
  | { type: "deferProposal"; toPeriodId: ID }
  | { type: "rejectProposal" };

export interface DecisionScenario {
  id: ID;
  decisionId: ID;
  name: string;
  description: string;
  proposedById: ID | null;
  resolutions: Resolution[];
}
export interface ChangeRecord {
  entity: "tactic" | "commitment" | "work" | "ranking";
  entityId: ID;
  label: string;
  field: string;
  from: string;
  to: string;
}
export interface CapacityImpact {
  teamId: ID;
  periodId: ID;
  before: CapacitySummary;
  after: CapacitySummary;
}
export interface CapacitySummary {
  total: number;
  operational: number;
  reserve: number;
  committed: number;
  proposed: number;
  exception: number;
  remaining: number;
  projected: number;
  over: number;
  unresolved: number;
}
export interface Decision {
  id: ID;
  title: string;
  description: string;
  kind: DecisionKind;
  trigger: string;
  ownerId: ID;
  createdAt: string;
  decidedAt: string | null;
  subject: { tacticId: ID | null; proposedRank: number | null; commitmentIds: ID[] };
  tradeoffs: string;
  expectedOutcome: string;
  rationale: string;
  status: DecisionStatus;
  reviewDate: string | null;
  chosenScenarioId: ID | null;
  // Snapshot of what the approval changed, so the previous state stays readable forever.
  appliedChanges: ChangeRecord[];
  capacityImpact: CapacityImpact[];
}
export interface ManagementReview {
  id: ID;
  date: string;
  periodId: ID;
  authorId: ID;
  notes: string;
}

export interface AppData {
  version: number;
  organizations: Organization[];
  users: User[];
  periods: PlanningPeriod[];
  objectives: Objective[];
  measures: Measure[];
  observations: MeasureObservation[];
  tactics: Tactic[];
  objectiveTactics: ObjectiveTactic[];
  tacticMeasures: TacticMeasure[];
  teams: Team[];
  teamCapacities: TeamCapacity[];
  capacityExceptions: CapacityException[];
  commitments: Commitment[];
  dependencies: Dependency[];
  messages: CatchballMessage[];
  workItems: WorkItem[];
  decisions: Decision[];
  scenarios: DecisionScenario[];
  reviews: ManagementReview[];
}
