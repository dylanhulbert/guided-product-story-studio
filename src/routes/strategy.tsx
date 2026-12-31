import { createFileRoute } from "@tanstack/react-router";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Pencil } from "lucide-react";
import { useState } from "react";

import { MeasureDialog, ObjectiveDialog } from "@/components/app/forms";
import { Dot, Meter, Open, PageHeader, Panel, pct, Section, Status, Tag } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { archiveObjective, moveObjective } from "@/data/actions";
import { byId, currentValue, measureProgress, periodName, sortedObjectives, teamName, userName } from "@/data/logic";
import { useCurrentUser, useData } from "@/data/store";
import type { Objective } from "@/data/types";
import { pageHead } from "@/lib/head";
import { patchSearch, searchOf } from "@/lib/search";

export const Route = createFileRoute("/strategy")({
  validateSearch: searchOf(["view", "archived"] as const),
  head: () => pageHead("Strategy", "Vision, strategic objectives and the measures that show whether they are being achieved."),
  component: Strategy,
});

function Strategy() {
  const d = useData();
  const { isLeadership } = useCurrentUser();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [dialog, setDialog] = useState<Objective | "new" | { measureFor: string } | null>(null);
  const showArchived = search.archived === "1";
  const objectives = sortedObjectives(d, showArchived);
  const active = objectives.filter((o) => !o.archived);
  const org = d.organizations[0];
  const set = (key: "view" | "archived", value: string | null) => void navigate({ to: ".", search: (prev) => patchSearch(prev, key, value), replace: true });

  return (
    <>
      <PageHeader
        title="Strategy"
        description="What the organization is trying to achieve, and how it will know."
        actions={
          isLeadership ? (
            <Button size="sm" onClick={() => setDialog("new")}>
              New objective
            </Button>
          ) : null
        }
      />
      <Panel className="mb-8 px-5 py-4">
        <p className="text-xs text-muted-foreground">{org?.name} · Vision</p>
        <p className="mt-1.5 max-w-3xl text-base leading-relaxed">{org?.vision}</p>
      </Panel>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={search.view === "hierarchy" ? "hierarchy" : "objectives"} onValueChange={(v) => set("view", v === "hierarchy" ? v : null)}>
          <TabsList>
            <TabsTrigger value="objectives">Objectives</TabsTrigger>
            <TabsTrigger value="hierarchy">Hierarchy</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button size="sm" variant="ghost" onClick={() => set("archived", showArchived ? null : "1")}>
          {showArchived ? "Hide archived" : "Show archived"}
        </Button>
      </div>

      {search.view === "hierarchy" ? (
        <Hierarchy />
      ) : (
        <div className="grid gap-5">
          {objectives.map((o) => {
            const index = active.findIndex((x) => x.id === o.id);
            const measures = d.measures.filter((m) => m.objectiveId === o.id);
            const relations = d.objectiveTactics.filter((r) => r.objectiveId === o.id);
            return (
              <Panel key={o.id} className={o.archived ? "opacity-60" : ""}>
                <div className="grid gap-4 px-5 py-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-8">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <span className="tabular text-xs text-muted-foreground">{o.archived ? "Archived" : `Objective ${index + 1}`}</span>
                      <Status value={o.status} />
                      <Tag>{o.priority} priority</Tag>
                    </div>
                    <Open type="objective" id={o.id} className="mt-1.5 block text-base font-semibold tracking-tight">
                      {o.title}
                    </Open>
                    <p className="mt-1.5 text-sm text-muted-foreground">{o.description}</p>
                    <p className="mt-3 text-sm leading-relaxed">
                      <span className="text-muted-foreground">Intent. </span>
                      {o.intent}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed">
                      <span className="text-muted-foreground">Expected outcome. </span>
                      {o.expectedOutcome}
                    </p>
                    <p className="mt-3 text-xs text-muted-foreground">
                      {userName(d, o.leaderId)} · {periodName(d, o.periodId)}
                    </p>
                    {isLeadership ? (
                      <div className="mt-3 flex flex-wrap gap-1">
                        <Button size="xs" variant="outline" onClick={() => setDialog(o)}>
                          <Pencil /> Edit
                        </Button>
                        {!o.archived ? (
                          <>
                            <Button size="icon-xs" variant="outline" aria-label={`Move ${o.title} up`} disabled={index <= 0} onClick={() => moveObjective(o.id, -1)}>
                              <ArrowUp />
                            </Button>
                            <Button size="icon-xs" variant="outline" aria-label={`Move ${o.title} down`} disabled={index === active.length - 1} onClick={() => moveObjective(o.id, 1)}>
                              <ArrowDown />
                            </Button>
                          </>
                        ) : null}
                        <Button size="xs" variant="outline" onClick={() => archiveObjective(o.id, !o.archived)}>
                          {o.archived ? <ArchiveRestore /> : <Archive />} {o.archived ? "Restore" : "Archive"}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Success measures</p>
                      {isLeadership ? (
                        <Button size="xs" variant="ghost" onClick={() => setDialog({ measureFor: o.id })}>
                          Add measure
                        </Button>
                      ) : null}
                    </div>
                    <table className="mt-1 w-full text-sm">
                      <thead className="text-left text-xs text-muted-foreground">
                        <tr>
                          <th className="py-1.5 font-normal">Measure</th>
                          <th className="py-1.5 text-right font-normal">Baseline</th>
                          <th className="py-1.5 text-right font-normal">Current</th>
                          <th className="py-1.5 text-right font-normal">Target</th>
                        </tr>
                      </thead>
                      <tbody>
                        {measures.map((m) => (
                          <tr key={m.id} className="border-t align-top">
                            <td className="py-2 pr-3">
                              <Open type="measure" id={m.id}>{m.name}</Open>
                              <div className="mt-1.5 flex items-center gap-2">
                                <Meter value={measureProgress(d, m)} />
                                <span className="tabular w-8 text-right text-xs text-muted-foreground">{pct(measureProgress(d, m))}</span>
                              </div>
                            </td>
                            <td className="tabular py-2 text-right text-muted-foreground">{m.baseline}{m.unit}</td>
                            <td className="tabular py-2 text-right font-medium">{currentValue(d, m)}{m.unit}</td>
                            <td className="tabular py-2 text-right text-muted-foreground">{m.target}{m.unit}</td>
                          </tr>
                        ))}
                        {!measures.length ? (
                          <tr className="border-t">
                            <td colSpan={4} className="py-3 text-sm text-muted-foreground">No measures yet. Add one to track outcome.</td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                    <p className="mt-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">Tactics</p>
                    <ul className="mt-2 grid gap-1.5 text-sm">
                      {relations.map((r) => {
                        const t = byId(d.tactics, r.tacticId);
                        return t ? (
                          <li key={t.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
                            <Dot strength={r.strength} />
                            <Open type="tactic" id={t.id} className="truncate">{t.title}</Open>
                            <Status value={t.executionStatus} />
                          </li>
                        ) : null;
                      })}
                      {!relations.length ? <li className="text-muted-foreground">No tactics linked yet.</li> : null}
                    </ul>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
      {dialog === "new" ? <ObjectiveDialog objective={null} onClose={() => setDialog(null)} /> : null}
      {dialog && typeof dialog === "object" && "id" in dialog ? <ObjectiveDialog objective={dialog} onClose={() => setDialog(null)} /> : null}
      {dialog && typeof dialog === "object" && "measureFor" in dialog ? <MeasureDialog objectiveId={dialog.measureFor} measure={null} onClose={() => setDialog(null)} /> : null}
    </>
  );
}

/** Organization → Vision → Objectives → Tactics → Team commitments → Operational work. */
function Hierarchy() {
  const d = useData();
  const org = d.organizations[0];
  const line = "border-l pl-4 ml-1.5";
  return (
    <Section title="Strategy to work" hint="Open any level to follow it down to the work, or open an item to trace it back up.">
      <Panel className="px-5 py-4 text-sm">
        <p className="font-medium">{org?.name}</p>
        <div className={`${line} mt-2`}>
          <p className="text-muted-foreground">Vision</p>
          <p className="mt-0.5 max-w-3xl">{org?.vision}</p>
          <div className="mt-3 grid gap-1">
            {sortedObjectives(d).map((o) => (
              <details key={o.id} open className={line}>
                <summary className="cursor-pointer py-1 marker:text-muted-foreground">
                  <span className="mr-2 text-xs text-muted-foreground">Objective</span>
                  <Open type="objective" id={o.id} className="font-medium">{o.title}</Open>
                </summary>
                {d.objectiveTactics.filter((r) => r.objectiveId === o.id).map((r) => {
                  const t = byId(d.tactics, r.tacticId);
                  if (!t) return null;
                  const commitments = d.commitments.filter((c) => c.tacticId === t.id && c.status !== "Rejected");
                  return (
                    <details key={t.id} className={line}>
                      <summary className="cursor-pointer py-1 marker:text-muted-foreground">
                        <span className="mr-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Dot strength={r.strength} /> Tactic
                        </span>
                        <Open type="tactic" id={t.id}>{t.title}</Open>
                      </summary>
                      {commitments.map((c) => {
                        const items = d.workItems.filter((w) => w.commitmentId === c.id);
                        return (
                          <details key={c.id} className={line}>
                            <summary className="cursor-pointer py-1 marker:text-muted-foreground">
                              <span className="mr-2 text-xs text-muted-foreground">Commitment</span>
                              <Open type="commitment" id={c.id}>{teamName(d, c.teamId)} · {c.allocation}%</Open>
                              <Status value={c.status} className="ml-3" />
                            </summary>
                            <ul className={`${line} grid gap-1 py-1`}>
                              {items.map((w) => (
                                <li key={w.id} className="flex flex-wrap items-center gap-x-3">
                                  <span className="text-xs text-muted-foreground">Work</span>
                                  <Open type="work" id={w.id}>{w.title}</Open>
                                  <Status value={w.status} />
                                </li>
                              ))}
                              {!items.length ? <li className="text-muted-foreground">No operational work yet.</li> : null}
                            </ul>
                          </details>
                        );
                      })}
                      {!commitments.length ? <p className={`${line} py-1 text-muted-foreground`}>No team commitments.</p> : null}
                    </details>
                  );
                })}
              </details>
            ))}
          </div>
        </div>
      </Panel>
    </Section>
  );
}
