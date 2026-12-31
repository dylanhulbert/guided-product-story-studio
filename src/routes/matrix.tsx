import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { CapacityBar, Dot, Filter, Open, PageHeader, Panel, pct, Status } from "@/components/app/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { setRelation, setTacticMeasure } from "@/data/actions";
import { byId, capacity, capacityLevel, measureProgress, periodName, sortedObjectives, sortedTactics, teamName, userName } from "@/data/logic";
import { select, useCurrentUser, useData, useStore, type Selection } from "@/data/store";
import { COMMITMENT_STATUSES, EXECUTION_STATUSES, type AppData, type Commitment, type ID, type Strength } from "@/data/types";
import { pageHead } from "@/lib/head";
import { patchSearch, searchOf } from "@/lib/search";
import { cn } from "@/lib/utils";

const KEYS = ["view", "objective", "team", "period", "priority", "commitment", "execution"] as const;

export const Route = createFileRoute("/matrix")({
  validateSearch: searchOf(KEYS),
  head: () => pageHead("Deployment Matrix", "An interactive strategy deployment matrix connecting objectives, tactics, measures, teams and commitments."),
  component: Matrix,
});

/** Everything connected to the selected item, so the matrix can trace it in both directions. */
function related(d: AppData, s: Selection | null) {
  if (!s) return null;
  const tactics = new Set<ID>();
  const objectives = new Set<ID>();
  const measures = new Set<ID>();
  const teams = new Set<ID>();
  const addTactic = (id: ID) => {
    tactics.add(id);
    d.objectiveTactics.filter((r) => r.tacticId === id).forEach((r) => objectives.add(r.objectiveId));
    d.tacticMeasures.filter((r) => r.tacticId === id).forEach((r) => measures.add(r.measureId));
    d.commitments.filter((c) => c.tacticId === id && c.status !== "Rejected").forEach((c) => teams.add(c.teamId));
  };
  const commitment = s.type === "commitment" ? byId(d.commitments, s.id) : s.type === "work" ? byId(d.commitments, byId(d.workItems, s.id)?.commitmentId) : undefined;
  if (s.type === "tactic") addTactic(s.id);
  if (s.type === "objective") {
    d.objectiveTactics.filter((r) => r.objectiveId === s.id).forEach((r) => addTactic(r.tacticId));
    objectives.clear();
    objectives.add(s.id);
    measures.clear();
    d.measures.filter((m) => m.objectiveId === s.id).forEach((m) => measures.add(m.id));
  }
  if (s.type === "measure") {
    d.tacticMeasures.filter((r) => r.measureId === s.id).forEach((r) => tactics.add(r.tacticId));
    measures.add(s.id);
    const o = byId(d.measures, s.id)?.objectiveId;
    if (o) objectives.add(o);
  }
  if (s.type === "team") {
    d.commitments.filter((c) => c.teamId === s.id && c.status !== "Rejected").forEach((c) => tactics.add(c.tacticId));
    teams.add(s.id);
  }
  if (commitment) {
    addTactic(commitment.tacticId);
    teams.clear();
    teams.add(commitment.teamId);
  }
  return { tactics, objectives, measures, teams };
}

function RelationCell({ strength, title, canEdit, onChange, children }: { strength: Strength | null; title: string; canEdit: boolean; onChange: (s: Strength | null) => void; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`${title}: ${strength ?? "no relationship"}`} className="grid size-full min-h-10 cursor-pointer place-items-center hover:bg-accent">
          <Dot strength={strength} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64">
        <DropdownMenuLabel className="text-xs font-normal leading-relaxed text-muted-foreground">{title}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={strength ?? "none"} onValueChange={(v) => onChange(v === "primary" || v === "secondary" ? v : null)}>
          <DropdownMenuRadioItem value="primary" disabled={!canEdit}>Primary relationship</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="secondary" disabled={!canEdit}>Secondary relationship</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="none" disabled={!canEdit}>No relationship</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ColumnHead({ type, id, label, dim }: { type: Selection["type"]; id: ID; label: string; dim: boolean }) {
  return (
    <th className={cn("border-l p-0 align-bottom font-normal", dim && "opacity-30")}>
      <button type="button" onClick={() => select({ type, id })} className="flex h-44 w-full cursor-pointer items-end justify-center px-1 pb-2 hover:bg-accent hover:text-primary">
        <span className="vertical-label max-h-40 text-left text-xs leading-tight">{label}</span>
      </button>
    </th>
  );
}

function Matrix() {
  const d = useData();
  const { selection } = useStore();
  const { isLeadership, periodId: sessionPeriod } = useCurrentUser();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (key: (typeof KEYS)[number], value: string | null) => void navigate({ to: ".", search: (prev) => patchSearch(prev, key, value), replace: true });
  const periodId = search.period ?? sessionPeriod;

  const objectives = sortedObjectives(d).filter((o) => !search.objective || o.id === search.objective);
  const measures = d.measures.filter((m) => objectives.some((o) => o.id === m.objectiveId));
  const teams = d.teams.filter((t) => !search.team || t.id === search.team);
  const top = search.priority === "top3" ? 3 : search.priority === "top5" ? 5 : Infinity;
  const tactics = sortedTactics(d).filter((t) => {
    const cs = d.commitments.filter((c) => c.tacticId === t.id && c.status !== "Rejected");
    if (search.objective && !d.objectiveTactics.some((r) => r.tacticId === t.id && r.objectiveId === search.objective)) return false;
    if (search.team && !cs.some((c) => c.teamId === search.team)) return false;
    if (!(t.targetPeriodId === periodId || cs.some((c) => c.periodId === periodId))) return false;
    if (t.rank > top) return false;
    if (search.commitment && t.commitmentStatus !== search.commitment) return false;
    if (search.execution && t.executionStatus !== search.execution) return false;
    return true;
  });
  const focus = related(d, selection);
  const dimT = (id: ID) => !!focus && !focus.tactics.has(id);

  const filters = (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Tabs value={search.view === "table" ? "table" : "matrix"} onValueChange={(v) => set("view", v === "table" ? v : null)}>
        <TabsList>
          <TabsTrigger value="matrix">Matrix</TabsTrigger>
          <TabsTrigger value="table">Relationship table</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="flex-1" />
      <Filter label="Objective" value={search.objective} onChange={(v) => set("objective", v)} options={sortedObjectives(d).map((o) => ({ value: o.id, label: o.title }))} />
      <Filter label="Team" value={search.team} onChange={(v) => set("team", v)} options={d.teams.map((t) => ({ value: t.id, label: t.name }))} />
      <Filter label="Period" value={periodId} onChange={(v) => set("period", v)} options={d.periods.map((p) => ({ value: p.id, label: p.name }))} />
      <Filter label="Priority" value={search.priority} onChange={(v) => set("priority", v)} options={[{ value: "top3", label: "Top 3" }, { value: "top5", label: "Top 5" }]} />
      <Filter label="Commitment" value={search.commitment} onChange={(v) => set("commitment", v)} options={COMMITMENT_STATUSES.map((s) => ({ value: s, label: s }))} />
      <Filter label="Execution" value={search.execution} onChange={(v) => set("execution", v)} options={EXECUTION_STATUSES.map((s) => ({ value: s, label: s }))} />
    </div>
  );

  return (
    <>
      <PageHeader
        title="Deployment Matrix"
        description={`How strategy is deployed in ${periodName(d, periodId)}. Select any objective, tactic, measure, team or commitment to trace its connections in both directions.`}
      />
      {filters}
      {search.view === "table" ? (
        <RelationTable d={d} tacticIds={tactics.map((t) => t.id)} teamIds={teams.map((t) => t.id)} periodId={periodId} />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[940px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th colSpan={objectives.length} className="px-2 py-2 font-medium">Objectives</th>
                <th className="border-l px-3 py-2 font-medium">Tactics and accountable owners</th>
                <th colSpan={measures.length} className="border-l px-2 py-2 font-medium">Success measures</th>
                <th colSpan={teams.length} className="border-l px-2 py-2 font-medium">Teams and commitments</th>
              </tr>
              <tr className="border-t">
                {objectives.map((o) => (
                  <ColumnHead key={o.id} type="objective" id={o.id} label={o.title} dim={!!focus && !focus.objectives.has(o.id)} />
                ))}
                <th className="min-w-60 border-l px-3 pb-2 text-left align-bottom text-xs font-normal text-muted-foreground">Ranked by priority</th>
                {measures.map((m) => (
                  <ColumnHead key={m.id} type="measure" id={m.id} label={m.name} dim={!!focus && !focus.measures.has(m.id)} />
                ))}
                {teams.map((t) => (
                  <ColumnHead key={t.id} type="team" id={t.id} label={t.name} dim={!!focus && !focus.teams.has(t.id)} />
                ))}
              </tr>
            </thead>
            <tbody>
              {tactics.map((t) => (
                <tr key={t.id} className={cn("border-t", dimT(t.id) && "opacity-30", selection?.type === "tactic" && selection.id === t.id && "bg-accent/60")}>
                  {objectives.map((o) => {
                    const r = d.objectiveTactics.find((x) => x.objectiveId === o.id && x.tacticId === t.id);
                    return (
                      <td key={o.id} className="w-11 border-l p-0 first:border-l-0">
                        <RelationCell strength={r?.strength ?? null} title={`${o.title} ↔ ${t.title}`} canEdit={isLeadership} onChange={(s) => setRelation(o.id, t.id, s)}>
                          <DropdownMenuItem onSelect={() => select({ type: "objective", id: o.id })}>Open objective</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => select({ type: "tactic", id: t.id })}>Open tactic</DropdownMenuItem>
                        </RelationCell>
                      </td>
                    );
                  })}
                  <td className="border-l px-3 py-2">
                    <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-1">
                      <span className="tabular text-muted-foreground">{t.rank}</span>
                      <div className="min-w-0">
                        <Open type="tactic" id={t.id} className="font-medium">{t.title}</Open>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                          <span>{userName(d, t.ownerId)}</span>
                          <Status value={t.commitmentStatus} className="text-muted-foreground" />
                          <Status value={t.executionStatus} className="text-muted-foreground" />
                        </div>
                      </div>
                    </div>
                  </td>
                  {measures.map((m) => {
                    const r = d.tacticMeasures.find((x) => x.measureId === m.id && x.tacticId === t.id);
                    return (
                      <td key={m.id} className="w-11 border-l p-0">
                        <RelationCell strength={r?.strength ?? null} title={`${t.title} ↔ ${m.name}`} canEdit={isLeadership} onChange={(s) => setTacticMeasure(t.id, m.id, s)}>
                          <DropdownMenuItem onSelect={() => select({ type: "measure", id: m.id })}>Open measure</DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => select({ type: "tactic", id: t.id })}>Open tactic</DropdownMenuItem>
                        </RelationCell>
                      </td>
                    );
                  })}
                  {teams.map((team) => {
                    const all = d.commitments.filter((c) => c.tacticId === t.id && c.teamId === team.id && c.status !== "Rejected");
                    const c = all.find((x) => x.periodId === periodId) ?? all[0];
                    const here = c?.periodId === periodId;
                    return (
                      <td key={team.id} className="w-16 border-l p-1 text-center">
                        {c ? (
                          <button
                            type="button"
                            onClick={() => select({ type: "commitment", id: c.id })}
                            title={`${team.name}: ${c.status}, ${c.allocation}% in ${periodName(d, c.periodId)}`}
                            className={cn(
                              "w-full cursor-pointer rounded-sm border px-1 py-1 text-xs tabular hover:border-primary",
                              c.status === "Committed" && here ? "border-primary/40 bg-primary/10 font-medium text-foreground" : "border-dashed text-muted-foreground",
                              selection?.type === "commitment" && selection.id === c.id && "ring-2 ring-ring",
                            )}
                          >
                            {c.allocation}%
                            {!here ? <span className="block text-[10px] leading-tight">{periodName(d, c.periodId)}</span> : c.status !== "Committed" ? <span className="block text-[10px] leading-tight">{c.status}</span> : null}
                          </button>
                        ) : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {!tactics.length ? (
                <tr className="border-t">
                  <td colSpan={objectives.length + measures.length + teams.length + 1} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No tactics match these filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/40 align-top text-xs">
                {objectives.map((o) => (
                  <td key={o.id} className="border-l px-1 py-2 text-center first:border-l-0" title={o.status}>
                    <Status value={o.status} className="justify-center gap-0 text-[0px]" />
                  </td>
                ))}
                <td className="border-l px-3 py-2 text-muted-foreground">
                  Objective status · progress to target · team capacity in {periodName(d, periodId)}
                </td>
                {measures.map((m) => (
                  <td key={m.id} className="tabular border-l px-0.5 py-2 text-center text-[11px]">{pct(measureProgress(d, m))}</td>
                ))}
                {teams.map((team) => {
                  const cap = capacity(d, team.id, periodId);
                  const level = capacityLevel(cap);
                  return (
                    <td key={team.id} className="border-l px-1.5 py-2">
                      <CapacityBar cap={cap} className="h-1.5" />
                      <p className={cn("tabular mt-1 text-center text-[11px]", level === "over" ? "font-medium text-destructive" : level === "ok" ? "text-muted-foreground" : "text-warning")}>
                        {cap.remaining < 0 ? `${-cap.remaining}% over` : `${cap.remaining}% left`}
                      </p>
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </Panel>
      )}
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><Dot strength="primary" /> Primary relationship</span>
        <span className="inline-flex items-center gap-1.5"><Dot strength="secondary" /> Secondary relationship</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-6 rounded-sm border border-primary/40 bg-primary/10" /> Committed capacity</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-6 rounded-sm border border-dashed" /> Proposed, in negotiation or deferred</span>
        {selection ? (
          <button type="button" className="cursor-pointer text-primary hover:underline" onClick={() => select(null)}>
            Clear trace
          </button>
        ) : null}
      </div>
    </>
  );
}

function RelationTable({ d, tacticIds, teamIds, periodId }: { d: AppData; tacticIds: ID[]; teamIds: ID[]; periodId: ID }) {
  const rows = tacticIds.flatMap((tacticId): { tacticId: ID; c: Commitment | null }[] => {
    const cs = d.commitments.filter((c) => c.tacticId === tacticId && c.status !== "Rejected" && teamIds.includes(c.teamId));
    return cs.length ? cs.map((c) => ({ tacticId, c })) : [{ tacticId, c: null }];
  });
  return (
    <Panel className="overflow-x-auto">
      <table className="w-full min-w-[980px] text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            {["Strategic objectives", "Tactic", "Success measures", "Team", "Capacity", "Commitment", "Operational work"].map((h) => (
              <th key={h} className="px-4 py-2.5 font-normal">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ tacticId, c }, i) => {
            const t = byId(d.tactics, tacticId);
            if (!t) return null;
            const first = rows[i - 1]?.tacticId !== tacticId;
            const items = c ? d.workItems.filter((w) => w.commitmentId === c.id) : [];
            return (
              <tr key={`${tacticId}${c?.id ?? ""}`} className={cn("align-top", first && "border-t")}>
                <td className="px-4 py-2.5">
                  {first ? (
                    <ul className="grid gap-1">
                      {d.objectiveTactics.filter((r) => r.tacticId === tacticId).map((r) => (
                        <li key={r.objectiveId} className="flex items-center gap-2">
                          <Dot strength={r.strength} />
                          <Open type="objective" id={r.objectiveId}>{byId(d.objectives, r.objectiveId)?.title}</Open>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </td>
                <td className="px-4 py-2.5">{first ? <Open type="tactic" id={t.id} className="font-medium">#{t.rank} {t.title}</Open> : null}</td>
                <td className="px-4 py-2.5">
                  {first ? (
                    <ul className="grid gap-1">
                      {d.tacticMeasures.filter((r) => r.tacticId === tacticId).map((r) => (
                        <li key={r.measureId} className="flex items-center gap-2">
                          <Dot strength={r.strength} />
                          <Open type="measure" id={r.measureId}>{byId(d.measures, r.measureId)?.name}</Open>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </td>
                <td className="px-4 py-2.5">{c ? <Open type="team" id={c.teamId}>{teamName(d, c.teamId)}</Open> : <span className="text-muted-foreground">—</span>}</td>
                <td className="tabular whitespace-nowrap px-4 py-2.5">
                  {c ? `${c.allocation}%` : ""}
                  {c && c.periodId !== periodId ? <span className="text-muted-foreground"> · {periodName(d, c.periodId)}</span> : null}
                </td>
                <td className="px-4 py-2.5">{c ? <Open type="commitment" id={c.id} className="hover:no-underline"><Status value={c.status} /></Open> : null}</td>
                <td className="px-4 py-2.5 text-muted-foreground">
                  {c ? (
                    <ul className="grid gap-0.5">
                      {items.map((w) => (
                        <li key={w.id}><Open type="work" id={w.id} className="text-foreground">{w.title}</Open></li>
                      ))}
                      {!items.length ? <li>No work yet</li> : null}
                    </ul>
                  ) : null}
                </td>
              </tr>
            );
          })}
          {!rows.length ? (
            <tr className="border-t">
              <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">No relationships match these filters.</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </Panel>
  );
}
