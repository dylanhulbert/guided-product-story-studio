import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { ApproveDialog, Impact, ProposeTacticDialog, RejectDialog, ScenarioDialog, ScenarioSummary } from "@/components/app/decision-ui";
import { CapacityBar, Dot, Empty, fmtDate, Open, PageHeader, Panel, Section, Status, Tag } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { deleteScenario, generateScenarios } from "@/data/actions";
import { byId, capacity, conflicts, periodName, previewScenario, teamName, userName } from "@/data/logic";
import { useCurrentUser, useData } from "@/data/store";
import type { AppData, Decision, DecisionScenario, ID } from "@/data/types";
import { pageHead } from "@/lib/head";
import { patchSearch, searchOf } from "@/lib/search";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/decisions")({
  validateSearch: searchOf(["d", "tab"] as const),
  head: () => pageHead("Decision Center", "Introduce tactics, model tradeoffs against finite capacity, approve decisions and keep a permanent record of why."),
  component: Decisions,
});

const KIND = { new_tactic: "New tactic", priority_change: "Priority change", commitment: "Commitment" } as const;

function Decisions() {
  const d = useData();
  const { isLeadership } = useCurrentUser();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [proposing, setProposing] = useState(false);
  const sorted = [...d.decisions].sort((a, b) => (b.decidedAt ?? b.createdAt).localeCompare(a.decidedAt ?? a.createdAt));
  const open = sorted.filter((x) => x.status === "In Review");
  const history = sorted.filter((x) => x.status !== "In Review");
  const explicit = byId(d.decisions, search.d);
  const tab = search.tab === "history" || (!search.tab && explicit && explicit.status !== "In Review") ? "history" : "open";
  const list = tab === "history" ? history : open;
  const shown = explicit ?? list[0];
  const show = (id: ID | null) => void navigate({ to: ".", search: (prev) => patchSearch(prev, "d", id) });

  return (
    <>
      <PageHeader
        title="Decision Center"
        description="Every new commitment must fit within available capacity or explicitly change an existing one. Decisions are modelled here before anything changes."
        actions={
          isLeadership ? (
            <Button size="sm" onClick={() => setProposing(true)}>
              Propose new tactic
            </Button>
          ) : null
        }
      />
      <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className={cn("min-w-0", search.d && "hidden lg:block")}>
          <Tabs value={tab} onValueChange={(v) => void navigate({ to: ".", search: { tab: v } })}>
            <TabsList className="w-full">
              <TabsTrigger value="open" className="flex-1">In review · {open.length}</TabsTrigger>
              <TabsTrigger value="history" className="flex-1">History · {history.length}</TabsTrigger>
            </TabsList>
          </Tabs>
          <Panel className="mt-3">
            {list.length ? (
              <ul className="divide-y">
                {list.map((x) => (
                  <li key={x.id}>
                    <button
                      type="button"
                      onClick={() => show(x.id)}
                      aria-current={shown?.id === x.id}
                      className={cn("grid w-full cursor-pointer gap-1.5 px-4 py-3 text-left hover:bg-muted/50", shown?.id === x.id && "lg:bg-accent/60")}
                    >
                      <span className="text-sm font-medium leading-snug">{x.title}</span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <Status value={x.status} />
                        {KIND[x.kind]} · {fmtDate(x.decidedAt ?? x.createdAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>{tab === "open" ? "No decisions are in review." : "No decisions recorded yet."}</Empty>
            )}
          </Panel>
        </div>
        <div className={cn("min-w-0", !search.d && "hidden lg:block")}>
          {search.d ? (
            <Link to="/decisions" className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground lg:hidden">
              <ArrowLeft className="size-3.5" /> All decisions
            </Link>
          ) : null}
          {shown ? <DecisionDetail key={shown.id} d={d} decision={shown} /> : <Empty>Select a decision.</Empty>}
        </div>
      </div>
      {proposing ? <ProposeTacticDialog onClose={() => setProposing(false)} onCreated={show} /> : null}
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-0.5 text-sm">{children}</div>
    </div>
  );
}

function DecisionDetail({ d, decision }: { d: AppData; decision: Decision }) {
  const { isLeadership } = useCurrentUser();
  const [dialog, setDialog] = useState<"scenario" | "reject" | DecisionScenario | null>(null);
  const inReview = decision.status === "In Review";
  const scenarios = d.scenarios.filter((s) => s.decisionId === decision.id);
  const tactic = byId(d.tactics, decision.subject.tacticId);
  const subject = decision.subject.commitmentIds.map((id) => byId(d.commitments, id)).filter((c) => !!c);
  const short = inReview ? conflicts(d, decision) : [];
  const previews = useMemo(
    () => new Map(inReview ? scenarios.map((s) => [s.id, previewScenario(d, decision.id, s.id)] as const) : []),
    [d, decision.id, inReview],
  );
  const chosen = byId(d.scenarios, decision.chosenScenarioId);

  const tacticIds = new Set<ID>(decision.subject.tacticId ? [decision.subject.tacticId] : []);
  const teamIds = new Set<ID>(subject.map((c) => c.teamId));
  previews.forEach((p) => {
    p.affectedTacticIds.forEach((id) => tacticIds.add(id));
    p.affectedTeamIds.forEach((id) => teamIds.add(id));
  });
  for (const c of decision.appliedChanges) {
    if (c.entity === "tactic") tacticIds.add(c.entityId);
    const com = c.entity === "commitment" ? byId(d.commitments, c.entityId) : undefined;
    if (com) {
      tacticIds.add(com.tacticId);
      teamIds.add(com.teamId);
    }
  }
  decision.capacityImpact.forEach((i) => teamIds.add(i.teamId));
  const objectiveIds = [...new Set(d.objectiveTactics.filter((r) => tacticIds.has(r.tacticId)).map((r) => r.objectiveId))];

  return (
    <div className="grid gap-8">
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Status value={decision.status} />
          <Tag>{KIND[decision.kind]}</Tag>
        </div>
        <h2 className="mt-2 text-xl font-semibold leading-snug tracking-tight">{decision.title}</h2>
        {decision.description ? <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{decision.description}</p> : null}
        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Fact label="Trigger">{decision.trigger}</Fact>
          <Fact label="Decision owner">{userName(d, decision.ownerId)}</Fact>
          <Fact label="Opened">{fmtDate(decision.createdAt)}</Fact>
          <Fact label={inReview ? "Proposed priority" : "Decided"}>
            {inReview ? (decision.subject.proposedRank != null ? `#${decision.subject.proposedRank}` : "No change") : fmtDate(decision.decidedAt)}
          </Fact>
        </div>
        {inReview && decision.rationale ? (
          <div className="mt-4">
            <Fact label="Strategic rationale">{decision.rationale}</Fact>
          </div>
        ) : null}
      </div>

      {!inReview ? (
        <Section title="Decision record" hint="Kept permanently, with the state before and after.">
          <Panel className="grid gap-5 px-5 py-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Fact label="Outcome">{chosen ? chosen.name : decision.status}</Fact>
              <Fact label="Review date">{fmtDate(decision.reviewDate)}</Fact>
              <Fact label="Rationale">{decision.rationale || "—"}</Fact>
              <Fact label="Accepted tradeoffs">{decision.tradeoffs || "—"}</Fact>
              <Fact label="Expected outcome">{decision.expectedOutcome || "—"}</Fact>
              <Fact label="Alternatives considered">
                {scenarios.filter((s) => s.id !== chosen?.id).map((s) => s.name).join(" · ") || "None recorded"}
              </Fact>
            </div>
            <div className="border-t pt-4">
              <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">What changed</p>
              <Impact capacityImpact={decision.capacityImpact} changes={decision.appliedChanges} />
            </div>
          </Panel>
        </Section>
      ) : null}

      <Section title="Affected">
        <div className="grid gap-4 sm:grid-cols-3">
          <Fact label="Strategic objectives">
            <ul className="grid gap-1">
              {objectiveIds.map((id) => (
                <li key={id}><Open type="objective" id={id}>{byId(d.objectives, id)?.title}</Open></li>
              ))}
              {!objectiveIds.length ? <li className="text-muted-foreground">—</li> : null}
            </ul>
          </Fact>
          <Fact label="Tactics">
            <ul className="grid gap-1">
              {[...tacticIds].map((id) => (
                <li key={id} className="flex items-center gap-2">
                  {id === decision.subject.tacticId ? <Dot strength="primary" /> : <Dot strength="secondary" />}
                  <Open type="tactic" id={id}>{byId(d.tactics, id)?.title}</Open>
                </li>
              ))}
              {!tacticIds.size ? <li className="text-muted-foreground">—</li> : null}
            </ul>
          </Fact>
          <Fact label="Teams">
            <ul className="grid gap-1">
              {[...teamIds].map((id) => (
                <li key={id}><Open type="team" id={id}>{teamName(d, id)}</Open></li>
              ))}
              {!teamIds.size ? <li className="text-muted-foreground">—</li> : null}
            </ul>
          </Fact>
        </div>
      </Section>

      {short.length ? (
        <Section title="Capacity impact" hint="What the proposal asks of each team against what the team has left. Nothing has been committed.">
          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-normal">Team</th>
                  <th className="w-[32%] py-2.5 font-normal">Current capacity</th>
                  <th className="px-3 py-2.5 text-right font-normal">Requested</th>
                  <th className="px-3 py-2.5 text-right font-normal">Available</th>
                  <th className="px-4 py-2.5 text-right font-normal">Result</th>
                </tr>
              </thead>
              <tbody>
                {short.map((c) => (
                  <tr key={`${c.teamId}${c.periodId}`} className="border-t">
                    <td className="px-4 py-3">
                      <Open type="team" id={c.teamId} className="font-medium">{teamName(d, c.teamId)}</Open>
                      <p className="text-xs text-muted-foreground">{periodName(d, c.periodId)}</p>
                    </td>
                    <td className="py-3"><CapacityBar cap={capacity(d, c.teamId, c.periodId)} /></td>
                    <td className="tabular px-3 py-3 text-right">{c.requested}%</td>
                    <td className="tabular px-3 py-3 text-right text-muted-foreground">{Math.max(0, c.available)}%</td>
                    <td className={cn("tabular whitespace-nowrap px-4 py-3 text-right font-medium", c.deficit ? "text-destructive" : "text-success")}>
                      {c.deficit ? `${c.deficit}% deficit` : "Fits"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </Section>
      ) : null}

      {subject.length ? (
        <Section title="Catchball" hint="Each contributing team reviews the intent and answers for itself.">
          <Panel>
            <ul className="divide-y">
              {subject.map((c) => {
                const last = d.messages.filter((m) => m.commitmentId === c.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
                return (
                  <li key={c.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <span className="font-medium">{teamName(d, c.teamId)}</span>
                        <span className="tabular text-muted-foreground">{c.allocation}% · {periodName(d, c.periodId)}</span>
                        <Status value={c.teamResponse} />
                        {c.status === "Committed" ? <Status value={c.status} /> : null}
                      </div>
                      {last ? <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{userName(d, last.authorId)}: {last.body}</p> : null}
                    </div>
                    <Open type="commitment" id={c.id} className="text-xs text-primary">Open conversation</Open>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </Section>
      ) : null}

      <Section
        title={inReview ? "Scenarios" : "Scenarios considered"}
        hint={inReview ? "Each scenario is modelled against a copy. Committed plans change only when one is approved." : undefined}
        action={
          inReview ? (
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const n = generateScenarios(decision.id);
                  if (n) toast.success(`${n} ${n === 1 ? "option" : "options"} added`);
                  else toast("No further options to suggest", { description: "There is no capacity conflict, or every suggestion is already listed." });
                }}
              >
                Suggest options
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDialog("scenario")}>
                Model a scenario
              </Button>
            </div>
          ) : null
        }
      >
        <div className="grid gap-4">
          {scenarios.map((s) => {
            const p = previews.get(s.id);
            return (
              <Panel key={s.id} className={cn("grid gap-4 px-5 py-4", chosen?.id === s.id && "border-primary/50")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{s.name}</h3>
                      {chosen?.id === s.id ? <Tag className="border-primary/50 text-primary">Chosen</Tag> : null}
                      {p && !p.blockers.length ? <Tag>Fits capacity</Tag> : null}
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{s.description}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{s.proposedById ? `Proposed by ${userName(d, s.proposedById)}` : "Suggested by Leveler Ops"}</p>
                  </div>
                  {inReview ? (
                    <div className="flex shrink-0 gap-2">
                      <Button size="sm" variant="ghost" onClick={() => deleteScenario(s.id)}>
                        Remove
                      </Button>
                      {isLeadership ? (
                        <Button size="sm" disabled={!!p?.blockers.length} onClick={() => setDialog(s)}>
                          Approve
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <ScenarioSummary scenario={s} />
                {p ? (
                  <div className="border-t pt-4">
                    <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">Before and after</p>
                    <Impact capacityImpact={p.capacityImpact} changes={p.changes} />
                    {p.blockers.map((b) => (
                      <p key={b} className="mt-2 text-xs text-destructive">Cannot approve yet: {b}</p>
                    ))}
                  </div>
                ) : null}
              </Panel>
            );
          })}
          {!scenarios.length ? (
            <Panel>
              <Empty>{inReview ? "No scenarios yet. Ask for suggestions or model your own." : "No scenarios were recorded."}</Empty>
            </Panel>
          ) : null}
        </div>
        {inReview ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {isLeadership ? "Approving applies the scenario to rankings, commitments, capacity and operational work in one step." : "Only leadership can approve. Teams can model scenarios and respond through catchball."}
            </p>
            {isLeadership ? (
              <Button size="sm" variant="outline" onClick={() => setDialog("reject")}>
                Reject proposal
              </Button>
            ) : null}
          </div>
        ) : null}
      </Section>

      {tactic && inReview ? (
        <p className="text-xs text-muted-foreground">
          Subject tactic: <Open type="tactic" id={tactic.id} className="text-primary">{tactic.title}</Open>
        </p>
      ) : null}
      {dialog === "scenario" ? <ScenarioDialog decision={decision} onClose={() => setDialog(null)} /> : null}
      {dialog === "reject" ? <RejectDialog decision={decision} onClose={() => setDialog(null)} /> : null}
      {dialog && typeof dialog === "object" ? <ApproveDialog decision={decision} scenario={dialog} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
