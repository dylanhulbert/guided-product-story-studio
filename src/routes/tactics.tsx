import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { GripVertical } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ProposeTacticDialog } from "@/components/app/decision-ui";
import { TacticDialog } from "@/components/app/forms";
import { Dot, Open, PageHeader, Panel, Status, Tag } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { requestReorder } from "@/data/actions";
import { byId, pendingDecisionForTactic, periodName, sortedObjectives, sortedTactics, teamName, userName } from "@/data/logic";
import { select, useCurrentUser, useData } from "@/data/store";
import type { AppData, Tactic } from "@/data/types";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/tactics")({
  head: () => pageHead("Tactics", "The ranked approaches the organization believes will achieve its strategic objectives."),
  component: Tactics,
});

function Row({ d, t, canDrag }: { d: AppData; t: Tactic; canDrag: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: t.id, disabled: !canDrag });
  const objectives = sortedObjectives(d);
  const relations = d.objectiveTactics.filter((r) => r.tacticId === t.id);
  const commitments = d.commitments.filter((c) => c.tacticId === t.id && c.status !== "Rejected");
  const deps = d.dependencies.filter((x) => x.kind === "tactic" && x.fromId === t.id);
  const pending = pendingDecisionForTactic(d, t.id);
  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onClick={() => select({ type: "tactic", id: t.id })}
      className={`cursor-pointer border-t align-top hover:bg-muted/50 ${isDragging ? "relative z-10 bg-card shadow-md" : ""}`}
    >
      <td className="w-8 py-3 pl-2">
        {canDrag ? (
          <button
            type="button"
            aria-label={`Reorder ${t.title}`}
            className="cursor-grab touch-none rounded-sm p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={(e) => e.stopPropagation()}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" />
          </button>
        ) : null}
      </td>
      <td className="tabular w-10 py-3.5 text-sm text-muted-foreground">{t.rank}</td>
      <td className="min-w-64 py-3 pr-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{t.title}</span>
          {t.proposedRank != null ? <Tag className="border-warning/60 text-foreground">Proposed #{t.proposedRank}{pending ? " · in decision" : ""}</Tag> : null}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">{t.expectedOutcome}</p>
      </td>
      <td className="py-3.5 pr-4">
        <div className="flex gap-1.5">
          {objectives.map((o, i) => {
            const r = relations.find((x) => x.objectiveId === o.id);
            return (
              <span key={o.id} title={`${o.title}${r ? ` · ${r.strength}` : " · no relationship"}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                {i + 1}
                <Dot strength={r?.strength ?? null} />
              </span>
            );
          })}
        </div>
      </td>
      <td className="whitespace-nowrap py-3.5 pr-4 text-sm">{userName(d, t.ownerId)}</td>
      <td className="py-3 pr-4">
        <div className="flex w-64 flex-wrap gap-1">
          {commitments.map((c) => (
            <Open key={c.id} type="commitment" id={c.id} className="hover:no-underline">
              <Tag className={c.status === "Committed" ? "text-foreground" : "border-dashed"}>
                {teamName(d, c.teamId)} {c.allocation}%
              </Tag>
            </Open>
          ))}
          {!commitments.length ? <span className="text-xs text-muted-foreground">No teams yet</span> : null}
        </div>
      </td>
      <td className="tabular py-3.5 pr-4 text-right text-sm">{commitments.reduce((s, c) => s + c.allocation, 0)}%</td>
      <td className="py-3.5 pr-4 text-xs text-muted-foreground">
        {deps.length ? deps.map((x) => byId(d.tactics, x.toId)?.title).join(", ") : "—"}
      </td>
      <td className="whitespace-nowrap py-3.5 pr-4 text-sm text-muted-foreground">{periodName(d, t.targetPeriodId)}</td>
      <td className="py-3.5 pr-4">
        <Status value={t.commitmentStatus} />
      </td>
      <td className="py-3.5 pr-4">
        <Status value={t.executionStatus} />
      </td>
    </tr>
  );
}

function Tactics() {
  const d = useData();
  const { user, isLeadership } = useCurrentUser();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"draft" | "propose" | null>(null);
  const tactics = sortedTactics(d);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const openDecision = (id: string) => void navigate({ to: "/decisions", search: { d: id } });

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const to = tactics.findIndex((t) => t.id === e.over?.id);
    const moved = tactics.find((t) => t.id === e.active.id);
    if (to < 0 || !moved) return;
    const decisionId = requestReorder(moved.id, to + 1, user?.id ?? "");
    if (decisionId) {
      toast("Priority change sent for decision", {
        description: `Moving “${moved.title}” to #${to + 1} affects committed work. The ranking and team commitments stay as they are until the decision is approved.`,
        action: { label: "Open decision", onClick: () => openDecision(decisionId) },
        duration: 9000,
      });
    } else toast.success(`“${moved.title}” moved to #${to + 1}`);
  };

  return (
    <>
      <PageHeader
        title="Tactics"
        description="Ranked by priority. Drag to propose a new order. A change that affects committed work opens a decision instead of changing plans."
        actions={
          isLeadership ? (
            <>
              <Button size="sm" variant="outline" onClick={() => setDialog("draft")}>
                New draft
              </Button>
              <Button size="sm" onClick={() => setDialog("propose")}>
                Propose tactic
              </Button>
            </>
          ) : null
        }
      />
      <Panel className="overflow-x-auto">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <table className="w-full min-w-[1180px] text-left">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="w-8" />
                <th className="py-2.5 font-normal">#</th>
                <th className="py-2.5 font-normal">Tactic and expected outcome</th>
                <th className="py-2.5 font-normal">Objectives</th>
                <th className="py-2.5 font-normal">Owner</th>
                <th className="py-2.5 font-normal">Contributing teams</th>
                <th className="py-2.5 pr-4 text-right font-normal">Capacity</th>
                <th className="py-2.5 font-normal">Depends on</th>
                <th className="py-2.5 font-normal">Target</th>
                <th className="py-2.5 font-normal">Commitment</th>
                <th className="py-2.5 font-normal">Execution</th>
              </tr>
            </thead>
            <SortableContext items={tactics.map((t) => t.id)} strategy={verticalListSortingStrategy}>
              <tbody>
                {tactics.map((t) => (
                  <Row key={t.id} d={d} t={t} canDrag={isLeadership} />
                ))}
              </tbody>
            </SortableContext>
          </table>
        </DndContext>
      </Panel>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {sortedObjectives(d).map((o, i) => (
          <span key={o.id}>
            {i + 1} · {o.title}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <Dot strength="primary" /> primary
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Dot strength="secondary" /> secondary
        </span>
      </div>
      {dialog === "draft" ? <TacticDialog tactic={null} onClose={() => setDialog(null)} /> : null}
      {dialog === "propose" ? <ProposeTacticDialog onClose={() => setDialog(null)} onCreated={openDecision} /> : null}
    </>
  );
}
