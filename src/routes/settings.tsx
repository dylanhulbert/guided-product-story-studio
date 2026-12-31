import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { CapacityDialog } from "@/components/app/forms";
import { Field, fmtDate, PageHeader, Panel, Pick, Section } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { resetDemo, updateOrganization } from "@/data/actions";
import { personas as seats, teamName, userName } from "@/data/logic";
import { setSession, useData, useStore } from "@/data/store";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("Settings", "Organization details, planning periods, team capacity baselines, role and appearance."),
  component: SettingsPage,
});

function SettingsPage() {
  const d = useData();
  const { session } = useStore();
  const navigate = useNavigate();
  const org = d.organizations[0];
  const [name, setName] = useState(org?.name ?? "");
  const [vision, setVision] = useState(org?.vision ?? "");
  const [editing, setEditing] = useState<string | null>(null);
  const personas = seats(d);

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-10">
        <Section title="Organization">
          <Panel className="px-5 py-4">
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                updateOrganization(name.trim(), vision.trim());
                toast.success("Organization updated");
              }}
            >
              <Field label="Name">
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Vision">
                <Textarea rows={3} value={vision} onChange={(e) => setVision(e.target.value)} />
              </Field>
              <div>
                <Button type="submit" size="sm" disabled={!name.trim()}>
                  Save
                </Button>
              </div>
            </form>
          </Panel>
        </Section>

        <Section title="Role and appearance" hint="Leadership and team leads work from the same data. Switch role to see each perspective.">
          <Panel className="grid gap-4 px-5 py-4 sm:grid-cols-2">
            <Field label="View the application as">
              <Pick
                label="View the application as"
                className="w-full"
                value={session.userId}
                onChange={(userId) => setSession({ userId })}
                options={personas.map((u) => ({ value: u.id, label: u.role === "leadership" ? `${u.name} · Leadership` : `${u.name} · ${teamName(d, u.teamId)}` }))}
              />
            </Field>
            <Field label="Appearance">
              <Pick
                label="Appearance"
                className="w-full"
                value={session.theme}
                onChange={(v) => setSession({ theme: v === "dark" ? "dark" : "light" })}
                options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }]}
              />
            </Field>
          </Panel>
        </Section>

        <Section title="Planning periods" hint="Capacity and commitments are planned by quarter.">
          <Panel>
            <ul className="divide-y text-sm">
              {d.periods.map((p) => (
                <li key={p.id} className="grid grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-3 px-5 py-2.5">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-muted-foreground">{fmtDate(p.start)} – {fmtDate(p.end)}</span>
                  {p.id === session.periodId ? (
                    <span className="text-xs text-primary">Viewing</span>
                  ) : (
                    <Button size="xs" variant="outline" onClick={() => setSession({ periodId: p.id })}>
                      View
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        </Section>

        <Section title="Team capacity baselines" hint={`${d.periods.find((p) => p.id === session.periodId)?.name ?? ""}. Committed and proposed capacity are calculated from commitments, not entered here.`}>
          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5 font-normal">Team</th>
                  <th className="py-2.5 font-normal">Leader</th>
                  <th className="px-3 py-2.5 text-right font-normal">Total</th>
                  <th className="px-3 py-2.5 text-right font-normal">Operational</th>
                  <th className="px-3 py-2.5 text-right font-normal">Reserve</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {d.teams.map((t) => {
                  const c = d.teamCapacities.find((x) => x.teamId === t.id && x.periodId === session.periodId);
                  return (
                    <tr key={t.id} className="border-t">
                      <td className="px-5 py-2.5 font-medium">{t.name}</td>
                      <td className="py-2.5 text-muted-foreground">{userName(d, t.leaderId)}</td>
                      <td className="tabular px-3 py-2.5 text-right">{c?.total ?? 100}%</td>
                      <td className="tabular px-3 py-2.5 text-right">{c?.operational ?? 0}%</td>
                      <td className="tabular px-3 py-2.5 text-right">{c?.reserve ?? 0}%</td>
                      <td className="px-5 py-2 text-right">
                        <Button size="xs" variant="outline" onClick={() => setEditing(t.id)}>
                          Edit
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        </Section>

        {org?.example ? (
        <Section title="Example data" hint="This is the example organization. Changes are saved in this browser. Resetting restores it to its starting state so the demonstration can be run again.">
          <Panel className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-sm text-muted-foreground">
              {d.tactics.length} tactics · {d.commitments.length} commitments · {d.workItems.length} work items · {d.decisions.length} decisions
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                resetDemo();
                toast.success("Example reset");
                void navigate({ to: "/" });
              }}
            >
              Reset example
            </Button>
          </Panel>
        </Section>
        ) : (
          <p className="text-sm text-muted-foreground">Your organization is saved in this browser.</p>
        )}
      </div>
      {editing ? <CapacityDialog teamId={editing} periodId={session.periodId} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
