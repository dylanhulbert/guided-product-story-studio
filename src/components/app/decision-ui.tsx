import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  acceptCounter,
  addComment,
  addScenario,
  approveDecision,
  canAccept,
  declineCounter,
  proposeTactic,
  rejectDecision,
  respondToCommitment,
  updateCommitmentNotes,
} from "@/data/actions";
import {
  byId,
  capacity,
  describeResolution,
  nextPeriodId,
  pendingDecisionForCommitment,
  periodName,
  previewScenario,
  sortedObjectives,
  sortedTactics,
  tacticTitle,
  teamName,
  userName,
} from "@/data/logic";
import { setSession, useCurrentUser, useData } from "@/data/store";
import type { AppData, CapacityImpact, ChangeRecord, Commitment, Decision, DecisionScenario, Resolution, Strength } from "@/data/types";

import { Modal, Num, StrengthPicker, useOptions } from "./forms";
import { CapacityBar, Field, fmtDate, Pick, Status, Tag } from "./ui";

// ---------- Before and after ----------

const GROUPS: [ChangeRecord["entity"], string][] = [
  ["ranking", "Tactic ranking"],
  ["tactic", "Tactics"],
  ["commitment", "Team commitments"],
  ["work", "Operational work"],
];

export function Impact({ capacityImpact, changes }: { capacityImpact: CapacityImpact[]; changes: ChangeRecord[] }) {
  const d = useData();
  if (!capacityImpact.length && !changes.length) return <p className="text-xs text-muted-foreground">No changes to commitments, capacity or work.</p>;
  return (
    <div className="grid gap-4">
      {capacityImpact.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-xs">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="pb-1.5 pr-3 font-normal">Team capacity</th>
                <th className="w-[34%] pb-1.5 pr-3 font-normal">Before</th>
                <th className="w-[34%] pb-1.5 font-normal">After</th>
              </tr>
            </thead>
            <tbody>
              {capacityImpact.map((i) => (
                <tr key={`${i.teamId}${i.periodId}`} className="border-t align-middle">
                  <td className="py-2 pr-3">
                    <div className="font-medium">{teamName(d, i.teamId)}</div>
                    <div className="text-muted-foreground">{periodName(d, i.periodId)}</div>
                  </td>
                  {[i.before, i.after].map((cap, n) => (
                    <td key={n} className="py-2 pr-3">
                      <CapacityBar cap={cap} />
                      <div className={`mt-1 tabular ${cap.remaining < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                        {cap.committed}% committed{cap.proposed ? ` · ${cap.proposed}% proposed` : ""} ·{" "}
                        {cap.remaining < 0 ? `${-cap.remaining}% over${cap.exception ? " (exception)" : ""}` : `${cap.remaining}% left`}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {GROUPS.map(([entity, title]) => {
        const rows = changes.filter((c) => c.entity === entity);
        if (!rows.length) return null;
        return (
          <details key={entity} open={entity !== "work" && entity !== "ranking"} className="text-xs">
            <summary className="cursor-pointer text-muted-foreground">
              {title} · {rows.length} {rows.length === 1 ? "change" : "changes"}
            </summary>
            <ul className="mt-1.5 grid gap-1">
              {rows.map((c, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t py-1.5">
                  <span className="min-w-0">
                    <span className="block truncate">{c.label}</span>
                    <span className="text-muted-foreground">{c.field}</span>
                  </span>
                  <span className="tabular whitespace-nowrap text-right">
                    <span className="text-muted-foreground line-through">{c.from}</span> → <span className="font-medium">{c.to}</span>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}

// ---------- Catchball ----------

type ReplyMode = "accept" | "counter" | "decline" | "escalate";

function ReplyDialog({ commitment, mode, onClose }: { commitment: Commitment; mode: ReplyMode; onClose: () => void }) {
  const d = useData();
  const { user } = useCurrentUser();
  const opts = useOptions();
  const [note, setNote] = useState("");
  const [allocation, setAllocation] = useState(Math.max(0, Math.min(commitment.allocation, capacity(d, commitment.teamId, commitment.periodId).remaining)));
  const [periodId, setPeriodId] = useState(commitment.periodId);
  const [contribution, setContribution] = useState(commitment.contribution);
  const [risks, setRisks] = useState(commitment.risks);
  const [dependencyNote, setDependencyNote] = useState(commitment.dependencyNote);
  const titles = {
    accept: "Accept the proposed commitment",
    counter: "Propose an alternative",
    decline: "Decline with an explanation",
    escalate: "Request a prioritization decision",
  };
  return (
    <Modal
      title={titles[mode]}
      description={`${teamName(d, commitment.teamId)} → ${tacticTitle(d, commitment.tacticId)} · asked for ${commitment.allocation}% in ${commitment.deliveryWindow}`}
      onClose={onClose}
      submitLabel={mode === "accept" ? "Accept" : "Send"}
      disabled={(mode === "decline" || mode === "escalate") && !note.trim()}
      onSubmit={() => {
        const authorId = user?.id ?? "";
        if (mode !== "decline") updateCommitmentNotes(commitment.id, { risks, dependencyNote, contribution: mode === "counter" ? commitment.contribution : contribution });
        if (mode === "counter") respondToCommitment(commitment.id, authorId, { type: "counter", note, terms: { allocation, deliveryWindow: periodName(d, periodId), contribution } });
        else respondToCommitment(commitment.id, authorId, { type: mode, note });
        toast.success("Response sent");
        onClose();
      }}
    >
      {mode === "counter" ? (
        <div className="grid grid-cols-2 gap-4">
          <Field label="Capacity we can commit (%)">
            <Num label="Capacity we can commit" value={allocation} onChange={setAllocation} />
          </Field>
          <Field label="Delivery period">
            <Pick label="Delivery period" className="w-full" value={periodId} onChange={setPeriodId} options={opts.openPeriods} />
          </Field>
        </div>
      ) : null}
      {mode !== "decline" ? (
        <>
          <Field label="Proposed contribution">
            <Textarea rows={2} value={contribution} onChange={(e) => setContribution(e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Dependencies">
              <Textarea rows={2} value={dependencyNote} onChange={(e) => setDependencyNote(e.target.value)} placeholder="What must be true for us to deliver?" />
            </Field>
            <Field label="Risks">
              <Textarea rows={2} value={risks} onChange={(e) => setRisks(e.target.value)} />
            </Field>
          </div>
        </>
      ) : null}
      <Field label={mode === "decline" ? "Explanation" : mode === "escalate" ? "What needs deciding" : "Message"}>
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

const KIND_LABEL: Record<string, string> = {
  proposal: "Proposal",
  accept: "Accepted",
  counter: "Alternative",
  decline: "Declined",
  escalate: "Decision requested",
  comment: "Comment",
  system: "Update",
};

/** The negotiation on one commitment: history, replies, and the actions each side may take. */
export function Catchball({ commitment }: { commitment: Commitment }) {
  const d = useData();
  const { user, isLeadership, teamId } = useCurrentUser();
  const [reply, setReply] = useState<ReplyMode | null>(null);
  const [text, setText] = useState("");
  const messages = d.messages.filter((m) => m.commitmentId === commitment.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const team = byId(d.teams, commitment.teamId);
  const isTeam = teamId === commitment.teamId;
  const open = commitment.status === "Proposed" || commitment.status === "In Negotiation";
  const awaitingTeam = open && commitment.teamResponse === "Pending";
  const pending = pendingDecisionForCommitment(d, commitment.id);
  const fits = canAccept(d, commitment.id);

  return (
    <div className="grid gap-3">
      <ol className="grid gap-3">
        {messages.map((m) => (
          <li key={m.id} className="border-l-2 pl-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{m.authorId ? userName(d, m.authorId) : "System"}</span>
              <Tag>{KIND_LABEL[m.kind] ?? m.kind}</Tag>
              <span>{fmtDate(m.createdAt)}</span>
            </div>
            <p className="mt-1 leading-relaxed">{m.body}</p>
          </li>
        ))}
        {!messages.length ? <li className="text-sm text-muted-foreground">No conversation yet.</li> : null}
      </ol>

      {commitment.counter ? (
        <div className="rounded-md border border-warning/50 bg-warning/5 p-3 text-sm">
          <p className="font-medium">
            Team's alternative: {commitment.counter.allocation}% in {commitment.counter.deliveryWindow}
          </p>
          {commitment.counter.contribution !== commitment.contribution ? <p className="mt-1 text-muted-foreground">{commitment.counter.contribution}</p> : null}
          {isLeadership ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => acceptCounter(commitment.id, user?.id ?? "")}>
                Accept alternative
              </Button>
              <Button size="sm" variant="outline" onClick={() => declineCounter(commitment.id, user?.id ?? "", "")}>
                Keep original ask
              </Button>
            </div>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">Waiting for leadership to respond.</p>
          )}
        </div>
      ) : null}

      {open && isTeam && commitment.teamResponse !== "Accepted" ? (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!fits} onClick={() => setReply("accept")}>
              Accept
            </Button>
            <Button size="sm" variant="outline" onClick={() => setReply("counter")}>
              Propose alternative
            </Button>
            <Button size="sm" variant="outline" onClick={() => setReply("decline")}>
              Decline
            </Button>
            {!pending ? (
              <Button size="sm" variant="outline" onClick={() => setReply("escalate")}>
                Request decision
              </Button>
            ) : null}
          </div>
          {!fits ? (
            <p className="text-xs text-destructive">
              {commitment.allocation}% does not fit in your remaining capacity. Propose an alternative or request a prioritization decision.
            </p>
          ) : null}
        </div>
      ) : null}

      {awaitingTeam && !isTeam && team ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
          <span>Waiting for {team.name} to respond. A proposal is not a commitment until the team accepts.</span>
          <Button size="xs" variant="outline" onClick={() => setSession({ userId: team.leaderId })}>
            View as {userName(d, team.leaderId)}
          </Button>
        </div>
      ) : null}
      {open && commitment.teamResponse === "Accepted" && pending ? (
        <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Accepted by the team. It becomes a commitment when the decision is approved.</p>
      ) : null}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          addComment(commitment.id, user?.id ?? "", text.trim());
          setText("");
        }}
      >
        <Input aria-label="Add a comment" className="h-8 text-sm" placeholder="Add to the conversation" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" size="sm" variant="outline" disabled={!text.trim()}>
          Send
        </Button>
      </form>
      {reply ? <ReplyDialog commitment={commitment} mode={reply} onClose={() => setReply(null)} /> : null}
    </div>
  );
}

// ---------- New tactic proposal ----------

export function ProposeTacticDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (decisionId: string) => void }) {
  const d = useData();
  const { user, periodId } = useCurrentUser();
  const opts = useOptions();
  const [f, setF] = useState({
    title: "",
    description: "",
    rationale: "",
    expectedOutcome: "",
    ownerId: opts.leaders[0]?.value ?? "",
    periodId,
    proposedRank: Math.min(3, d.tactics.length + 1),
  });
  const [rel, setRel] = useState<Record<string, Strength>>({});
  const [teams, setTeams] = useState<Record<string, { allocation: number; contribution: string }>>({});
  const chosen = Object.entries(teams);
  return (
    <Modal
      wide
      title="Propose a new tactic"
      description="This opens a decision. Nothing is committed and no existing plan changes until teams respond and a tradeoff is approved."
      onClose={onClose}
      submitLabel="Open decision"
      disabled={!f.title.trim() || !chosen.length || chosen.some(([, t]) => t.allocation <= 0) || !Object.keys(rel).length}
      onSubmit={() => {
        const id = proposeTactic(
          {
            ...f,
            objectives: Object.entries(rel).map(([objectiveId, strength]) => ({ objectiveId, strength })),
            teams: chosen.map(([teamId, t]) => ({ teamId, ...t })),
          },
          user?.id ?? "",
        );
        toast.success("Proposal opened in the Decision Center");
        onCreated(id);
        onClose();
      }}
    >
      <Field label="Tactic">
        <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} autoFocus />
      </Field>
      <Field label="Description">
        <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Strategic rationale">
          <Textarea rows={2} value={f.rationale} onChange={(e) => setF({ ...f, rationale: e.target.value })} />
        </Field>
        <Field label="Expected outcome">
          <Textarea rows={2} value={f.expectedOutcome} onChange={(e) => setF({ ...f, expectedOutcome: e.target.value })} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Accountable owner">
          <Pick label="Accountable owner" className="w-full" value={f.ownerId} onChange={(v) => setF({ ...f, ownerId: v })} options={opts.leaders} />
        </Field>
        <Field label="Planning period">
          <Pick label="Planning period" className="w-full" value={f.periodId} onChange={(v) => setF({ ...f, periodId: v })} options={opts.openPeriods} />
        </Field>
        <Field label="Proposed priority">
          <Num label="Proposed priority" min={1} max={d.tactics.length + 1} value={f.proposedRank} onChange={(n) => setF({ ...f, proposedRank: n })} />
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
      <Field label="Contributing teams and estimated capacity">
        <div className="grid gap-3">
          {d.teams.map((t) => {
            const entry = teams[t.id];
            const left = Math.max(0, capacity(d, t.id, f.periodId).remaining);
            return (
              <div key={t.id} className="grid gap-2 border-t pt-3 first:border-t-0 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={!!entry}
                      onCheckedChange={(on) =>
                        setTeams((p) => {
                          const next = { ...p };
                          if (on) next[t.id] = { allocation: 10, contribution: "" };
                          else delete next[t.id];
                          return next;
                        })
                      }
                    />
                    {t.name}
                  </label>
                  <span className={`text-xs ${entry && entry.allocation > left ? "text-destructive" : "text-muted-foreground"}`}>
                    {left}% available{entry && entry.allocation > left ? ` · ${entry.allocation - left}% short` : ""}
                  </span>
                </div>
                {entry ? (
                  <div className="flex gap-2">
                    <Num label={`${t.name} capacity`} value={entry.allocation} onChange={(n) => setTeams((p) => ({ ...p, [t.id]: { ...entry, allocation: n } }))} />
                    <Input
                      aria-label={`${t.name} expected contribution`}
                      className="h-8"
                      placeholder="Expected contribution"
                      value={entry.contribution}
                      onChange={(e) => setTeams((p) => ({ ...p, [t.id]: { ...entry, contribution: e.target.value } }))}
                    />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Field>
    </Modal>
  );
}

// ---------- Scenarios ----------

const RESOLUTION_TYPES: { value: Resolution["type"]; label: string }[] = [
  { value: "deferTactic", label: "Defer an existing tactic" },
  { value: "setAllocation", label: "Change the scope of a commitment" },
  { value: "moveCommitment", label: "Move a commitment to another period" },
  { value: "changeTeam", label: "Change the contributing team" },
  { value: "capacityException", label: "Approve a capacity exception" },
  { value: "deferProposal", label: "Defer the proposal" },
  { value: "rejectProposal", label: "Reject the proposal" },
];

function ResolutionEditor({ d, decision, value, onChange }: { d: AppData; decision: Decision; value: Resolution; onChange: (r: Resolution) => void }) {
  const opts = useOptions();
  const commitments = d.commitments
    .filter((c) => c.status !== "Rejected" && c.status !== "Deferred")
    .map((c) => ({
      value: c.id,
      label: `${teamName(d, c.teamId)} — ${tacticTitle(d, c.tacticId)} (${c.allocation}%${decision.subject.commitmentIds.includes(c.id) ? ", proposed" : ""})`,
    }));
  const tactics = sortedTactics(d)
    .filter((t) => t.id !== decision.subject.tacticId && t.commitmentStatus === "Committed")
    .map((t) => ({ value: t.id, label: `#${t.rank} ${t.title}` }));
  switch (value.type) {
    case "deferTactic":
      return (
        <>
          <Pick label="Tactic to defer" className="w-full" value={value.tacticId} onChange={(v) => onChange({ ...value, tacticId: v })} options={tactics} />
          <Pick label="Defer to" value={value.toPeriodId} onChange={(v) => onChange({ ...value, toPeriodId: v })} options={opts.openPeriods} />
        </>
      );
    case "setAllocation":
      return (
        <>
          <Pick label="Commitment" className="w-full" value={value.commitmentId} onChange={(v) => onChange({ ...value, commitmentId: v })} options={commitments} />
          <Num label="New capacity" value={value.allocation} onChange={(n) => onChange({ ...value, allocation: n })} />
        </>
      );
    case "moveCommitment":
      return (
        <>
          <Pick label="Commitment" className="w-full" value={value.commitmentId} onChange={(v) => onChange({ ...value, commitmentId: v })} options={commitments} />
          <Pick label="Move to" value={value.toPeriodId} onChange={(v) => onChange({ ...value, toPeriodId: v })} options={opts.openPeriods} />
        </>
      );
    case "changeTeam":
      return (
        <>
          <Pick label="Commitment" className="w-full" value={value.commitmentId} onChange={(v) => onChange({ ...value, commitmentId: v })} options={commitments} />
          <Pick label="New team" value={value.toTeamId} onChange={(v) => onChange({ ...value, toTeamId: v })} options={opts.teams} />
        </>
      );
    case "capacityException":
      return (
        <>
          <Pick label="Team" value={value.teamId} onChange={(v) => onChange({ ...value, teamId: v })} options={opts.teams} />
          <Num label="Exception percent" value={value.percent} onChange={(n) => onChange({ ...value, percent: n })} />
          <Input aria-label="Justification" className="h-8" placeholder="Justification" value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} />
        </>
      );
    case "deferProposal":
      return <Pick label="Defer to" value={value.toPeriodId} onChange={(v) => onChange({ ...value, toPeriodId: v })} options={opts.openPeriods} />;
    case "rejectProposal":
      return <p className="text-xs text-muted-foreground">Existing commitments stay unchanged.</p>;
  }
}

export function ScenarioDialog({ decision, onClose }: { decision: Decision; onClose: () => void }) {
  const d = useData();
  const { user, periodId } = useCurrentUser();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [resolutions, setResolutions] = useState<Resolution[]>([]);
  const next = nextPeriodId(d, periodId) ?? periodId;

  const blank = (type: Resolution["type"]): Resolution => {
    const firstCommitment = decision.subject.commitmentIds[0] ?? d.commitments.find((c) => c.status === "Committed")?.id ?? "";
    const firstTactic = sortedTactics(d).filter((t) => t.id !== decision.subject.tacticId && t.commitmentStatus === "Committed").at(-1)?.id ?? "";
    const firstTeam = d.teams[0]?.id ?? "";
    switch (type) {
      case "deferTactic":
        return { type, tacticId: firstTactic, toPeriodId: next };
      case "setAllocation":
        return { type, commitmentId: firstCommitment, allocation: byId(d.commitments, firstCommitment)?.allocation ?? 0 };
      case "moveCommitment":
        return { type, commitmentId: firstCommitment, toPeriodId: next };
      case "changeTeam":
        return { type, commitmentId: firstCommitment, toTeamId: firstTeam };
      case "capacityException":
        return { type, teamId: firstTeam, periodId, percent: 5, note: "" };
      case "deferProposal":
        return { type, toPeriodId: next };
      case "rejectProposal":
        return { type };
    }
  };

  // Model against a copy: the draft scenario is added to a throwaway dataset, never to saved data.
  const preview = useMemo(() => {
    const draft: DecisionScenario = { id: "draft", decisionId: decision.id, name, description, proposedById: null, resolutions };
    return previewScenario({ ...d, scenarios: [...d.scenarios, draft] }, decision.id, "draft");
  }, [d, decision.id, name, description, resolutions]);

  return (
    <Modal
      wide
      title="Model a scenario"
      description="Combine changes and see the effect before anything is decided. Committed plans stay untouched."
      onClose={onClose}
      submitLabel="Save scenario"
      disabled={!name.trim()}
      onSubmit={() => {
        addScenario(decision.id, { name, description, resolutions }, user?.id ?? null);
        toast.success("Scenario added");
        onClose();
      }}
    >
      <Field label="Scenario name">
        <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      <Field label="Description">
        <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label="Changes in this scenario">
        <div className="grid gap-3">
          {resolutions.map((r, i) => (
            <div key={i} className="grid gap-2 rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">{RESOLUTION_TYPES.find((t) => t.value === r.type)?.label}</span>
                <Button type="button" size="xs" variant="ghost" onClick={() => setResolutions((l) => l.filter((_, n) => n !== i))}>
                  Remove
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <ResolutionEditor d={d} decision={decision} value={r} onChange={(nr) => setResolutions((l) => l.map((x, n) => (n === i ? nr : x)))} />
              </div>
            </div>
          ))}
          <Pick
            label="Add a change"
            placeholder="Add a change…"
            className="w-full sm:w-72"
            value=""
            onChange={(v) => setResolutions((l) => [...l, blank(v as Resolution["type"])])}
            options={RESOLUTION_TYPES}
          />
        </div>
      </Field>
      <Field label="Before and after">
        <div className="rounded-md border p-3">
          <Impact capacityImpact={preview.capacityImpact} changes={preview.changes} />
          {preview.blockers.map((b) => (
            <p key={b} className="mt-2 text-xs text-destructive">
              {b}
            </p>
          ))}
        </div>
      </Field>
    </Modal>
  );
}

export function ScenarioSummary({ scenario }: { scenario: DecisionScenario }) {
  const d = useData();
  if (!scenario.resolutions.length) return <p className="text-xs text-muted-foreground">No changes to other commitments.</p>;
  return (
    <ul className="grid gap-1 text-sm">
      {scenario.resolutions.map((r, i) => (
        <li key={i} className="flex gap-2">
          <span className="text-muted-foreground">–</span>
          {describeResolution(d, r)}
        </li>
      ))}
    </ul>
  );
}

export function ApproveDialog({ decision, scenario, onClose }: { decision: Decision; scenario: DecisionScenario; onClose: () => void }) {
  const [f, setF] = useState({
    rationale: decision.rationale,
    tradeoffs: decision.tradeoffs || scenario.description,
    expectedOutcome: decision.expectedOutcome,
    reviewDate: decision.reviewDate ?? "",
  });
  const [blockers, setBlockers] = useState<string[]>([]);
  return (
    <Modal
      title="Approve decision"
      description={`${decision.title} — scenario “${scenario.name}”. Approving updates rankings, commitments, capacity and operational work together.`}
      onClose={onClose}
      submitLabel="Approve and apply"
      disabled={!f.rationale.trim()}
      onSubmit={() => {
        const result = approveDecision(decision.id, scenario.id, { ...f, reviewDate: f.reviewDate || null });
        if (result.length) return setBlockers(result);
        toast.success("Decision approved and applied");
        onClose();
      }}
    >
      <Field label="Rationale">
        <Textarea rows={3} value={f.rationale} onChange={(e) => setF({ ...f, rationale: e.target.value })} autoFocus />
      </Field>
      <Field label="Accepted tradeoffs">
        <Textarea rows={2} value={f.tradeoffs} onChange={(e) => setF({ ...f, tradeoffs: e.target.value })} />
      </Field>
      <Field label="Expected outcome">
        <Textarea rows={2} value={f.expectedOutcome} onChange={(e) => setF({ ...f, expectedOutcome: e.target.value })} />
      </Field>
      <Field label="Review date">
        <Input type="date" className="w-44" value={f.reviewDate} onChange={(e) => setF({ ...f, reviewDate: e.target.value })} />
      </Field>
      {blockers.map((b) => (
        <p key={b} className="text-xs text-destructive">
          {b}
        </p>
      ))}
    </Modal>
  );
}

export function RejectDialog({ decision, onClose }: { decision: Decision; onClose: () => void }) {
  const { user } = useCurrentUser();
  const [rationale, setRationale] = useState("");
  return (
    <Modal
      title="Reject proposal"
      description={`${decision.title}. Existing commitments stay as they are and the reason is kept in the decision history.`}
      onClose={onClose}
      submitLabel="Reject"
      disabled={!rationale.trim()}
      onSubmit={() => {
        rejectDecision(decision.id, rationale, user?.id ?? "");
        toast.success("Proposal rejected and recorded");
        onClose();
      }}
    >
      <Field label="Rationale">
        <Textarea rows={3} value={rationale} onChange={(e) => setRationale(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

export { Status };
