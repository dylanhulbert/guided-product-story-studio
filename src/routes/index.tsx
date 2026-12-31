import { createFileRoute, Link } from "@tanstack/react-router";
import { Check } from "lucide-react";

import { CapacityBar, CapacityLabel, CapacityLegend, Empty, Meter, Open, PageHeader, Panel, pct, Section, Status } from "@/components/app/ui";
import {
  byId,
  capacity,
  capacityLevel,
  objectiveProgress,
  periodName,
  previewScenario,
  sortedObjectives,
  sortedTactics,
  tacticTitle,
  teamName,
  userName,
} from "@/data/logic";
import { useCurrentUser, useData } from "@/data/store";
import type { AppData, ID } from "@/data/types";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/")({
  head: () => pageHead("Overview", "Strategic objectives, team capacity and decisions awaiting attention across the organization."),
  component: Overview,
});

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-l pl-4 first:border-l-0 first:pl-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular tracking-tight">{value}</p>
      {note ? <p className="mt-0.5 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

function DecisionList({ d, ids }: { d: AppData; ids: ID[] }) {
  if (!ids.length) return <Empty>No decisions are waiting.</Empty>;
  return (
    <ul className="divide-y">
      {ids.map((id) => {
        const x = byId(d.decisions, id);
        if (!x) return null;
        return (
          <li key={id} className="px-4 py-3">
            <Link to="/decisions" search={{ d: id }} className="text-sm font-medium underline-offset-4 hover:text-primary hover:underline">
              {x.title}
            </Link>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {x.trigger} · owner {userName(d, x.ownerId)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** Shown in a person's own organization until the basics of a plan are in place. */
function GettingStarted({ d }: { d: AppData }) {
  const steps = [
    { done: !!d.organizations[0]?.vision, to: "/settings", label: "Describe your vision", hint: "One or two sentences on where the organization is heading." },
    { done: d.objectives.length > 0 && d.measures.length > 0, to: "/strategy", label: "Add strategic objectives and their measures", hint: "What you are trying to achieve, and how you will know." },
    { done: d.teams.length > 0, to: "/teams", label: "Add teams and their capacity", hint: "How much of each quarter every team has for strategic work." },
    { done: d.tactics.length > 0, to: "/tactics", label: "Add and rank tactics", hint: "The approaches you believe will achieve the objectives, in priority order." },
    { done: d.commitments.length > 0, to: "/tactics", label: "Ask teams for contributions", hint: "Open a tactic and request a contribution. Teams accept, counter or decline." },
  ] as const;
  if (steps.every((s) => s.done)) return null;
  return (
    <Section title="Getting started" hint={`${steps.filter((s) => s.done).length} of ${steps.length} done`} className="mb-10">
      <Panel>
        <ol className="divide-y">
          {steps.map((s, i) => (
            <li key={s.label} className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-x-3 px-4 py-3">
              <span className={`mt-0.5 grid size-5 place-items-center rounded-full border text-[10px] tabular ${s.done ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
                {s.done ? <Check className="size-3" /> : i + 1}
              </span>
              <div className="min-w-0">
                <Link to={s.to} className={`text-sm font-medium underline-offset-4 hover:text-primary hover:underline ${s.done ? "text-muted-foreground" : ""}`}>
                  {s.label}
                </Link>
                <p className="mt-0.5 text-xs text-muted-foreground">{s.hint}</p>
              </div>
            </li>
          ))}
        </ol>
      </Panel>
    </Section>
  );
}

function Overview() {
  const { isLeadership, teamId } = useCurrentUser();
  return isLeadership || !teamId ? <LeadershipOverview /> : <TeamOverview teamId={teamId} />;
}

function LeadershipOverview() {
  const d = useData();
  const { periodId } = useCurrentUser();
  const objectives = sortedObjectives(d);
  const tactics = sortedTactics(d);
  const caps = d.teams.map((t) => ({ team: t, cap: capacity(d, t.id, periodId) }));
  const strained = caps.filter((c) => ["over", "full"].includes(capacityLevel(c.cap)));
  const open = d.decisions.filter((x) => x.status === "In Review");
  const attention = tactics.filter((t) => t.executionStatus === "At Risk" || t.executionStatus === "Blocked");
  const deps = d.dependencies.filter((x) => x.kind === "tactic");
  return (
    <>
      <PageHeader title="Overview" description={d.organizations[0]?.vision || d.organizations[0]?.name} />
      {d.organizations[0]?.example ? null : <GettingStarted d={d} />}
      <div className="mb-10 grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
        <Stat label="Objectives on track" value={`${objectives.filter((o) => o.status === "On Track" || o.status === "Achieved").length} of ${objectives.length}`} />
        <Stat label="Tactics committed" value={`${tactics.filter((t) => t.commitmentStatus === "Committed").length} of ${tactics.length}`} note={periodName(d, periodId)} />
        <Stat label="Teams at or over capacity" value={`${strained.length} of ${caps.length}`} note={strained.map((s) => s.team.name).join(", ")} />
        <Stat label="Decisions awaiting" value={String(open.length)} />
      </div>
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Strategic objectives" hint="Outcome is measured against targets. Work completed is shown separately.">
          <Panel className="divide-y">
            {objectives.map((o) => {
              const p = objectiveProgress(d, o.id);
              return (
                <div key={o.id} className="grid gap-2.5 px-4 py-3.5">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                    <Open type="objective" id={o.id} className="truncate text-sm font-medium">
                      {o.title}
                    </Open>
                    <Status value={o.status} />
                  </div>
                  <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-xs text-muted-foreground">
                    <span>Outcome</span>
                    <Meter value={p.outcome} />
                    <span className="tabular text-right">{pct(p.outcome)}</span>
                    <span>Work done</span>
                    <Meter value={p.activity} tone="muted" />
                    <span className="tabular text-right">{pct(p.activity)}</span>
                  </div>
                </div>
              );
            })}
            {objectives.length ? null : <Empty>No strategic objectives yet.</Empty>}
          </Panel>
        </Section>
        <Section title="Organizational capacity" hint={periodName(d, periodId)} action={<Link to="/teams" className="text-xs text-primary hover:underline">Teams &amp; capacity</Link>}>
          <Panel className="divide-y">
            {caps.map(({ team, cap }) => (
              <div key={team.id} className="grid gap-2 px-4 py-3.5">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <Open type="team" id={team.id} className="truncate text-sm font-medium">
                    {team.name}
                  </Open>
                  <CapacityLabel cap={cap} />
                </div>
                <CapacityBar cap={cap} />
              </div>
            ))}
            {caps.length ? (
              <div className="px-4 py-3">
                <CapacityLegend />
              </div>
            ) : (
              <Empty>No teams yet.</Empty>
            )}
          </Panel>
        </Section>
        <Section title="Decisions awaiting leadership">
          <Panel>
            <DecisionList d={d} ids={open.map((x) => x.id)} />
          </Panel>
        </Section>
        <Section title="Tactics needing attention">
          <Panel>
            {attention.length ? (
              <ul className="divide-y">
                {attention.map((t) => (
                  <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
                    <Open type="tactic" id={t.id} className="truncate">
                      #{t.rank} {t.title}
                    </Open>
                    <Status value={t.executionStatus} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No tactics are at risk or blocked.</Empty>
            )}
          </Panel>
        </Section>
        <Section title="Cross-team dependencies" className="lg:col-span-2">
          <Panel>
            <ul className="divide-y">
              {deps.map((x) => (
                <li key={x.id} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-4">
                  <Open type="tactic" id={x.fromId} className="truncate">{tacticTitle(d, x.fromId)}</Open>
                  <span className="text-muted-foreground">
                    depends on <Open type="tactic" id={x.toId} className="text-foreground">{tacticTitle(d, x.toId)}</Open>
                  </span>
                  <span className="text-xs text-muted-foreground">{x.note}</span>
                </li>
              ))}
            </ul>
            {deps.length ? null : <Empty>No dependencies between tactics recorded.</Empty>}
          </Panel>
        </Section>
      </div>
    </>
  );
}

function TeamOverview({ teamId }: { teamId: ID }) {
  const d = useData();
  const { periodId, user } = useCurrentUser();
  const cap = capacity(d, teamId, periodId);
  const mine = d.commitments.filter((c) => c.teamId === teamId && c.status !== "Rejected");
  const current = mine.filter((c) => c.periodId === periodId);
  const needsReply = mine.filter((c) => (c.status === "Proposed" || c.status === "In Negotiation") && c.teamResponse === "Pending");
  const decisions = d.decisions.filter((x) => {
    if (x.status !== "In Review") return false;
    if (x.subject.commitmentIds.some((id) => byId(d.commitments, id)?.teamId === teamId)) return true;
    return d.scenarios.filter((s) => s.decisionId === x.id).some((s) => previewScenario(d, x.id, s.id).affectedTeamIds.includes(teamId));
  });
  const work = d.workItems.filter((w) => current.some((c) => c.id === w.commitmentId) && w.status !== "Done");
  const risks = current.filter((c) => c.risks || c.dependencyNote);
  return (
    <>
      <PageHeader title={teamName(d, teamId)} description={`Team view for ${user?.name ?? ""} · ${periodName(d, periodId)}. Commitments, capacity and the decisions that need this team's input.`} />
      <div className="mb-10 grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
        <Stat label="Committed strategic" value={`${cap.committed}%`} />
        <Stat label="Proposed" value={`${cap.proposed}%`} />
        <Stat label="Remaining capacity" value={`${cap.remaining}%`} note={`after ${cap.operational}% operational, ${cap.reserve}% reserve`} />
        <Stat label="Awaiting your response" value={String(needsReply.length)} />
      </div>
      <div className="mb-10">
        <CapacityBar cap={cap} className="h-3" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <CapacityLegend />
          <CapacityLabel cap={cap} />
        </div>
      </div>
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Proposed contributions awaiting your response">
          <Panel>
            {needsReply.length ? (
              <ul className="divide-y">
                {needsReply.map((c) => (
                  <li key={c.id} className="px-4 py-3">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
                      <Open type="commitment" id={c.id} className="truncate font-medium">{tacticTitle(d, c.tacticId)}</Open>
                      <span className="tabular text-muted-foreground">{c.allocation}% · {periodName(d, c.periodId)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{c.contribution}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Nothing is waiting for a response.</Empty>
            )}
          </Panel>
        </Section>
        <Section title="Decisions requiring team input">
          <Panel>
            <DecisionList d={d} ids={decisions.map((x) => x.id)} />
          </Panel>
        </Section>
        <Section title="Team commitments" hint={periodName(d, periodId)}>
          <Panel>
            {current.length ? (
              <ul className="divide-y">
                {current.map((c) => (
                  <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-3 text-sm">
                    <Open type="commitment" id={c.id} className="truncate">{tacticTitle(d, c.tacticId)}</Open>
                    <span className="tabular text-muted-foreground">{c.allocation}%</span>
                    <Status value={c.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No commitments in this period.</Empty>
            )}
          </Panel>
        </Section>
        <Section title="Open operational work" action={<Link to="/work" search={{ team: teamId }} className="text-xs text-primary hover:underline">All team work</Link>}>
          <Panel>
            {work.length ? (
              <ul className="divide-y">
                {work.map((w) => (
                  <li key={w.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
                    <Open type="work" id={w.id} className="truncate">{w.title}</Open>
                    <Status value={w.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No open work items.</Empty>
            )}
          </Panel>
        </Section>
        <Section title="Risks and dependencies" className="lg:col-span-2">
          <Panel>
            {risks.length ? (
              <ul className="divide-y">
                {risks.map((c) => (
                  <li key={c.id} className="px-4 py-3 text-sm">
                    <Open type="commitment" id={c.id} className="font-medium">{tacticTitle(d, c.tacticId)}</Open>
                    {c.dependencyNote ? <p className="mt-0.5 text-xs text-muted-foreground">Dependency: {c.dependencyNote}</p> : null}
                    {c.risks ? <p className="mt-0.5 text-xs text-muted-foreground">Risk: {c.risks}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No risks or dependencies recorded.</Empty>
            )}
          </Panel>
        </Section>
      </div>
    </>
  );
}
