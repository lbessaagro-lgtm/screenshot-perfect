import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { Bot, Check, ChevronDown, LogOut, Menu } from "lucide-react";
import { useLayoutEffect, useState } from "react";

import { AppSidebar } from "@/components/AppSidebar";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import {
  PROFILE_LABELS,
  canOpenPath,
  homeOf,
  moduleOfPath,
  type Profile,
} from "@/lib/profiles";
import { pendingInvitationsQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { accessQuery, activeProfile, chooseProfile, useWorkspace } from "@/lib/workspace";

const WELCOME = "/boas-vindas";
const COLLAPSED_KEY = "wefarm:menu-recolhido";

// Client-only gate: the session lives in the browser, so the server cannot check it.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context, location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    // Every navigation is checked against the profile matrix, so a typed address cannot
    // open another profile's screen. The data itself is protected again in the database.
    let access = await context.queryClient.fetchQuery(accessQuery);
    if (access.userId !== data.user.id)
      access = await context.queryClient.fetchQuery({ ...accessQuery, staleTime: 0 });
    const profile = activeProfile(access);
    const path = location.pathname.replace(/\/+$/, "");
    if (!profile) {
      if (path !== WELCOME && path !== "/conta") throw redirect({ to: WELCOME });
    } else if (
      path === WELCOME ||
      !canOpenPath(profile, path, access.memberships, access.permissions)
    ) {
      throw redirect({ to: homeOf(profile) });
    }
    return { user: { id: data.user.id, email: data.user.email ?? "" } };
  },
  component: AppShell,
});

function EnvironmentSwitch() {
  const { access, profiles, profile } = useWorkspace();
  const navigate = useNavigate();
  if (!profile) return null;
  if (profiles.length < 2)
    return (
      <span className="hidden text-sm text-muted-foreground sm:block">
        {PROFILE_LABELS[profile]}
      </span>
    );
  function change(next: Profile) {
    chooseProfile(access.userId, next);
    void navigate({ to: homeOf(next) });
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Ambiente: ${PROFILE_LABELS[profile]}`}>
          {PROFILE_LABELS[profile]}
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          Trocar de ambiente
        </DropdownMenuLabel>
        {profiles.map((item) => (
          <DropdownMenuItem key={item} onSelect={() => change(item)}>
            <Check
              className={cn(item === profile ? "opacity-100" : "opacity-0")}
              aria-hidden="true"
            />
            {PROFILE_LABELS[item]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AppShell() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { profile, modules } = useWorkspace();
  const onAssistant = useLocation({
    select: (location) => moduleOfPath(location.pathname) === "assistente",
  });
  const showAssistant = modules.some((item) => item.module === "assistente") && !onAssistant;
  const { data: invitations } = useQuery(pendingInvitationsQuery);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(
    () => window.localStorage.getItem(COLLAPSED_KEY) === "1",
  );
  const [peek, setPeek] = useState(false);

  // Working density of the signed-in area; see html.erp in styles.css.
  useLayoutEffect(() => {
    document.documentElement.classList.add("erp");
    return () => document.documentElement.classList.remove("erp");
  }, []);

  function toggleCollapsed() {
    setCollapsed((value) => {
      window.localStorage.setItem(COLLAPSED_KEY, value ? "0" : "1");
      return !value;
    });
  }

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 flex h-[52px] items-center gap-3 border-b bg-card px-3 lg:px-4">
        {profile ? (
          <>
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="lg:hidden" aria-label="Abrir menu">
                  <Menu aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-[248px] overflow-y-auto border-0 bg-sidebar p-0 text-sidebar-foreground duration-300 ease-out"
              >
                <SheetTitle className="px-[18px] pt-4 text-sm font-medium text-sidebar-accent-foreground">
                  {PROFILE_LABELS[profile]}
                </SheetTitle>
                <AppSidebar onNavigate={() => setMenuOpen(false)} />
              </SheetContent>
            </Sheet>
            <Button
              variant="ghost"
              size="icon"
              className="max-lg:hidden"
              aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
              aria-pressed={collapsed}
              onClick={toggleCollapsed}
            >
              <Menu aria-hidden="true" />
            </Button>
          </>
        ) : null}
        <Link to="/" aria-label="WeFarm, página inicial" className="w-fit shrink-0">
          <Logo compact />
        </Link>
        <div className="ml-auto flex min-w-0 items-center gap-3">
          {invitations?.length ? (
            <Link to="/conta" className="text-sm font-medium underline underline-offset-2">
              {invitations.length === 1 ? "1 convite" : `${invitations.length} convites`}
            </Link>
          ) : null}
          <EnvironmentSwitch />
          <span className="hidden max-w-56 truncate text-sm text-muted-foreground md:block">
            {user.email}
          </span>
          <Button variant="outline" size="sm" onClick={handleSignOut}>
            <LogOut aria-hidden="true" />
            Sair
          </Button>
        </div>
      </header>
      <div className="flex">
        {profile ? (
          // The wrapper keeps the page's place; the menu itself opens over the page when the
          // pointer or the keyboard focus is on a collapsed menu, so the content never jumps.
          <div
            className={cn(
              "sticky top-[52px] z-20 hidden h-[calc(100dvh-52px)] shrink-0 transition-[width] duration-300 ease-out motion-reduce:transition-none lg:block",
              collapsed ? "w-[52px]" : "w-[220px]",
            )}
          >
            <aside
              onMouseEnter={() => setPeek(true)}
              onMouseLeave={() => setPeek(false)}
              onFocus={() => setPeek(true)}
              onBlur={() => setPeek(false)}
              className={cn(
                "absolute inset-y-0 left-0 overflow-x-hidden overflow-y-auto border-r border-sidebar-border bg-sidebar transition-[width,box-shadow] duration-300 ease-out motion-reduce:transition-none",
                collapsed && !peek ? "w-[52px]" : "w-[220px]",
                collapsed && peek && "shadow-xl",
              )}
            >
              <AppSidebar collapsed={collapsed && !peek} />
            </aside>
          </div>
        ) : null}
        <main className="min-w-0 flex-1 px-4 py-4 lg:px-5">
          <Outlet />
        </main>
      </div>
      {showAssistant ? (
        <Link
          to="/assistente"
          aria-label="Abrir Meu Assistente"
          title="Meu Assistente"
          className="group fixed right-5 bottom-5 z-40 flex h-14 items-center rounded-full bg-assistant text-assistant-foreground shadow-lg ring-4 ring-background transition-shadow duration-200 hover:shadow-xl focus-visible:ring-ring focus-visible:outline-hidden"
        >
          <span className="flex size-14 shrink-0 items-center justify-center">
            <Bot className="size-7" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span className="max-w-0 overflow-hidden text-sm font-medium whitespace-nowrap opacity-0 transition-all duration-300 ease-out group-hover:max-w-40 group-hover:pr-5 group-hover:opacity-100 group-focus-visible:max-w-40 group-focus-visible:pr-5 group-focus-visible:opacity-100">
            Meu Assistente
          </span>
        </Link>
      ) : null}
    </div>
  );
}
