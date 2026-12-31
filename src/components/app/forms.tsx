import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  addObservation,
  addTeam,
  proposeAllocationChange,
  requestContribution,
  saveMeasure,
  saveObjective,
  saveTactic,
  saveTeamCapacity,
  saveWorkItem,
  startOwnOrganization,
} from "@/data/actions";
import { capacity, currentValue, periodName, sortedObjectives, sortedTactics, tacticTitle, teamName } from "@/data/logic";
import { useCurrentUser, useData } from "@/data/store";
import {
  EXECUTION_STATUSES,
  OBJECTIVE_STATUSES,
  PRIORITIES,
  WORK_STATUSES,
  type Commitment,
  type ExecutionStatus,
  type Measure,
  type Objective,
  type ObjectiveStatus,
  type Priority,
  type Strength,
  type Tactic,
  type WorkItem,
  type WorkStatus,
} from "@/data/types";

import { Field, Pick } from "./ui";

export function Modal({ title, description, onClose, onSubmit, submitLabel = "Save", disabled, children, wide }: {
  title: string;
  description?: string | undefined;
  onClose: () => void;
  onSubmit: () => void;
  submitLabel?: string;
  disabled?: boolean;
  children: ReactNode;
  wide?: boolean;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSubmit();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={`max-h-[90vh] overflow-y-auto ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"}`}>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="text-base">{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <div className="grid gap-4">{children}</div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={disabled}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Num({ value, onChange, label, min = 0, max = 100, step = 1, id }: { value: number; onChange: (n: number) => void; label: string; min?: number; max?: number; step?: number; id?: string | undefined }) {
  return (
    <Input
      type="number"
      id={id}
      aria-label={label}
      className="h-8 w-24 tabular"
      min={min}
      max={max}
      step={step}
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
    />
  );
}

const STRENGTH_OPTIONS = [
  { value: "none", label: "No relationship" },
  { value: "primary", label: "Primary" },
  { value: "secondary", label: "Secondary" },
];

export function useOptions() {
  const d = useData();
  return {
    users: d.users.map((u) => ({ value: u.id, label: `${u.name} · ${u.title}` })),
    leaders: d.users.filter((u) => u.role === "leadership").map((u) => ({ value: u.id, label: u.name })),
    periods: d.periods.map((p) => ({ value: p.id, label: p.name })),
    openPeriods: d.periods.filter((p) => p.state !== "closed").map((p) => ({ value: p.id, label: p.name })),
    teams: d.teams.map((t) => ({ value: t.id, label: t.name })),
    tactics: sortedTactics(d).map((t) => ({ value: t.id, label: `#${t.rank} ${t.title}` })),
    objectives: sortedObjectives(d).map((o) => ({ value: o.id, label: o.title })),
  };
}

export function ObjectiveDialog({ objective, onClose }: { objective: Objective | null; onClose: () => void }) {
  const { periodId } = useCurrentUser();
  const opts = useOptions();
  const [f, setF] = useState({
    title: objective?.title ?? "",
    description: objective?.description ?? "",
    intent: objective?.intent ?? "",
    leaderId: objective?.leaderId ?? opts.leaders[0]?.value ?? "",
    periodId: objective?.periodId ?? periodId,
    priority: objective?.priority ?? ("Medium" as Priority),
    expectedOutcome: objective?.expectedOutcome ?? "",
    status: objective?.status ?? ("On Track" as ObjectiveStatus),
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Modal
      title={objective ? "Edit strategic objective" : "New strategic objective"}
      onClose={onClose}
      disabled={!f.title.trim()}
      onSubmit={() => {
        saveObjective({ ...f, id: objective?.id ?? null });
        toast.success(objective ? "Objective updated" : "Objective created");
        onClose();
      }}
    >
      <Field label="Title">
        <Input value={f.title} onChange={(e) => set("title", e.target.value)} autoFocus />
      </Field>
      <Field label="Description">
        <Textarea rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} />
      </Field>
      <Field label="Strategic intent">
        <Textarea rows={2} value={f.intent} onChange={(e) => set("intent", e.target.value)} />
      </Field>
      <Field label="Expected outcome">
        <Textarea rows={2} value={f.expectedOutcome} onChange={(e) => set("expectedOutcome", e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Accountable leader">
          <Pick label="Accountable leader" className="w-full" value={f.leaderId} onChange={(v) => set("leaderId", v)} options={opts.leaders} />
        </Field>
        <Field label="Planning period">
          <Pick label="Planning period" className="w-full" value={f.periodId} onChange={(v) => set("periodId", v)} options={opts.periods} />
        </Field>
        <Field label="Priority">
          <Pick label="Priority" className="w-full" value={f.priority} onChange={(v) => set("priority", v as Priority)} options={PRIORITIES.map((p) => ({ value: p, label: p }))} />
        </Field>
        <Field label="Status">
          <Pick label="Status" className="w-full" value={f.status} onChange={(v) => set("status", v as ObjectiveStatus)} options={OBJECTIVE_STATUSES.map((p) => ({ value: p, label: p }))} />
        </Field>
      </div>
    </Modal>
  );
}

export function MeasureDialog({ objectiveId, measure, onClose }: { objectiveId: string; measure: Measure | null; onClose: () => void }) {
  const [f, setF] = useState({
    name: measure?.name ?? "",
    unit: measure?.unit ?? "",
    direction: measure?.direction ?? ("increase" as Measure["direction"]),
    baseline: measure?.baseline ?? 0,
    target: measure?.target ?? 0,
  });
  return (
    <Modal
      title={measure ? "Edit success measure" : "Add success measure"}
      onClose={onClose}
      disabled={!f.name.trim()}
      onSubmit={() => {
        saveMeasure({ ...f, objectiveId, id: measure?.id ?? null });
        onClose();
      }}
    >
      <Field label="Measure">
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Unit">
          <Input value={f.unit} placeholder="%, days, $" onChange={(e) => setF({ ...f, unit: e.target.value })} />
        </Field>
        <Field label="Better when">
          <Pick label="Direction" className="w-full" value={f.direction} onChange={(v) => setF({ ...f, direction: v === "decrease" ? "decrease" : "increase" })}
            options={[{ value: "increase", label: "Higher" }, { value: "decrease", label: "Lower" }]} />
        </Field>
        <Field label="Baseline">
          <Num label="Baseline" max={1e9} step={0.01} value={f.baseline} onChange={(n) => setF({ ...f, baseline: n })} />
        </Field>
        <Field label="Target">
          <Num label="Target" max={1e9} step={0.01} value={f.target} onChange={(n) => setF({ ...f, target: n })} />
        </Field>
      </div>
    </Modal>
  );
}

export function ObservationDialog({ measure, onClose }: { measure: Measure; onClose: () => void }) {
  const d = useData();
  const [value, setValue] = useState(currentValue(d, measure));
  const [note, setNote] = useState("");
  return (
    <Modal
      title="Update measure"
      description={`${measure.name} · baseline ${measure.baseline}${measure.unit}, target ${measure.target}${measure.unit}`}
      onClose={onClose}
      submitLabel="Record value"
      onSubmit={() => {
        addObservation(measure.id, value, note);
        toast.success("Measure updated");
        onClose();
      }}
    >
      <Field label="Current performance">
        <Num label="Current performance" max={1e9} step={0.01} value={value} onChange={setValue} />
      </Field>
      <Field label="Note">
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What explains the change?" />
      </Field>
    </Modal>
  );
}

export function StrengthPicker({ value, onChange, label }: { value: Strength | null; onChange: (s: Strength | null) => void; label: string }) {
  return (
    <Pick
      label={label}
      className="w-40"
      value={value ?? "none"}
      onChange={(v) => onChange(v === "primary" || v === "secondary" ? v : null)}
      options={STRENGTH_OPTIONS}
    />
  );
}

export function TacticDialog({ tactic, onClose }: { tactic: Tactic | null; onClose: () => void }) {
  const d = useData();
  const { periodId } = useCurrentUser();
  const opts = useOptions();
  const [f, setF] = useState({
    title: tactic?.title ?? "",
    description: tactic?.description ?? "",
    expectedOutcome: tactic?.expectedOutcome ?? "",
    ownerId: tactic?.ownerId ?? opts.leaders[0]?.value ?? "",
    targetPeriodId: tactic?.targetPeriodId ?? periodId,
    executionStatus: tactic?.executionStatus ?? ("Not Started" as ExecutionStatus),
  });
  const [rel, setRel] = useState<Record<string, Strength>>(() =>
    Object.fromEntries(d.objectiveTactics.filter((r) => r.tacticId === tactic?.id).map((r) => [r.objectiveId, r.strength])),
  );
  const [measureIds, setMeasureIds] = useState(() => d.tacticMeasures.filter((r) => r.tacticId === tactic?.id).map((r) => r.measureId));
  const [dependsOn, setDependsOn] = useState(() => d.dependencies.filter((x) => x.kind === "tactic" && x.fromId === tactic?.id).map((x) => x.toId));
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const linkedMeasures = d.measures.filter((m) => rel[m.objectiveId]);
  return (
    <Modal
      wide
      title={tactic ? "Edit tactic" : "New draft tactic"}
      description={tactic ? undefined : "A draft has no team commitments. Request contributions from its detail panel, or use Propose tactic to open a decision."}
      onClose={onClose}
      disabled={!f.title.trim()}
      onSubmit={() => {
        saveTactic({
          ...f,
          id: tactic?.id ?? null,
          objectives: Object.entries(rel).map(([objectiveId, strength]) => ({ objectiveId, strength })),
          measureIds: measureIds.filter((id) => linkedMeasures.some((m) => m.id === id)),
          dependsOn,
        });
        toast.success(tactic ? "Tactic updated" : "Draft tactic created");
        onClose();
      }}
    >
      <Field label="Title">
        <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} autoFocus />
      </Field>
      <Field label="Description">
        <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </Field>
      <Field label="Expected business outcome">
        <Textarea rows={2} value={f.expectedOutcome} onChange={(e) => setF({ ...f, expectedOutcome: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Accountable owner">
          <Pick label="Accountable owner" className="w-full" value={f.ownerId} onChange={(v) => setF({ ...f, ownerId: v })} options={opts.leaders} />
        </Field>
        <Field label="Target delivery period">
          <Pick label="Target delivery period" className="w-full" value={f.targetPeriodId} onChange={(v) => setF({ ...f, targetPeriodId: v })} options={opts.periods} />
        </Field>
        <Field label="Execution status">
          <Pick label="Execution status" className="w-full" value={f.executionStatus} onChange={(v) => setF({ ...f, executionStatus: v as ExecutionStatus })} options={EXECUTION_STATUSES.map((s) => ({ value: s, label: s }))} />
        </Field>
      </div>
      <Field label="Strategic objectives supported">
        <div className="grid gap-2">
          {sortedObjectives(d).map((o) => (
            <div key={o.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{o.title}</span>
              <StrengthPicker
                label={`Relationship to ${o.title}`}
                value={rel[o.id] ?? null}
                onChange={(s) =>
                  setRel((p) => {
                    const next = { ...p };
                    if (s) next[o.id] = s;
                    else delete next[o.id];
                    return next;
                  })
                }
              />
            </div>
          ))}
        </div>
      </Field>
      {linkedMeasures.length ? (
        <Field label="Success measures this tactic should move">
          <div className="grid gap-2 sm:grid-cols-2">
            {linkedMeasures.map((m) => (
              <label key={m.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={measureIds.includes(m.id)} onCheckedChange={() => setMeasureIds((l) => toggle(l, m.id))} />
                {m.name}
              </label>
            ))}
          </div>
        </Field>
      ) : null}
      <Field label="Depends on">
        <div className="grid gap-2 sm:grid-cols-2">
          {sortedTactics(d).filter((t) => t.id !== tactic?.id).map((t) => (
            <label key={t.id} className="flex items-center gap-2 text-sm">
              <Checkbox checked={dependsOn.includes(t.id)} onCheckedChange={() => setDependsOn((l) => toggle(l, t.id))} />
              <span className="truncate">{t.title}</span>
            </label>
          ))}
        </div>
      </Field>
    </Modal>
  );
}

export function ContributionDialog({ tacticId, onClose }: { tacticId: string; onClose: () => void }) {
  const d = useData();
  const { user, periodId } = useCurrentUser();
  const taken = d.commitments.filter((c) => c.tacticId === tacticId && c.status !== "Rejected").map((c) => c.teamId);
  const teams = d.teams.filter((t) => !taken.includes(t.id));
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const [allocation, setAllocation] = useState(10);
  const [contribution, setContribution] = useState("");
  const cap = capacity(d, teamId, periodId);
  return (
    <Modal
      title="Request a team contribution"
      description={`${tacticTitle(d, tacticId)} · ${periodName(d, periodId)}. The team decides whether to accept, propose an alternative or decline.`}
      onClose={onClose}
      submitLabel="Send proposal"
      disabled={!teamId || allocation <= 0 || !contribution.trim()}
      onSubmit={() => {
        requestContribution(tacticId, teamId, allocation, contribution, periodId, user?.id ?? "");
        toast.success(`Proposal sent to ${teamName(d, teamId)}`);
        onClose();
      }}
    >
      {teams.length ? (
        <>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Team">
              <Pick label="Team" className="w-full" value={teamId} onChange={setTeamId} options={teams.map((t) => ({ value: t.id, label: t.name }))} />
            </Field>
            <Field label="Capacity requested (%)">
              <Num label="Capacity requested" value={allocation} onChange={setAllocation} />
            </Field>
          </div>
          <p className={`text-xs ${cap.remaining < allocation ? "text-destructive" : "text-muted-foreground"}`}>
            {teamName(d, teamId)} has {Math.max(0, cap.remaining)}% available.
            {cap.remaining < allocation ? ` This request is ${allocation - Math.max(0, cap.remaining)}% more than the team can absorb, so it will need a decision.` : ""}
          </p>
          <Field label="Expected contribution">
            <Textarea rows={2} value={contribution} onChange={(e) => setContribution(e.target.value)} />
          </Field>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Every team already has a commitment on this tactic.</p>
      )}
    </Modal>
  );
}

export function AllocationDialog({ commitment, onClose, onDecision }: { commitment: Commitment; onClose: () => void; onDecision: (id: string) => void }) {
  const d = useData();
  const { user } = useCurrentUser();
  const [allocation, setAllocation] = useState(commitment.allocation);
  const [reason, setReason] = useState("");
  const committed = commitment.status === "Committed";
  return (
    <Modal
      title="Propose an allocation change"
      description={
        committed
          ? "This is an approved commitment. The change is sent to the Decision Center and applies only if approved."
          : "This commitment is still being negotiated, so the proposed capacity changes straight away."
      }
      onClose={onClose}
      submitLabel={committed ? "Send for decision" : "Update proposal"}
      disabled={allocation === commitment.allocation || allocation < 0}
      onSubmit={() => {
        const decisionId = proposeAllocationChange(commitment.id, allocation, reason, user?.id ?? "");
        if (decisionId) {
          toast.success("Sent to the Decision Center");
          onDecision(decisionId);
        } else toast.success("Proposed capacity updated");
        onClose();
      }}
    >
      <p className="text-sm">
        {teamName(d, commitment.teamId)} → {tacticTitle(d, commitment.tacticId)} · currently {commitment.allocation}%
      </p>
      <Field label="New capacity (%)">
        <Num label="New capacity" value={allocation} onChange={setAllocation} />
      </Field>
      <Field label="Reason">
        <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Modal>
  );
}

export function CapacityDialog({ teamId, periodId, onClose }: { teamId: string; periodId: string; onClose: () => void }) {
  const d = useData();
  const base = d.teamCapacities.find((c) => c.teamId === teamId && c.periodId === periodId);
  const [f, setF] = useState({
    total: base?.total ?? 100,
    operational: base?.operational ?? 0,
    reserve: base?.reserve ?? 0,
    obligations: base?.obligations ?? "",
  });
  return (
    <Modal
      title={`Capacity baseline · ${teamName(d, teamId)}`}
      description={`${periodName(d, periodId)}. Strategic capacity is what remains after operational obligations and the reserve.`}
      onClose={onClose}
      disabled={f.operational + f.reserve > f.total}
      onSubmit={() => {
        saveTeamCapacity({ teamId, periodId, ...f });
        toast.success("Capacity baseline updated");
        onClose();
      }}
    >
      <div className="grid grid-cols-3 gap-4">
        <Field label="Total capacity (%)">
          <Num label="Total capacity" max={200} value={f.total} onChange={(n) => setF({ ...f, total: n })} />
        </Field>
        <Field label="Operational (%)">
          <Num label="Operational obligations" value={f.operational} onChange={(n) => setF({ ...f, operational: n })} />
        </Field>
        <Field label="Reserve (%)">
          <Num label="Contingency reserve" value={f.reserve} onChange={(n) => setF({ ...f, reserve: n })} />
        </Field>
      </div>
      <Field label="Existing operational obligations">
        <Textarea rows={2} value={f.obligations} onChange={(e) => setF({ ...f, obligations: e.target.value })} />
      </Field>
    </Modal>
  );
}

export function WorkItemDialog({ item, onClose }: { item: WorkItem | null; onClose: () => void }) {
  const d = useData();
  const { teamId, periodId } = useCurrentUser();
  const commitments = d.commitments.filter((c) => c.status === "Committed" || c.id === item?.commitmentId);
  const preferred = commitments.find((c) => c.teamId === teamId && c.periodId === periodId) ?? commitments[0];
  const period = d.periods.find((p) => p.id === periodId);
  const [f, setF] = useState({
    title: item?.title ?? "",
    description: item?.description ?? "",
    commitmentId: item?.commitmentId ?? preferred?.id ?? "",
    owner: item?.owner ?? "",
    targetDate: item?.targetDate ?? period?.end ?? "",
    status: item?.status ?? ("Backlog" as WorkStatus),
    deliverable: item?.deliverable ?? "",
  });
  return (
    <Modal
      title={item ? "Edit work item" : "New work item"}
      description="Work always belongs to an approved team commitment, so it stays traceable to strategy."
      onClose={onClose}
      disabled={!f.title.trim() || !f.commitmentId}
      onSubmit={() => {
        saveWorkItem({ ...f, id: item?.id ?? null });
        toast.success(item ? "Work item updated" : "Work item created");
        onClose();
      }}
    >
      <Field label="Title">
        <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} autoFocus />
      </Field>
      <Field label="Parent commitment">
        <Pick
          label="Parent commitment"
          className="w-full"
          value={f.commitmentId}
          onChange={(v) => setF({ ...f, commitmentId: v })}
          options={commitments.map((c) => ({ value: c.id, label: `${teamName(d, c.teamId)} — ${tacticTitle(d, c.tacticId)}` }))}
        />
      </Field>
      <Field label="Description">
        <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </Field>
      <Field label="Expected deliverable">
        <Input value={f.deliverable} onChange={(e) => setF({ ...f, deliverable: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Owner">
          <Input value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} />
        </Field>
        <Field label="Target date">
          <Input type="date" value={f.targetDate} onChange={(e) => setF({ ...f, targetDate: e.target.value })} />
        </Field>
        <Field label="Status">
          <Pick label="Status" className="w-full" value={f.status} onChange={(v) => setF({ ...f, status: v as WorkStatus })} options={WORK_STATUSES.map((s) => ({ value: s, label: s }))} />
        </Field>
      </div>
    </Modal>
  );
}

export function TeamDialog({ onClose, onCreated }: { onClose: () => void; onCreated?: (teamId: string) => void }) {
  const [f, setF] = useState({ name: "", description: "", leaderName: "", leaderTitle: "", operational: 50, reserve: 10, obligations: "" });
  return (
    <Modal
      title="Add team"
      description="A team's capacity is finite. Strategic capacity is what remains after operational obligations and the reserve."
      submitLabel="Add team"
      onClose={onClose}
      disabled={!f.name.trim() || !f.leaderName.trim() || f.operational + f.reserve > 100}
      onSubmit={() => {
        const id = addTeam({ ...f, name: f.name.trim(), leaderName: f.leaderName.trim(), leaderTitle: f.leaderTitle.trim() || "Team lead" });
        toast.success("Team added");
        onCreated?.(id);
        onClose();
      }}
    >
      <Field label="Team name">
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <Field label="What the team does">
        <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Team lead">
          <Input value={f.leaderName} onChange={(e) => setF({ ...f, leaderName: e.target.value })} />
        </Field>
        <Field label="Team lead's title">
          <Input value={f.leaderTitle} onChange={(e) => setF({ ...f, leaderTitle: e.target.value })} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Operational (%)">
          <Num label="Operational obligations" value={f.operational} onChange={(n) => setF({ ...f, operational: n })} />
        </Field>
        <Field label="Reserve (%)">
          <Num label="Contingency reserve" value={f.reserve} onChange={(n) => setF({ ...f, reserve: n })} />
        </Field>
      </div>
      <Field label="Existing operational obligations">
        <Textarea rows={2} value={f.obligations} onChange={(e) => setF({ ...f, obligations: e.target.value })} />
      </Field>
    </Modal>
  );
}

export function StartDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState({ organization: "", person: "", title: "" });
  return (
    <Modal
      title="Start your own organization"
      description="You begin with an empty plan: add your objectives, teams and their capacity, then your tactics. The example stays available to come back to."
      submitLabel="Create organization"
      onClose={onClose}
      disabled={!f.organization.trim() || !f.person.trim()}
      onSubmit={() => {
        startOwnOrganization({ organization: f.organization.trim(), person: f.person.trim(), title: f.title.trim() || "Leadership" });
        onCreated();
        onClose();
      }}
    >
      <Field label="Organization name">
        <Input value={f.organization} onChange={(e) => setF({ ...f, organization: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Your name">
          <Input value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} />
        </Field>
        <Field label="Your title">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
