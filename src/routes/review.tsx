import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ObservationDialog } from "@/components/app/forms";
import { CapacityBar, CapacityLabel, Empty, fmtDate, Meter, Open, PageHeader, Panel, pct, Section, Status } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addReview } from "@/data/actions";
import { byId, capacity, currentValue, measureProgress, objectiveProgress, periodName, sortedObjectives, sortedTactics, tacticTitle, teamName, userName } from "@/data/logic";
import { useCurrentUser, useData } from "@/data/store";
import { EXECUTION_STATUSES, type Measure } from "@/data/types";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/review")({
  head: () => pageHead("Management Review", "Review outcomes against targets, commitments, constraints and decisions, and record what leadership concluded."),
  component: Review,
});

function Review() {
  const d = useData();
  const { user, periodId } = useCurrentUser();
  const [measure, setMeasure] = useState<Measure | null>(null);
  const [notes, setNotes] = useState("");
  const tactics = sortedTactics(d);
  const caps = d.teams.map((t) => ({ team: t, cap: capacity(d, t.id, periodId) }));
  const over = caps.filter((c) => c.cap.remaining < 0 || c.cap.projected < 0);
  const blocked = d.commitments.filter((c) => {
    if (c.status !== "Committed" || c.periodId !== periodId) return false;
    return byId(d.tactics, c.tacticId)?.executionStatus === "Blocked" || d.workItems.some((w) => w.commitmentId === c.id && w.status === "Blocked");
  });
  const open = d.decisions.filter((x) => x.status === "In Review");
  const decided = d.decisions.filter((x) => x.decidedAt).sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""));
  const priorityChanges = decided.flatMap((x) => x.appliedChanges.filter((c) => c.entity === "ranking").map((c) => ({ x, c }))).slice(0, 8);
  const reviews = decided.filter((x) => x.reviewDate).sort((a, b) => (a.reviewDate ?? "").localeCompare(b.reviewDate ?? ""));
  const history = [...d.reviews].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <PageHeader title="Management Review" description={`${periodName(d, periodId)}. Are we achieving the outcomes we intended, and what needs a decision?`} />
      <div className="grid gap-10">
        <Section title="Strategic objective performance" hint="Outcome is the progress of measures toward target. Completing work does not by itself achieve an objective.">
          <div className="grid gap-4 lg:grid-cols-3">
            {sortedObjectives(d).map((o) => {
              const p = objectiveProgress(d, o.id);
              return (
                <Panel key={o.id} className="grid content-start gap-4 px-4 py-4">
                  <div>
                    <Status value={o.status} />
                    <Open type="objective" id={o.id} className="mt-1 block text-sm font-semibold">{o.title}</Open>
                  </div>
                  <div className="grid grid-cols-2 gap-3 border-y py-3">
                    <div>
                      <p className="text-xs text-muted-foreground">Outcome achieved</p>
                      <p className="tabular text-xl font-semibold">{pct(p.outcome)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Work completed</p>
                      <p className="tabular text-xl font-semibold text-muted-foreground">{pct(p.activity)}</p>
                    </div>
                  </div>
                  <ul className="grid gap-3">
                    {d.measures.filter((m) => m.objectiveId === o.id).map((m) => (
                      <li key={m.id} className="grid gap-1.5 text-sm">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                          <Open type="measure" id={m.id} className="truncate">{m.name}</Open>
                          <Button size="xs" variant="outline" onClick={() => setMeasure(m)}>
                            Update
                          </Button>
                        </div>
                        <Meter value={measureProgress(d, m)} />
                        <p className="tabular text-xs text-muted-foreground">
                          Actual <span className="font-medium text-foreground">{currentValue(d, m)}{m.unit}</span> · target {m.target}{m.unit} · baseline {m.baseline}{m.unit}
                        </p>
                      </li>
                    ))}
                  </ul>
                </Panel>
              );
            })}
          </div>
        </Section>

        <div className="grid gap-10 lg:grid-cols-2">
          <Section title="Tactic execution" hint={EXECUTION_STATUSES.map((s) => `${tactics.filter((t) => t.executionStatus === s).length} ${s.toLowerCase()}`).join(" · ")}>
            <Panel>
              <ul className="divide-y">
                {tactics.map((t) => (
                  <li key={t.id} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="tabular text-muted-foreground">{t.rank}</span>
                    <Open type="tactic" id={t.id} className="truncate">{t.title}</Open>
                    <Status value={t.commitmentStatus} className="hidden text-muted-foreground sm:inline-flex" />
                    <Status value={t.executionStatus} />
                  </li>
                ))}
              </ul>
            </Panel>
          </Section>

          <Section title="Team capacity utilization" hint={over.length ? `Overcommitted or over-asked: ${over.map((o) => o.team.name).join(", ")}` : "No team is overcommitted."}>
            <Panel className="divide-y">
              {caps.map(({ team, cap }) => (
                <div key={team.id} className="grid gap-2 px-4 py-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
                    <Open type="team" id={team.id} className="truncate font-medium">{team.name}</Open>
                    <span className="tabular text-xs text-muted-foreground">{cap.operational + cap.committed}% of {cap.total}% in use</span>
                  </div>
                  <CapacityBar cap={cap} />
                  <CapacityLabel cap={cap} />
                </div>
              ))}
            </Panel>
          </Section>

          <Section title="Blocked commitments">
            <Panel>
              {blocked.length ? (
                <ul className="divide-y">
                  {blocked.map((c) => (
                    <li key={c.id} className="px-4 py-3 text-sm">
                      <Open type="commitment" id={c.id} className="font-medium">{teamName(d, c.teamId)} → {tacticTitle(d, c.tacticId)}</Open>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {d.workItems.filter((w) => w.commitmentId === c.id && w.status === "Blocked").map((w) => w.title).join(", ") || "Tactic is blocked"}
                        {c.dependencyNote ? ` · ${c.dependencyNote}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No commitments are blocked.</Empty>
              )}
            </Panel>
          </Section>

          <Section title="Outstanding decisions">
            <Panel>
              {open.length ? (
                <ul className="divide-y">
                  {open.map((x) => (
                    <li key={x.id} className="px-4 py-3 text-sm">
                      <Link to="/decisions" search={{ d: x.id }} className="font-medium underline-offset-4 hover:text-primary hover:underline">{x.title}</Link>
                      <p className="mt-0.5 text-xs text-muted-foreground">Opened {fmtDate(x.createdAt)} · {userName(d, x.ownerId)}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No decisions are waiting.</Empty>
              )}
            </Panel>
          </Section>

          <Section title="Recent priority changes">
            <Panel>
              {priorityChanges.length ? (
                <ul className="divide-y">
                  {priorityChanges.map(({ x, c }, i) => (
                    <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate">{c.label}</span>
                        <Link to="/decisions" search={{ d: x.id }} className="text-xs text-muted-foreground hover:text-primary hover:underline">{fmtDate(x.decidedAt)} · {x.title}</Link>
                      </span>
                      <span className="tabular whitespace-nowrap">{c.from} → <span className="font-medium">{c.to}</span></span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No priority changes recorded.</Empty>
              )}
            </Panel>
          </Section>

          <Section title="Upcoming decision reviews">
            <Panel>
              {reviews.length ? (
                <ul className="divide-y">
                  {reviews.map((x) => (
                    <li key={x.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 px-4 py-2.5 text-sm">
                      <span className="tabular text-muted-foreground">{fmtDate(x.reviewDate)}</span>
                      <Link to="/decisions" search={{ d: x.id }} className="truncate underline-offset-4 hover:text-primary hover:underline">{x.title}</Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>No review dates set.</Empty>
              )}
            </Panel>
          </Section>
        </div>

        <Section title="Review notes" hint="Record what the review concluded so the next one starts from it.">
          <Panel className="px-4 py-4">
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!notes.trim()) return;
                addReview(notes.trim(), user?.id ?? "", periodId);
                setNotes("");
                toast.success("Review notes saved");
              }}
            >
              <Textarea aria-label="Review notes" rows={3} placeholder="Conclusions, concerns and follow-ups from this review" value={notes} onChange={(e) => setNotes(e.target.value)} />
              <div>
                <Button type="submit" size="sm" disabled={!notes.trim()}>
                  Save review notes
                </Button>
              </div>
            </form>
            <ul className="mt-5 grid gap-4">
              {history.map((r) => (
                <li key={r.id} className="border-t pt-4 text-sm">
                  <p className="text-xs text-muted-foreground">{fmtDate(r.date)} · {periodName(d, r.periodId)} · {userName(d, r.authorId)}</p>
                  <p className="mt-1 max-w-3xl whitespace-pre-wrap leading-relaxed">{r.notes}</p>
                </li>
              ))}
            </ul>
          </Panel>
        </Section>
      </div>
      {measure ? <ObservationDialog measure={measure} onClose={() => setMeasure(null)} /> : null}
    </>
  );
}
