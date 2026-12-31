import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { capacityLevel } from "@/data/logic";
import { select, type SelectionType } from "@/data/store";
import type { CapacitySummary, Strength } from "@/data/types";
import { cn } from "@/lib/utils";

const TONES: Record<string, string> = {
  Committed: "bg-success",
  Complete: "bg-success",
  "On Track": "bg-success",
  Achieved: "bg-success",
  Done: "bg-success",
  Approved: "bg-success",
  Accepted: "bg-success",
  "In Progress": "bg-primary",
  Proposed: "bg-primary",
  "At Risk": "bg-warning",
  "In Negotiation": "bg-warning",
  "In Review": "bg-warning",
  Countered: "bg-warning",
  Escalated: "bg-warning",
  Pending: "bg-warning",
  "On Hold": "bg-warning",
  Blocked: "bg-destructive",
  "Off Track": "bg-destructive",
  Rejected: "bg-destructive",
  Declined: "bg-destructive",
};

export function Status({ value, className }: { value: string; className?: string | undefined }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-foreground", className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", TONES[value] ?? "bg-muted-foreground/50")} />
      {value}
    </span>
  );
}

export function Tag({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return (
    <span className={cn("inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[11px] leading-none text-muted-foreground", className)}>
      {children}
    </span>
  );
}

/** Relationship marker used across the matrix: filled is primary, hollow is secondary. */
export function Dot({ strength }: { strength: Strength | null }) {
  if (!strength) return <span className="block size-2.5" />;
  return (
    <span
      title={strength === "primary" ? "Primary relationship" : "Secondary relationship"}
      className={cn(
        "block size-2.5 rounded-full",
        strength === "primary" ? "bg-foreground" : "border-[1.5px] border-foreground/70",
      )}
    />
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string | undefined; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Section({ title, hint, action, children, className }: { title: string; hint?: string | undefined; action?: ReactNode; children: ReactNode; className?: string | undefined }) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-medium">{title}</h2>
          {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return <div className={cn("rounded-md border bg-card", className)}>{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** Labels its control: the generated id is handed to a single child input, select or textarea. */
export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string | undefined }) {
  const id = useId();
  const single = isValidElement(children) && typeof children.type !== "symbol";
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={single ? id : undefined} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {single ? cloneElement(children as ReactElement<{ id?: string }>, { id }) : children}
    </div>
  );
}

export interface Option {
  value: string;
  label: string;
}
export function Pick({ value, onChange, options, label, className, placeholder, id }: {
  id?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  label: string;
  className?: string | undefined;
  placeholder?: string | undefined;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} aria-label={label} className={cn("h-8 w-auto min-w-32 gap-2 text-xs", className)}>
        <SelectValue placeholder={placeholder ?? label} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="text-xs">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** A filter is a Pick with an "All …" entry that maps to no filter. */
export function Filter({ label, value, onChange, options }: { label: string; value: string | undefined; onChange: (value: string | null) => void; options: Option[] }) {
  return (
    <Pick
      label={label}
      value={value ?? "all"}
      onChange={(v) => onChange(v === "all" ? null : v)}
      options={[{ value: "all", label: `${label}: All` }, ...options]}
    />
  );
}

export function Open({ type, id, children, className }: { type: SelectionType; id: string; children: ReactNode; className?: string | undefined }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        select({ type, id });
      }}
      className={cn("min-w-0 cursor-pointer text-left underline-offset-4 hover:text-primary hover:underline", className)}
    >
      {children}
    </button>
  );
}

const LEVEL_TEXT = { over: "Over capacity", full: "Fully committed", tight: "Near capacity", ok: "Capacity available" } as const;

export function CapacityLabel({ cap }: { cap: CapacitySummary }) {
  const level = capacityLevel(cap);
  return (
    <span className={cn("text-xs", level === "over" ? "font-medium text-destructive" : level === "ok" ? "text-muted-foreground" : "text-warning")}>
      {level === "over" ? `${cap.over}% over capacity${cap.exception ? " · exception approved" : ""}` : cap.projected < 0 && level !== "full" ? `Proposals exceed capacity by ${-cap.projected}%` : LEVEL_TEXT[level]}
    </span>
  );
}

/** Stacked bar: operational, committed, proposed, reserve. The tick marks 100% of capacity. */
export function CapacityBar({ cap, className }: { cap: CapacitySummary; className?: string | undefined }) {
  const used = cap.operational + cap.committed + cap.proposed + cap.reserve;
  const scale = Math.max(cap.total, used, 1);
  const w = (n: number) => `${(Math.max(0, n) / scale) * 100}%`;
  return (
    <div
      role="img"
      aria-label={`Operational ${cap.operational}%, committed ${cap.committed}%, proposed ${cap.proposed}%, reserve ${cap.reserve}%, remaining ${cap.remaining}%`}
      className={cn("relative h-2.5 w-full overflow-hidden rounded-sm bg-muted", className)}
    >
      <div className="flex h-full">
        <div className="h-full bg-cap-operational" style={{ width: w(cap.operational) }} />
        <div className="h-full bg-primary" style={{ width: w(cap.committed) }} />
        <div className="cap-proposed h-full" style={{ width: w(cap.proposed) }} />
        <div className="h-full bg-cap-reserve" style={{ width: w(cap.reserve) }} />
      </div>
      {scale > cap.total ? <div className="absolute inset-y-0 w-0.5 bg-destructive" style={{ left: w(cap.total) }} /> : null}
    </div>
  );
}

export function CapacityLegend() {
  const items: [string, string][] = [
    ["bg-cap-operational", "Operational obligations"],
    ["bg-primary", "Committed strategic"],
    ["cap-proposed", "Proposed strategic"],
    ["bg-cap-reserve", "Contingency reserve"],
    ["bg-muted border", "Available"],
  ];
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {items.map(([cls, text]) => (
        <span key={text} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-xs", cls)} />
          {text}
        </span>
      ))}
    </div>
  );
}

export function Meter({ value, tone = "primary" }: { value: number; tone?: "primary" | "muted" }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-muted">
      <div className={cn("h-full", tone === "primary" ? "bg-primary" : "bg-cap-operational")} style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "—";
