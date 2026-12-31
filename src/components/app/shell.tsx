import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import {
  Check,
  ChevronsUpDown,
  ClipboardList,
  Grid3x3,
  LayoutDashboard,
  LineChart,
  ListOrdered,
  Moon,
  PlayCircle,
  Plus,
  Scale,
  Settings,
  Sun,
  Target,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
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
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { findDemo, generateScenarios, resetDemo, simulateCatchball, startDemo } from "@/data/actions";
import { byId, conflicts, personas as seats, teamName } from "@/data/logic";
import { hydrate, openWorkspace, select, setSession, useCurrentUser, useStore } from "@/data/store";
import { cn } from "@/lib/utils";

import { DetailPanel } from "./detail";
import { StartDialog } from "./forms";
import { Pick } from "./ui";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/strategy", label: "Strategy", icon: Target },
  { to: "/matrix", label: "Deployment Matrix", icon: Grid3x3 },
  { to: "/tactics", label: "Tactics", icon: ListOrdered },
  { to: "/teams", label: "Teams & Capacity", icon: Users },
  { to: "/decisions", label: "Decision Center", icon: Scale },
  { to: "/work", label: "Operational Work", icon: ClipboardList },
  { to: "/review", label: "Management Review", icon: LineChart },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

export function Logo({ className }: { className?: string | undefined }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7 shrink-0", className)} aria-hidden="true">
      <rect width="32" height="32" rx="7" className="fill-primary" />
      <rect x="7" y="9" width="18" height="3" rx="1.5" className="fill-primary-foreground" />
      <rect x="7" y="14.5" width="12" height="3" rx="1.5" className="fill-primary-foreground" opacity=".75" />
      <rect x="7" y="20" width="18" height="3" rx="1.5" className="fill-primary-foreground" />
    </svg>
  );
}

function AppSidebar({ onDemo, onStart, ownName }: { onDemo: () => void; onStart: () => void; ownName: string | null }) {
  const { data } = useStore();
  const navigate = useNavigate();
  const { isExample } = useCurrentUser();
  const open_ = (workspace: "example" | "own") => {
    openWorkspace(workspace);
    setOpenMobile(false);
    void navigate({ to: "/" });
  };
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  const open = data.decisions.filter((d) => d.status === "In Review").length;
  const org = data.organizations[0];
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2.5 px-1 py-1.5">
          <Logo />
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-xl font-semibold tracking-tight leading-tight">Leveler Ops</p>
            <p className="truncate text-[11px] text-sidebar-foreground/75">From strategy to the work that matters</p>
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Organization"
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-sidebar-border bg-sidebar-accent/40 px-2.5 py-2 text-left text-sm group-data-[collapsible=icon]:hidden"
            >
              <span className="truncate">{org?.name}</span>
              <ChevronsUpDown className="size-3.5 shrink-0 text-sidebar-foreground/75" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Organizations</DropdownMenuLabel>
            <DropdownMenuItem className="justify-between" onSelect={() => open_("example")}>
              <span>
                Example organization <span className="text-xs text-muted-foreground">· sample data</span>
              </span>
              {isExample ? <Check className="size-3.5" /> : null}
            </DropdownMenuItem>
            {ownName ? (
              <DropdownMenuItem className="justify-between" onSelect={() => open_("own")}>
                <span className="truncate">{ownName}</span>
                {isExample ? null : <Check className="size-3.5" />}
              </DropdownMenuItem>
            ) : (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onStart}>
                  <Plus className="size-4" />
                  Start your own organization
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={pathname === item.to} tooltip={item.label} className="h-10">
                    <Link to={item.to} onClick={() => setOpenMobile(false)}>
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                  {item.to === "/decisions" && open ? <SidebarMenuBadge>{open}</SidebarMenuBadge> : null}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            {isExample ? (
              <SidebarMenuButton
                tooltip="Guided demonstration"
                onClick={() => {
                  setOpenMobile(false);
                  onDemo();
                }}
              >
                <PlayCircle />
                <span>Guided demonstration</span>
              </SidebarMenuButton>
            ) : (
              <SidebarMenuButton tooltip="Open the example" onClick={() => open_("example")}>
                <PlayCircle />
                <span>Open the example</span>
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function Header() {
  const { data, session } = useStore();
  const { user } = useCurrentUser();
  const personas = seats(data);
  const initials = (user?.name ?? "")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2);
  return (
    <header className="sticky top-0 z-30 flex h-13 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur-sm sm:px-5">
      <SidebarTrigger />
      <div className="flex-1" />
      <Pick
        label="Planning period"
        className="min-w-24"
        value={session.periodId}
        onChange={(periodId) => setSession({ periodId })}
        options={data.periods.map((p) => ({ value: p.id, label: p.state === "current" ? `${p.name} · current` : p.name }))}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label="Role and profile" className="flex cursor-pointer items-center gap-2 rounded-md border px-1.5 py-1 text-left hover:bg-muted">
            <span className="grid size-6 place-items-center rounded-sm bg-primary text-[10px] font-semibold text-primary-foreground">{initials}</span>
            <span className="hidden min-w-0 pr-1 sm:block">
              <span className="block truncate text-xs font-medium leading-tight">{user?.name}</span>
              <span className="block truncate text-[11px] leading-tight text-muted-foreground">
                {user?.role === "leadership" ? "Leadership" : `Team lead · ${teamName(data, user?.teamId ?? null)}`}
              </span>
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">View the application as</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={session.userId} onValueChange={(userId) => setSession({ userId })}>
            {personas.map((u) => (
              <DropdownMenuRadioItem key={u.id} value={u.id}>
                <span className="min-w-0">
                  <span className="block text-sm">{u.name}</span>
                  <span className="block text-xs text-muted-foreground">{u.role === "leadership" ? `Leadership · ${u.title}` : `Team lead · ${teamName(data, u.teamId)}`}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setSession({ theme: session.theme === "dark" ? "light" : "dark" })}>
            {session.theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            {session.theme === "dark" ? "Light mode" : "Dark mode"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}

/** Walks through the AI-Powered Customer Support scenario. Each step reads its state from the data. */
function DemoGuide({ onClose }: { onClose: () => void }) {
  const { data } = useStore();
  const { isLeadership } = useCurrentUser();
  const navigate = useNavigate();
  const { tactic, decision } = findDemo(data);
  const subject = decision?.subject.commitmentIds.map((id) => byId(data.commitments, id)) ?? [];
  const responded = !!decision && subject.every((c) => !c || c.teamResponse !== "Pending");
  const scenarios = decision ? data.scenarios.filter((s) => s.decisionId === decision.id) : [];
  const decided = !!decision && decision.status !== "In Review";
  const short = decision && !decided ? conflicts(data, decision).filter((c) => c.deficit > 0) : [];
  const step = !tactic ? 0 : !responded ? 1 : !scenarios.length ? 2 : !decided ? 3 : 4;
  const go = (id: string) => {
    select(null);
    void navigate({ to: "/decisions", search: { d: id } });
  };
  const links = [
    ["/tactics", "Tactics ranking"],
    ["/matrix", "Deployment matrix"],
    ["/teams", "Teams & capacity"],
    ["/work", "Operational work"],
  ] as const;

  const steps: { title: string; body: ReactNode }[] = [
    {
      title: "Leadership introduces a new tactic",
      body: (
        <>
          <p>Propose AI-Powered Customer Support at priority #3, needing Engineering 25%, Customer Experience 15% and Data &amp; Analytics 15%.</p>
          <Button size="sm" className="mt-3" onClick={() => go(startDemo())}>
            Introduce the tactic
          </Button>
        </>
      ),
    },
    {
      title: "Teams respond through catchball",
      body: (
        <>
          <p>
            Nothing is committed yet.{" "}
            {short.length ? `${short.map((c) => `${teamName(data, c.teamId)} is ${c.deficit}% short`).join(", ")}. ` : ""}
            Switch role to answer as each team lead, or play their responses.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                if (!decision) return;
                simulateCatchball(decision.id);
                go(decision.id);
              }}
            >
              Play team responses
            </Button>
            <Button size="sm" variant="outline" onClick={() => decision && go(decision.id)}>
              Open decision
            </Button>
          </div>
        </>
      ),
    },
    {
      title: "Model decision scenarios",
      body: (
        <>
          <p>Teams have answered. Generate options to resolve the capacity conflict.</p>
          <Button
            size="sm"
            className="mt-3"
            onClick={() => {
              if (!decision) return;
              generateScenarios(decision.id);
              go(decision.id);
            }}
          >
            Suggest options
          </Button>
        </>
      ),
    },
    {
      title: "Leadership approves a tradeoff",
      body: (
        <>
          <p>Compare the before and after of each scenario, then approve one. Existing plans stay untouched until you do.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => decision && go(decision.id)}>
              Compare scenarios
            </Button>
            {!isLeadership ? (
              <Button size="sm" variant="outline" onClick={() => setSession({ userId: seats(data)[0]?.id ?? "" })}>
                Switch to leadership
              </Button>
            ) : null}
          </div>
        </>
      ),
    },
    {
      title: "See the change everywhere",
      body: (
        <>
          <p>The decision is recorded. Ranking, commitments, capacity, the matrix and operational work all reflect it.</p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
            {decision ? (
              <button type="button" className="cursor-pointer text-primary underline-offset-4 hover:underline" onClick={() => go(decision.id)}>
                Decision record
              </button>
            ) : null}
            {links.map(([to, label]) => (
              <Link key={to} to={to} className="text-primary underline-offset-4 hover:underline">
                {label}
              </Link>
            ))}
          </div>
        </>
      ),
    },
  ];

  return (
    <div role="region" aria-label="Guided demonstration" className="fixed bottom-4 right-4 z-50 w-[360px] max-w-[calc(100vw-2rem)] rounded-md border bg-card shadow-xl">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <p className="text-sm font-medium">Guided demonstration</p>
        <button type="button" aria-label="Close guide" onClick={onClose} className="cursor-pointer rounded-sm p-1 text-muted-foreground hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>
      <ol className="max-h-[55vh] overflow-y-auto px-4 py-3">
        {steps.map((s, i) => (
          <li key={s.title} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 py-1.5">
            <span
              className={cn(
                "mt-0.5 grid size-5 place-items-center rounded-full border text-[10px] tabular",
                i < step ? "border-primary bg-primary text-primary-foreground" : i === step ? "border-primary text-primary" : "text-muted-foreground",
              )}
            >
              {i < step ? <Check className="size-3" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={cn("text-sm", i === step ? "font-medium" : "text-muted-foreground")}>{s.title}</p>
              {i === step ? <div className="mt-1 pb-2 text-xs leading-relaxed text-muted-foreground">{s.body}</div> : null}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex items-center justify-between border-t px-4 py-2.5">
        <span className="text-xs text-muted-foreground">Step {Math.min(step + 1, 5)} of 5</span>
        <Button
          size="xs"
          variant="outline"
          onClick={() => {
            resetDemo();
            void navigate({ to: "/" });
          }}
        >
          Reset demonstration
        </Button>
      </div>
    </div>
  );
}

/** Marks the example organization as sample data and offers the way out of it. */
function ExampleBanner({ onDemo, onStart, ownName }: { onDemo: () => void; onStart: () => void; ownName: string | null }) {
  const navigate = useNavigate();
  return (
    <div role="region" aria-label="Example organization" className="border-b bg-secondary px-4 py-3 sm:px-8">
      <div className="mx-auto grid w-full max-w-[1400px] gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
        <p className="min-w-0 text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Example organization.</span> Everything here is sample data for exploring how Leveler Ops works. Change anything you like.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="xs" variant="outline" onClick={onDemo}>
            Guided demonstration
          </Button>
          {ownName ? (
            <Button
              size="xs"
              onClick={() => {
                openWorkspace("own");
                void navigate({ to: "/" });
              }}
            >
              Open {ownName}
            </Button>
          ) : (
            <Button size="xs" onClick={onStart}>
              Start your own organization
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { ready, session, ownName } = useStore();
  const navigate = useNavigate();
  const [demo, setDemo] = useState(false);
  const [starting, setStarting] = useState(false);
  const isExample = session.workspace === "example";
  useEffect(() => hydrate(), []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", session.theme === "dark");
  }, [session.theme]);
  return (
    <SidebarProvider>
      <AppSidebar onDemo={() => setDemo((v) => !v)} onStart={() => setStarting(true)} ownName={ownName} />
      <SidebarInset className="min-w-0">
        <Header />
        {ready && isExample ? <ExampleBanner onDemo={() => setDemo(true)} onStart={() => setStarting(true)} ownName={ownName} /> : null}
        <main key={session.workspace} className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-8 sm:px-8">{ready ? children : <div className="h-64 animate-pulse rounded-md bg-muted" />}</main>
      </SidebarInset>
      {ready ? <DetailPanel /> : null}
      {demo && ready && isExample ? <DemoGuide onClose={() => setDemo(false)} /> : null}
      {starting ? (
        <StartDialog
          onClose={() => setStarting(false)}
          onCreated={() => {
            setDemo(false);
            void navigate({ to: "/" });
          }}
        />
      ) : null}
      <Toaster position="bottom-left" />
    </SidebarProvider>
  );
}
