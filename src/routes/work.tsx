import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { WorkItemDialog } from "@/components/app/forms";
import { Dot, Empty, Filter, fmtDate, Open, PageHeader, Panel, Pick, Status } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { setWorkStatus } from "@/data/actions";
import { byId, periodName, sortedObjectives, sortedTactics, tacticTitle, teamName } from "@/data/logic";
import { useCurrentUser, useData } from "@/data/store";
import { WORK_STATUSES, type WorkStatus } from "@/data/types";
import { pageHead } from "@/lib/head";
import { patchSearch, searchOf } from "@/lib/search";

const KEYS = ["view", "team", "tactic", "objective", "period"] as const;

export const Route = createFileRoute("/work")({
  validateSearch: searchOf(KEYS),
  head: () => pageHead("Operational Work", "The work that delivers approved team commitments, each item traceable back to its strategic intent."),
  component: Work,
});

const STATUS_OPTIONS = WORK_STATUSES.map((s) => ({ value: s, label: s }));

function Work() {
  const d = useData();
  const { periodId: sessionPeriod } = useCurrentUser();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [creating, setCreating] = useState(false);
  const set = (key: (typeof KEYS)[number], value: string | null) => void navigate({ to: ".", search: (prev) => patchSearch(prev, key, value), replace: true });
  const periodId = search.period ?? sessionPeriod;

  const rows = d.workItems
    .map((w) => ({ w, c: byId(d.commitments, w.commitmentId) }))
    .filter(({ c }) => {
      if (!c) return false;
      if (c.periodId !== periodId) return false;
      if (search.team && c.teamId !== search.team) return false;
      if (search.tactic && c.tacticId !== search.tactic) return false;
      if (search.objective && !d.objectiveTactics.some((r) => r.tacticId === c.tacticId && r.objectiveId === search.objective)) return false;
      return true;
    })
    .sort((a, b) => a.w.targetDate.localeCompare(b.w.targetDate));

  return (
    <>
      <PageHeader
        title="Operational Work"
        description={`Work items for ${periodName(d, periodId)}. Each one belongs to a team commitment, which belongs to a tactic, which serves a strategic objective.`}
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            New work item
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={search.view === "board" ? "board" : "table"} onValueChange={(v) => set("view", v === "board" ? v : null)}>
          <TabsList>
            <TabsTrigger value="table">Table</TabsTrigger>
            <TabsTrigger value="board">Board</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex-1" />
        <Filter label="Team" value={search.team} onChange={(v) => set("team", v)} options={d.teams.map((t) => ({ value: t.id, label: t.name }))} />
        <Filter label="Tactic" value={search.tactic} onChange={(v) => set("tactic", v)} options={sortedTactics(d).map((t) => ({ value: t.id, label: t.title }))} />
        <Filter label="Objective" value={search.objective} onChange={(v) => set("objective", v)} options={sortedObjectives(d).map((o) => ({ value: o.id, label: o.title }))} />
        <Filter label="Period" value={periodId} onChange={(v) => set("period", v)} options={d.periods.map((p) => ({ value: p.id, label: p.name }))} />
      </div>

      {search.view === "board" ? (
        <div className="grid gap-4 overflow-x-auto pb-2 sm:grid-flow-col sm:auto-cols-[minmax(230px,1fr)]">
          {WORK_STATUSES.map((status) => {
            const items = rows.filter((r) => r.w.status === status);
            return (
              <div key={status} className="min-w-0">
                <div className="mb-2 flex items-center justify-between px-1">
                  <Status value={status} className="font-medium" />
                  <span className="tabular text-xs text-muted-foreground">{items.length}</span>
                </div>
                <div className="grid gap-2">
                  {items.map(({ w, c }) => (
                    <Panel key={w.id} className="grid gap-2 px-3 py-2.5">
                      <Open type="work" id={w.id} className="text-sm font-medium leading-snug">{w.title}</Open>
                      <p className="text-xs text-muted-foreground">
                        {teamName(d, c?.teamId ?? null)} · {tacticTitle(d, c?.tacticId ?? null)}
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">{fmtDate(w.targetDate)}</span>
                        <Pick label={`Status of ${w.title}`} className="h-7 min-w-28" value={w.status} onChange={(v) => setWorkStatus(w.id, v as WorkStatus)} options={STATUS_OPTIONS} />
                      </div>
                    </Panel>
                  ))}
                  {!items.length ? <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">None</p> : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Panel className="overflow-x-auto">
          {rows.length ? (
            <table className="w-full min-w-[1040px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  {["Work item", "Team", "Tactic", "Strategic objectives", "Owner", "Target", "Status"].map((h) => (
                    <th key={h} className="px-4 py-2.5 font-normal">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ w, c }) => (
                  <tr key={w.id} className="border-t align-top">
                    <td className="px-4 py-3">
                      <Open type="work" id={w.id} className="font-medium">{w.title}</Open>
                      <p className="mt-0.5 text-xs text-muted-foreground">{w.deliverable}</p>
                    </td>
                    <td className="px-4 py-3">{c ? <Open type="team" id={c.teamId}>{teamName(d, c.teamId)}</Open> : null}</td>
                    <td className="px-4 py-3">{c ? <Open type="tactic" id={c.tacticId}>{tacticTitle(d, c.tacticId)}</Open> : null}</td>
                    <td className="px-4 py-3">
                      <ul className="grid gap-1">
                        {d.objectiveTactics.filter((r) => r.tacticId === c?.tacticId).map((r) => (
                          <li key={r.objectiveId} className="flex items-center gap-2">
                            <Dot strength={r.strength} />
                            <Open type="objective" id={r.objectiveId} className="truncate">{byId(d.objectives, r.objectiveId)?.title}</Open>
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{w.owner}</td>
                    <td className="tabular whitespace-nowrap px-4 py-3 text-muted-foreground">{fmtDate(w.targetDate)}</td>
                    <td className="px-4 py-2">
                      <Pick label={`Status of ${w.title}`} className="min-w-32" value={w.status} onChange={(v) => setWorkStatus(w.id, v as WorkStatus)} options={STATUS_OPTIONS} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No work items match these filters.</Empty>
          )}
        </Panel>
      )}
      {creating ? <WorkItemDialog item={null} onClose={() => setCreating(false)} /> : null}
    </>
  );
}
