import { useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";

import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

// Client-only gate: the session lives in the browser, so the server cannot check it.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: { id: data.user.id, email: data.user.email ?? "" } };
  },
  component: AppShell,
});

const navLink =
  "-mb-px border-b-[3px] border-transparent px-1 py-3 text-base font-medium text-foreground transition-colors hover:border-border";
const navLinkActive = { className: "border-primary! text-primary" };

function AppShell() {
  const { user } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function handleSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 bg-background">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3">
          <Link to="/" aria-label="WeFarm, página inicial" className="w-fit">
            <Logo />
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden truncate text-sm text-muted-foreground sm:block">
              {user.email}
            </span>
            <Button variant="ghost" size="sm" onClick={handleSignOut}>
              <LogOut aria-hidden="true" />
              Sair
            </Button>
          </div>
        </div>
        <div className="border-y">
          <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4" aria-label="Áreas">
            <Link to="/produtor" className={navLink} activeProps={navLinkActive}>
              Comprar
            </Link>
            <Link to="/empresa" className={navLink} activeProps={navLinkActive}>
              Vender
            </Link>
            <Link to="/conta" className={navLink} activeProps={navLinkActive}>
              Conta
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
