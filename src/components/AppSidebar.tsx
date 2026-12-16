import { Link, useLocation } from "@tanstack/react-router";
import {
  Bot,
  Boxes,
  CalendarCheck,
  ClipboardList,
  ContactRound,
  FilePlus2,
  LayoutDashboard,
  MapPin,
  PackageCheck,
  Package,
  Settings,
  SlidersHorizontal,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

import { Robot } from "@/components/assistant/Robot";
import { MODULE_PATHS, PROFILE_LABELS, moduleOfPath, type ModuleKey } from "@/lib/profiles";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";

const ICONS: Record<ModuleKey, LucideIcon> = {
  compras: LayoutDashboard,
  "nova-cotacao": FilePlus2,
  cotacoes: ClipboardList,
  "compras-pedidos": PackageCheck,
  estoque: Boxes,
  propriedades: MapPin,
  painel: LayoutDashboard,
  pedidos: Truck,
  clientes: ContactRound,
  visitas: CalendarCheck,
  catalogo: Package,
  equipe: Users,
  configuracoes: SlidersHorizontal,
  assistente: Bot,
  conta: Settings,
};

/** Module menu of the active environment only; what it lists comes from the profile matrix. */
export function AppSidebar({
  collapsed = false,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const current = useLocation({ select: (location) => moduleOfPath(location.pathname) });
  const workspace = useWorkspace();
  // The assistant has its own block at the top (and the round button), not a plain menu row.
  const hasAssistant = workspace.modules.some((item) => item.module === "assistente");
  const modules = workspace.modules.filter((item) => item.module !== "assistente");
  const groups = [...new Set(modules.map((item) => item.group))];
  return (
    <nav aria-label="Módulos" className="px-2 py-3">
      {hasAssistant ? (
        <Link
          to="/assistente"
          {...(onNavigate ? { onClick: onNavigate } : {})}
          aria-current={current === "assistente" ? "page" : undefined}
          aria-label="Meu Assistente"
          title={collapsed ? "Meu Assistente" : undefined}
          className={cn(
            "flex h-12 items-center gap-2.5 overflow-hidden rounded-[4px] pr-2 pl-[2px] transition-colors duration-200 hover:bg-sidebar-accent/70 focus-visible:bg-sidebar-accent focus-visible:outline-hidden",
            current === "assistente" && "bg-sidebar-accent",
          )}
        >
          <Robot />
          <span
            className={cn(
              "min-w-0 whitespace-nowrap transition-opacity duration-200",
              collapsed ? "opacity-0" : "opacity-100",
            )}
          >
            <span className="block truncate text-[14px] leading-5 font-semibold text-sidebar-accent-foreground">
              Meu Assistente
            </span>
            {workspace.profile ? (
              <span className="block truncate text-xs leading-4 text-sidebar-foreground/70">
                {PROFILE_LABELS[workspace.profile]}
              </span>
            ) : null}
          </span>
        </Link>
      ) : null}
      {groups.map((group, index) => (
        <div
          key={group}
          className={cn((index > 0 || hasAssistant) && "mt-3 border-t border-sidebar-border pt-3")}
        >
          <p
            aria-hidden={collapsed}
            className={cn(
              "overflow-hidden px-2.5 text-[11px] leading-4 font-medium tracking-[0.08em] whitespace-nowrap text-sidebar-foreground/70 uppercase transition-all duration-300 ease-out",
              collapsed ? "h-0 opacity-0" : "h-6 opacity-100",
            )}
          >
            {group}
          </p>
          <ul className="space-y-0.5">
            {modules
              .filter((item) => item.group === group)
              .map((item) => {
                const active = item.module === current;
                const Icon = ICONS[item.module];
                return (
                  <li key={item.module}>
                    <Link
                      to={MODULE_PATHS[item.module].to}
                      {...(onNavigate ? { onClick: onNavigate } : {})}
                      aria-current={active ? "page" : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        "relative flex h-9 items-center gap-2.5 overflow-hidden rounded-[4px] pr-2 pl-[9.5px] text-[14px] leading-5 text-sidebar-foreground transition-colors duration-200 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground focus-visible:bg-sidebar-accent focus-visible:outline-hidden",
                        active &&
                          "bg-sidebar-accent font-medium text-sidebar-accent-foreground before:absolute before:inset-y-2 before:left-0 before:w-[2px] before:rounded-full before:bg-sidebar-primary",
                      )}
                    >
                      <Icon
                        className="size-[17px] shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span
                        className={cn(
                          "truncate transition-opacity duration-200",
                          collapsed ? "opacity-0" : "opacity-100",
                        )}
                      >
                        {item.label}
                      </span>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
