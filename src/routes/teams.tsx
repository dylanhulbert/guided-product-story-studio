import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { AllocationDialog, CapacityDialog, TeamDialog } from "@/components/app/forms";
import { CapacityBar, CapacityLabel, CapacityLegend, Empty, Open, PageHeader, Panel, Section, Status, Tag } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { byId, capacity, capacityLevel, periodName, tacticTitle, teamName, userName } from "@/data/logic";
import { useCurrentUser, useData } from "@/data/store";
import type { Commitment } from "@/data/types";
import { pageHead } from "@/lib/head";
import { patchSearch, searchOf } from "@/lib/search";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/teams")({
  validateSearch: searchOf(["team"] as const),
  head: () => pageHead("Teams & Capacity", "Finite team capacity by quarter: operational obligations, committed and proposed strategic work, and what remains."),
  component: Teams,
});

function Teams() {
  const d = useData();
  const { periodId, isLeadership, teamId: myTeam } = useCurrentUser();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const go = useNavigate();
  const [dialog, setDialog] = useState<"capacity" | "team" | Commitment | null>(null);
  const selectedId = search.team ?? myTeam ?? null;
  const team = byId(d.teams, selectedId);
  const open = d.commitments.filter((c) => c.status === "Proposed" || c.status === "In Negotiation");
  const pick = (id: string) => void navigate({ to: ".", search: (prev) => patchSearch(prev, "team", id), replace: true });

  const commitments = team ? d.commitments.filter((c) => c.teamId === team.id && c.status !== "Rejected") : [];
  const current = commitments.filter((c) => c.periodId === periodId);
  const later = commitments.filter((c) => c.periodId !== periodId);
  const base = team ? d.teamCapacities.find((c) => c.teamId === team.id && c.periodId === periodId) : undefined;
  const canEdit = !!team && (isLeadership || myTeam === team.id);

  return (
    <>
      <PageHeader
        title="Teams & Capacity"
        description={`Capacity is finite and managed per team, as a share of the quarter. ${periodName(d, periodId)}. A new priority does not create new capacity.`}
        actions={
          isLeadership ? (
            <Button size="sm" onClick={() => setDialog("team")}>
              Add team
            </Button>
          ) : null
        }
      />
      <Section title="Capacity by team" action={<CapacityLegend />}>
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-normal">Team</th>
                <th className="w-[30%] py-2.5 font-normal">Capacity</th>
                {["Operational", "Committed", "Proposed", "Reserve", "Remaining"].map((h) => (
                  <th key={h} className="px-3 py-2.5 text-right font-normal">{h}</th>
                ))}
                <th className="px-4 py-2.5 font-normal">Status</th>
              </tr>
            </thead>
            <tbody>
              {d.teams.map((t) => {
                const cap = capacity(d, t.id, periodId);
                return (
                  <tr key={t.id} onClick={() => pick(t.id)} aria-selected={t.id === selectedId} className={cn("cursor-pointer border-t hover:bg-muted/50", t.id === selectedId && "bg-accent/60")}>
                    <td className="px-4 py-3">
                      <button type="button" className="cursor-pointer text-left font-medium" onClick={() => pick(t.id)}>
                        {t.name}
                      </button>
                      <p className="text-xs text-muted-foreground">{userName(d, t.leaderId)}</p>
                    </td>
                    <td className="py-3">
                      <CapacityBar cap={cap} className="h-3" />
                    </td>
                    <td className="tabular px-3 py-3 text-right text-muted-foreground">{cap.operational}%</td>
                    <td className="tabular px-3 py-3 text-right">{cap.committed}%</td>
                    <td className="tabular px-3 py-3 text-right text-muted-foreground">{cap.proposed}%</td>
                    <td className="tabular px-3 py-3 text-right text-muted-foreground">{cap.reserve}%</td>
                    <td className={cn("tabular px-3 py-3 text-right font-medium", capacityLevel(cap) === "over" && "text-destructive")}>{cap.remaining}%</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <CapacityLabel cap={cap} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {d.teams.length ? null : <Empty>No teams yet. Add the teams that will contribute to your tactics, with the share of each quarter they have for strategic work.</Empty>}
        </Panel>
      </Section>

      {team ? (
        <Section
          className="mt-10"
          title={`${team.name} · contributions`}
          hint={team.description}
          action={
            canEdit ? (
              <Button size="sm" variant="outline" onClick={() => setDialog("capacity")}>
                Edit capacity baseline
              </Button>
            ) : null
          }
        >
          <Panel>
            <div className="grid gap-1 border-b px-4 py-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
              <span className="text-muted-foreground">Operational obligations</span>
              <span>{base?.obligations || "—"}</span>
            </div>
            {current.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-normal">Tactic</th>
                      <th className="py-2.5 font-normal">Expected contribution</th>
                      <th className="px-3 py-2.5 text-right font-normal">Allocation</th>
                      <th className="px-3 py-2.5 font-normal">Delivery</th>
                      <th className="px-3 py-2.5 font-normal">Status</th>
                      <th className="px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {current.map((c) => (
                      <tr key={c.id} className="border-t align-top">
                        <td className="px-4 py-3">
                          <Open type="tactic" id={c.tacticId} className="font-medium">{tacticTitle(d, c.tacticId)}</Open>
                        </td>
                        <td className="max-w-md py-3 text-muted-foreground">{c.contribution}</td>
                        <td className="tabular px-3 py-3 text-right">{c.allocation}%</td>
                        <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{c.deliveryWindow}</td>
                        <td className="px-3 py-3">
                          <Status value={c.status} />
                          {c.status !== "Committed" ? <p className="mt-0.5 text-xs text-muted-foreground">Team: {c.teamResponse}</p> : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <Open type="commitment" id={c.id} className="mr-3 text-xs text-primary">Open</Open>
                          {canEdit ? (
                            <Button size="xs" variant="outline" onClick={() => setDialog(c)}>
                              Propose change
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No strategic contributions in {periodName(d, periodId)}.</Empty>
            )}
            {later.length ? (
              <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
                Other periods:
                {later.map((c) => (
                  <Open key={c.id} type="commitment" id={c.id} className="hover:no-underline">
                    <Tag>{tacticTitle(d, c.tacticId)} · {c.allocation}% · {periodName(d, c.periodId)} · {c.status}</Tag>
                  </Open>
                ))}
              </div>
            ) : null}
          </Panel>
        </Section>
      ) : (
        d.teams.length ? <p className="mt-6 text-sm text-muted-foreground">Select a team to see every tactic it contributes to.</p> : null
      )}

      <Section className="mt-10" title="Catchball in progress" hint="Proposed contributions that teams and leadership are still negotiating. None of these is a commitment yet.">
        <Panel>
          {open.length ? (
            <ul className="divide-y">
              {open.map((c) => (
                <li key={c.id} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4">
                  <Open type="commitment" id={c.id} className="truncate">
                    <span className="font-medium">{teamName(d, c.teamId)}</span> → {tacticTitle(d, c.tacticId)}
                  </Open>
                  <span className="tabular text-muted-foreground">{c.allocation}% · {periodName(d, c.periodId)}</span>
                  <span className="flex gap-3">
                    <Status value={c.status} />
                    <Tag>Team: {c.teamResponse}</Tag>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No open negotiations.</Empty>
          )}
        </Panel>
      </Section>
      {dialog === "team" ? <TeamDialog onClose={() => setDialog(null)} onCreated={pick} /> : null}
      {dialog === "capacity" && team ? <CapacityDialog teamId={team.id} periodId={periodId} onClose={() => setDialog(null)} /> : null}
      {dialog && typeof dialog === "object" ? (
        <AllocationDialog commitment={dialog} onClose={() => setDialog(null)} onDecision={(id) => void go({ to: "/decisions", search: { d: id } })} />
      ) : null}
    </>
  );
}
