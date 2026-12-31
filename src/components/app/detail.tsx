import { Link } from "@tanstack/react-router";
import { ChevronRight, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { setExecutionStatus, setWorkStatus } from "@/data/actions";
import {
  byId,
  capacity,
  currentValue,
  measureProgress,
  objectiveProgress,
  pendingDecisionForCommitment,
  pendingDecisionForTactic,
  periodName,
  tacticTitle,
  teamName,
  userName,
} from "@/data/logic";
import { select, useCurrentUser, useData, useStore } from "@/data/store";
import { EXECUTION_STATUSES, WORK_STATUSES, type AppData, type ExecutionStatus, type ID, type Measure, type WorkStatus } from "@/data/types";

import { Catchball } from "./decision-ui";
import { AllocationDialog, CapacityDialog, ContributionDialog, MeasureDialog, ObjectiveDialog, ObservationDialog, TacticDialog, WorkItemDialog } from "./forms";
import { CapacityBar, CapacityLabel, Dot, fmtDate, Meter, Open, pct, Pick, Status, Tag } from "./ui";

function Block({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-t px-5 py-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Head({ kind, title, children }: { kind: string; title: string; children?: ReactNode }) {
  return (
    <div className="px-5 pb-4 pt-5">
      <p className="text-xs text-muted-foreground">{kind}</p>
      <h2 className="mt-1 pr-8 text-lg font-semibold leading-snug tracking-tight">{title}</h2>
      {children ? <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">{children}</div> : null}
    </div>
  );
}

function DecisionLink({ id, children }: { id: ID; children: ReactNode }) {
  return (
    <Link to="/decisions" search={{ d: id }} onClick={() => select(null)} className="text-primary underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}

/** Shows where an item sits between strategic intent and day-to-day work. */
function Trace({ d, tacticId, commitmentId }: { d: AppData; tacticId: ID; commitmentId?: ID | undefined }) {
  const objectives = d.objectiveTactics.filter((r) => r.tacticId === tacticId);
  const commitment = byId(d.commitments, commitmentId);
  return (
    <div className="grid gap-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {objectives.length ? (
          objectives.map((r) => (
            <span key={r.objectiveId} className="inline-flex items-center gap-1.5">
              <Dot strength={r.strength} />
              <Open type="objective" id={r.objectiveId}>
                {byId(d.objectives, r.objectiveId)?.title}
              </Open>
            </span>
          ))
        ) : (
          <span className="text-muted-foreground">No strategic objective linked</span>
        )}
      </div>
      <div className="flex items-center gap-1.5 pl-3">
        <ChevronRight className="size-3.5 text-muted-foreground" />
        <Open type="tactic" id={tacticId}>
          {tacticTitle(d, tacticId)}
        </Open>
      </div>
      {commitment ? (
        <div className="flex items-center gap-1.5 pl-6">
          <ChevronRight className="size-3.5 text-muted-foreground" />
          <Open type="commitment" id={commitment.id}>
            {teamName(d, commitment.teamId)} commitment · {commitment.allocation}%
          </Open>
        </div>
      ) : null}
    </div>
  );
}

function MeasureRow({ d, m, onUpdate }: { d: AppData; m: Measure; onUpdate?: (() => void) | undefined }) {
  return (
    <div className="grid gap-1.5 py-2 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <Open type="measure" id={m.id} className="truncate">
          {m.name}
        </Open>
        <span className="tabular whitespace-nowrap text-xs text-muted-foreground">
          {m.baseline}
          {m.unit} → <span className="font-medium text-foreground">{currentValue(d, m)}{m.unit}</span> / {m.target}
          {m.unit}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <Meter value={measureProgress(d, m)} />
        <span className="tabular w-9 text-right text-xs text-muted-foreground">{pct(measureProgress(d, m))}</span>
        {onUpdate ? (
          <Button size="xs" variant="outline" onClick={onUpdate}>
            Update
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function WorkList({ d, ids }: { d: AppData; ids: ID[] }) {
  const items = d.workItems.filter((w) => ids.includes(w.commitmentId));
  if (!items.length) return <p className="text-sm text-muted-foreground">No operational work yet.</p>;
  return (
    <ul className="grid gap-2 text-sm">
      {items.map((w) => (
        <li key={w.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <Open type="work" id={w.id} className="truncate">
            {w.title}
          </Open>
          <Status value={w.status} />
        </li>
      ))}
    </ul>
  );
}

function ObjectiveView({ id }: { id: ID }) {
  const d = useData();
  const { isLeadership } = useCurrentUser();
  const [dialog, setDialog] = useState<"edit" | "measure" | Measure | null>(null);
  const o = byId(d.objectives, id);
  if (!o) return null;
  const p = objectiveProgress(d, id);
  const relations = d.objectiveTactics.filter((r) => r.objectiveId === id);
  return (
    <>
      <Head kind="Strategic objective" title={o.title}>
        <Status value={o.status} />
        <Tag>{o.priority} priority</Tag>
        {isLeadership ? (
          <Button size="xs" variant="outline" onClick={() => setDialog("edit")}>
            Edit
          </Button>
        ) : null}
      </Head>
      <Block title="Intent">
        <p className="text-sm leading-relaxed">{o.intent}</p>
        <div className="mt-3">
          <Facts
            rows={[
              ["Leader", userName(d, o.leaderId)],
              ["Period", periodName(d, o.periodId)],
              ["Expected outcome", o.expectedOutcome],
            ]}
          />
        </div>
      </Block>
      <Block
        title="Success measures"
        action={
          <Button size="xs" variant="ghost" onClick={() => setDialog("measure")}>
            Add measure
          </Button>
        }
      >
        <div className="divide-y">
          {d.measures.filter((m) => m.objectiveId === id).map((m) => (
            <MeasureRow key={m.id} d={d} m={m} onUpdate={() => setDialog(m)} />
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Outcome achieved {pct(p.outcome)} · work completed {pct(p.activity)} ({p.done} of {p.items} items). Finished work does not mean the outcome moved.
        </p>
      </Block>
      <Block title="Tactics deployed">
        <ul className="grid gap-2 text-sm">
          {relations.map((r) => {
            const t = byId(d.tactics, r.tacticId);
            if (!t) return null;
            return (
              <li key={r.tacticId} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
                <Dot strength={r.strength} />
                <Open type="tactic" id={t.id} className="truncate">
                  #{t.rank} {t.title}
                </Open>
                <Status value={t.executionStatus} />
              </li>
            );
          })}
          {!relations.length ? <li className="text-muted-foreground">No tactics linked yet.</li> : null}
        </ul>
      </Block>
      {dialog === "edit" ? <ObjectiveDialog objective={o} onClose={() => setDialog(null)} /> : null}
      {dialog === "measure" ? <MeasureDialog objectiveId={id} measure={null} onClose={() => setDialog(null)} /> : null}
      {dialog && typeof dialog === "object" ? <ObservationDialog measure={dialog} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function MeasureView({ id }: { id: ID }) {
  const d = useData();
  const [dialog, setDialog] = useState<"edit" | "observe" | null>(null);
  const m = byId(d.measures, id);
  if (!m) return null;
  const obs = d.observations.filter((o) => o.measureId === id).sort((a, b) => b.date.localeCompare(a.date));
  const tactics = d.tacticMeasures.filter((r) => r.measureId === id);
  return (
    <>
      <Head kind="Success measure" title={m.name}>
        <Button size="xs" onClick={() => setDialog("observe")}>
          Update value
        </Button>
        <Button size="xs" variant="outline" onClick={() => setDialog("edit")}>
          Edit
        </Button>
      </Head>
      <Block title="Performance">
        <MeasureRow d={d} m={m} />
        <Facts
          rows={[
            ["Objective", <Open key="o" type="objective" id={m.objectiveId}>{byId(d.objectives, m.objectiveId)?.title}</Open>],
            ["Baseline", `${m.baseline}${m.unit}`],
            ["Target", `${m.target}${m.unit}`],
            ["Current", `${currentValue(d, m)}${m.unit}`],
            ["Better when", m.direction === "increase" ? "Higher" : "Lower"],
          ]}
        />
      </Block>
      <Block title="Tactics expected to move this measure">
        <ul className="grid gap-2 text-sm">
          {tactics.map((r) => (
            <li key={r.tacticId} className="flex items-center gap-2.5">
              <Dot strength={r.strength} />
              <Open type="tactic" id={r.tacticId}>{tacticTitle(d, r.tacticId)}</Open>
            </li>
          ))}
          {!tactics.length ? <li className="text-muted-foreground">No tactics linked.</li> : null}
        </ul>
      </Block>
      <Block title="Observations">
        <ul className="grid gap-2 text-sm">
          {obs.map((o) => (
            <li key={o.id} className="grid grid-cols-[6.5rem_4rem_minmax(0,1fr)] gap-2">
              <span className="text-muted-foreground">{fmtDate(o.date)}</span>
              <span className="tabular font-medium">{o.value}{m.unit}</span>
              <span className="text-muted-foreground">{o.note}</span>
            </li>
          ))}
        </ul>
      </Block>
      {dialog === "observe" ? <ObservationDialog measure={m} onClose={() => setDialog(null)} /> : null}
      {dialog === "edit" ? <MeasureDialog objectiveId={m.objectiveId} measure={m} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function TacticView({ id }: { id: ID }) {
  const d = useData();
  const { isLeadership } = useCurrentUser();
  const [dialog, setDialog] = useState<"edit" | "contribute" | null>(null);
  const t = byId(d.tactics, id);
  if (!t) return null;
  const commitments = d.commitments.filter((c) => c.tacticId === id);
  const pending = pendingDecisionForTactic(d, id);
  const dependsOn = d.dependencies.filter((x) => x.kind === "tactic" && x.fromId === id);
  const requiredBy = d.dependencies.filter((x) => x.kind === "tactic" && x.toId === id);
  const measures = d.tacticMeasures.filter((r) => r.tacticId === id);
  const history = d.decisions.filter((x) => x.subject.tacticId === id || x.appliedChanges.some((c) => c.entityId === id || commitments.some((k) => k.id === c.entityId)));
  return (
    <>
      <Head kind={`Tactic · priority #${t.rank}${t.proposedRank != null ? ` · proposed #${t.proposedRank}` : ""}`} title={t.title}>
        <Status value={t.commitmentStatus} />
        <Status value={t.executionStatus} />
        {isLeadership ? (
          <>
            <Button size="xs" variant="outline" onClick={() => setDialog("edit")}>
              Edit
            </Button>
            <Button size="xs" variant="outline" onClick={() => setDialog("contribute")}>
              Request contribution
            </Button>
          </>
        ) : null}
      </Head>
      {pending ? (
        <div className="mx-5 mb-4 rounded-md border border-warning/50 bg-warning/5 px-3 py-2 text-sm">
          Decision in review: <DecisionLink id={pending.id}>{pending.title}</DecisionLink>
        </div>
      ) : null}
      <Block title="Approach">
        <p className="text-sm leading-relaxed">{t.description}</p>
        <div className="mt-3">
          <Facts
            rows={[
              ["Expected outcome", t.expectedOutcome],
              ["Owner", userName(d, t.ownerId)],
              ["Target period", periodName(d, t.targetPeriodId)],
              [
                "Execution",
                <Pick key="e" label="Execution status" value={t.executionStatus} onChange={(v) => setExecutionStatus(id, v as ExecutionStatus)} options={EXECUTION_STATUSES.map((s) => ({ value: s, label: s }))} />,
              ],
            ]}
          />
        </div>
      </Block>
      <Block title="Strategic intent">
        <Trace d={d} tacticId={id} />
        {measures.length ? (
          <ul className="mt-3 grid gap-1.5 text-sm">
            {measures.map((r) => (
              <li key={r.measureId} className="flex items-center gap-2.5">
                <Dot strength={r.strength} />
                <Open type="measure" id={r.measureId}>{byId(d.measures, r.measureId)?.name}</Open>
              </li>
            ))}
          </ul>
        ) : null}
      </Block>
      <Block title="Team commitments">
        <ul className="grid gap-2 text-sm">
          {commitments.map((c) => (
            <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3">
              <Open type="commitment" id={c.id} className="truncate">{teamName(d, c.teamId)}</Open>
              <span className="tabular text-muted-foreground">{c.allocation}% · {periodName(d, c.periodId)}</span>
              <Status value={c.status} />
            </li>
          ))}
          {!commitments.length ? <li className="text-muted-foreground">No team has been asked to contribute.</li> : null}
        </ul>
      </Block>
      {dependsOn.length || requiredBy.length ? (
        <Block title="Dependencies">
          <ul className="grid gap-2 text-sm">
            {dependsOn.map((x) => (
              <li key={x.id}>
                <span className="text-muted-foreground">Depends on </span>
                <Open type="tactic" id={x.toId}>{tacticTitle(d, x.toId)}</Open>
                {x.note ? <p className="text-xs text-muted-foreground">{x.note}</p> : null}
              </li>
            ))}
            {requiredBy.map((x) => (
              <li key={x.id}>
                <span className="text-muted-foreground">Required by </span>
                <Open type="tactic" id={x.fromId}>{tacticTitle(d, x.fromId)}</Open>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      <Block title="Operational work">
        <WorkList d={d} ids={commitments.map((c) => c.id)} />
      </Block>
      {history.length ? (
        <Block title="Decision history">
          <ul className="grid gap-2 text-sm">
            {history.map((x) => (
              <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                <DecisionLink id={x.id}>{x.title}</DecisionLink>
                <Status value={x.status} />
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      {dialog === "edit" ? <TacticDialog tactic={t} onClose={() => setDialog(null)} /> : null}
      {dialog === "contribute" ? <ContributionDialog tacticId={id} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

function TeamView({ id }: { id: ID }) {
  const d = useData();
  const { periodId, isLeadership, teamId } = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const team = byId(d.teams, id);
  if (!team) return null;
  const cap = capacity(d, id, periodId);
  const base = d.teamCapacities.find((c) => c.teamId === id && c.periodId === periodId);
  const commitments = d.commitments.filter((c) => c.teamId === id && c.periodId === periodId && c.status !== "Rejected");
  return (
    <>
      <Head kind={`Team · ${periodName(d, periodId)}`} title={team.name}>
        <CapacityLabel cap={cap} />
        {isLeadership || teamId === id ? (
          <Button size="xs" variant="outline" onClick={() => setEditing(true)}>
            Edit capacity baseline
          </Button>
        ) : null}
      </Head>
      <Block title="Capacity">
        <CapacityBar cap={cap} />
        <div className="mt-3">
          <Facts
            rows={[
              ["Leader", userName(d, team.leaderId)],
              ["Total", `${cap.total}%`],
              ["Operational", `${cap.operational}% — ${base?.obligations ?? ""}`],
              ["Committed", `${cap.committed}%`],
              ["Proposed", `${cap.proposed}%`],
              ["Reserve", `${cap.reserve}%`],
              ["Remaining", <span key="r" className={cap.remaining < 0 ? "text-destructive" : ""}>{cap.remaining}%</span>],
            ]}
          />
        </div>
      </Block>
      <Block title="Contributions this period">
        <ul className="grid gap-3 text-sm">
          {commitments.map((c) => (
            <li key={c.id}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3">
                <Open type="commitment" id={c.id} className="truncate">{tacticTitle(d, c.tacticId)}</Open>
                <span className="tabular text-muted-foreground">{c.allocation}%</span>
                <Status value={c.status} />
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{c.contribution}</p>
            </li>
          ))}
          {!commitments.length ? <li className="text-muted-foreground">No strategic commitments in this period.</li> : null}
        </ul>
      </Block>
      <Block title="Operational work">
        <WorkList d={d} ids={commitments.map((c) => c.id)} />
      </Block>
      {editing ? <CapacityDialog teamId={id} periodId={periodId} onClose={() => setEditing(false)} /> : null}
    </>
  );
}

function CommitmentView({ id }: { id: ID }) {
  const d = useData();
  const { isLeadership, teamId } = useCurrentUser();
  const [changing, setChanging] = useState(false);
  const c = byId(d.commitments, id);
  if (!c) return null;
  const pending = pendingDecisionForCommitment(d, id);
  const team = byId(d.teams, c.teamId);
  const canChange = (isLeadership || teamId === c.teamId) && (c.status === "Committed" || c.status === "Proposed" || c.status === "In Negotiation");
  return (
    <>
      <Head kind="Team commitment" title={`${team?.name ?? "Team"} → ${tacticTitle(d, c.tacticId)}`}>
        <Status value={c.status} />
        <Tag>Team response: {c.teamResponse}</Tag>
        {canChange ? (
          <Button size="xs" variant="outline" onClick={() => setChanging(true)}>
            Propose allocation change
          </Button>
        ) : null}
      </Head>
      {pending ? (
        <div className="mx-5 mb-4 rounded-md border border-warning/50 bg-warning/5 px-3 py-2 text-sm">
          Awaiting decision: <DecisionLink id={pending.id}>{pending.title}</DecisionLink>
        </div>
      ) : null}
      <Block title="Traces to">
        <Trace d={d} tacticId={c.tacticId} />
      </Block>
      <Block title="Terms">
        <Facts
          rows={[
            ["Team", <Open key="t" type="team" id={c.teamId}>{team?.name}</Open>],
            ["Accountable", userName(d, team?.leaderId ?? null)],
            ["Contribution", c.contribution],
            ["Capacity", `${c.allocation}% of team capacity`],
            ["Period", periodName(d, c.periodId)],
            ["Delivery window", c.deliveryWindow],
            ["Dependencies", c.dependencyNote || "—"],
            ["Risks", c.risks || "—"],
          ]}
        />
      </Block>
      <Block title="Catchball">
        <Catchball commitment={c} />
      </Block>
      <Block title="Operational work">
        <WorkList d={d} ids={[id]} />
      </Block>
      {changing ? <AllocationDialog commitment={c} onClose={() => setChanging(false)} onDecision={() => undefined} /> : null}
    </>
  );
}

function WorkView({ id }: { id: ID }) {
  const d = useData();
  const [editing, setEditing] = useState(false);
  const w = byId(d.workItems, id);
  if (!w) return null;
  const c = byId(d.commitments, w.commitmentId);
  const dependsOn = d.dependencies.filter((x) => x.kind === "work" && x.fromId === id);
  const blocks = d.dependencies.filter((x) => x.kind === "work" && x.toId === id);
  return (
    <>
      <Head kind="Operational work" title={w.title}>
        <Pick label="Status" value={w.status} onChange={(v) => setWorkStatus(id, v as WorkStatus)} options={WORK_STATUSES.map((s) => ({ value: s, label: s }))} />
        <Button size="xs" variant="outline" onClick={() => setEditing(true)}>
          Edit
        </Button>
      </Head>
      <Block title="Why this work exists">
        {c ? <Trace d={d} tacticId={c.tacticId} commitmentId={c.id} /> : <p className="text-sm text-muted-foreground">No parent commitment.</p>}
      </Block>
      <Block title="Details">
        <Facts
          rows={[
            ["Responsible team", c ? <Open key="t" type="team" id={c.teamId}>{teamName(d, c.teamId)}</Open> : "—"],
            ["Owner", w.owner || "—"],
            ["Target date", fmtDate(w.targetDate)],
            ["Deliverable", w.deliverable || "—"],
            ["Description", w.description || "—"],
          ]}
        />
      </Block>
      {dependsOn.length || blocks.length ? (
        <Block title="Dependencies">
          <ul className="grid gap-2 text-sm">
            {dependsOn.map((x) => (
              <li key={x.id}>
                <span className="text-muted-foreground">Depends on </span>
                <Open type="work" id={x.toId}>{byId(d.workItems, x.toId)?.title}</Open>
                {x.note ? <p className="text-xs text-muted-foreground">{x.note}</p> : null}
              </li>
            ))}
            {blocks.map((x) => (
              <li key={x.id}>
                <span className="text-muted-foreground">Needed by </span>
                <Open type="work" id={x.fromId}>{byId(d.workItems, x.fromId)?.title}</Open>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      {editing ? <WorkItemDialog item={w} onClose={() => setEditing(false)} /> : null}
    </>
  );
}

/** One contextual panel for every entity, opened from any screen. */
export function DetailPanel() {
  const { selection } = useStore();
  useEffect(() => {
    if (!selection) return;
    const onKey = (e: KeyboardEvent) => {
      // Leave Escape to an open dialog or menu.
      if (e.key === "Escape" && !document.querySelector('[role="dialog"][data-state="open"], [role="listbox"], [role="menu"]')) select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection]);
  if (!selection) return null;
  const { type, id } = selection;
  return (
    <aside aria-label="Details" className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l bg-card shadow-xl sm:w-[460px]">
      <button
        type="button"
        aria-label="Close details"
        onClick={() => select(null)}
        className="absolute right-3 top-4 z-10 cursor-pointer rounded-sm p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
      <div className="flex-1 overflow-y-auto pb-8" key={`${type}${id}`}>
        {type === "objective" ? <ObjectiveView id={id} /> : null}
        {type === "measure" ? <MeasureView id={id} /> : null}
        {type === "tactic" ? <TacticView id={id} /> : null}
        {type === "team" ? <TeamView id={id} /> : null}
        {type === "commitment" ? <CommitmentView id={id} /> : null}
        {type === "work" ? <WorkView id={id} /> : null}
      </div>
    </aside>
  );
}
