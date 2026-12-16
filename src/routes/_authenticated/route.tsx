import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useLocation,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { Bot, Check, ChevronsUpDown, LogOut, Mail, Menu, Settings } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { AppSidebar } from "@/components/AppSidebar";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { PROFILE_LABELS, canOpenPath, homeOf, moduleOfPath, type Profile } from "@/lib/profiles";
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
      <span className="hidden rounded-full border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground sm:block">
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
          <ChevronsUpDown className="text-muted-foreground" aria-hidden="true" />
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

  // Each screen fades in over a few pixels; the wrapper is not remounted, so nothing loses state.
  const page = useRef<HTMLDivElement>(null);
  // The resolved location changes only once the next screen is ready to show.
  const pathname = useRouterState({ select: (state) => state.resolvedLocation?.pathname });
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    page.current?.animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 260, easing: "cubic-bezier(0.22, 0.61, 0.36, 1)" },
    );
  }, [pathname]);

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/85 px-3 backdrop-blur-md lg:px-4">
        {profile ? (
          <>
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menu">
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
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <EnvironmentSwitch />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={
                  invitations?.length
                    ? `Conta de ${user.email}, ${invitations.length} convite(s) pendente(s)`
                    : `Conta de ${user.email}`
                }
                className="relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border bg-muted text-sm font-medium uppercase shadow-xs hover:border-foreground/25 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:outline-hidden"
              >
                {user.email.slice(0, 1) || "?"}
                {invitations?.length ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-background bg-caution"
                  />
                ) : null}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="font-normal">
                <span className="block text-xs text-muted-foreground">Conectado como</span>
                <span className="block truncate text-sm font-medium">{user.email}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {invitations?.length ? (
                <DropdownMenuItem asChild>
                  <Link to="/conta">
                    <Mail aria-hidden="true" />
                    {invitations.length === 1
                      ? "1 convite pendente"
                      : `${invitations.length} convites pendentes`}
                  </Link>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem asChild>
                <Link to="/conta">
                  <Settings aria-hidden="true" />
                  Configurações
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void handleSignOut()}>
                <LogOut aria-hidden="true" />
                Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <div className="flex">
        {profile ? (
          // The wrapper keeps the page's place; the menu itself opens over the page when the
          // pointer or the keyboard focus is on a collapsed menu, so the content never jumps.
          <div
            className={cn(
              "sticky top-14 z-20 hidden h-[calc(100dvh-3.5rem)] shrink-0 transition-[width] duration-300 ease-out motion-reduce:transition-none lg:block",
              collapsed ? "w-[52px]" : "w-[240px]",
            )}
          >
            <aside
              onMouseEnter={() => setPeek(true)}
              onMouseLeave={() => setPeek(false)}
              onFocus={() => setPeek(true)}
              onBlur={() => setPeek(false)}
              className={cn(
                "absolute inset-y-0 left-0 overflow-x-hidden overflow-y-auto border-r border-sidebar-border bg-sidebar transition-[width,box-shadow] duration-300 ease-out motion-reduce:transition-none",
                collapsed && !peek ? "w-[52px]" : "w-[240px]",
                collapsed && peek && "shadow-raised",
              )}
            >
              <AppSidebar collapsed={collapsed && !peek} />
            </aside>
          </div>
        ) : null}
        <main className="min-w-0 flex-1 px-4 py-4 lg:px-8">
          <div ref={page} className="mx-auto w-full max-w-[1400px]">
            <Outlet />
          </div>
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
