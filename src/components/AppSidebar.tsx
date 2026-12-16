import { Link, useLocation } from "@tanstack/react-router";
import {
  Boxes,
  CalendarCheck,
  ClipboardList,
  ContactRound,
  FilePlus2,
  LayoutDashboard,
  MapPin,
  MessagesSquare,
  PackageCheck,
  Package,
  Settings,
  SlidersHorizontal,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";

import { MODULE_PATHS, moduleOfPath, type ModuleKey } from "@/lib/profiles";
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
  assistente: MessagesSquare,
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
  const { modules } = useWorkspace();
  const groups = [...new Set(modules.map((item) => item.group))];
  return (
    <nav aria-label="Módulos" className="py-2">
      {groups.map((group, index) => (
        <div key={group} className={cn(index > 0 && "mt-2 border-t border-sidebar-border pt-2")}>
          {collapsed ? null : (
            <p className="px-4 pt-1 pb-1 text-[11px] leading-4 tracking-wide text-sidebar-foreground/60 uppercase">
              {group}
            </p>
          )}
          <ul>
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
                        "flex h-[38px] items-center gap-2.5 text-[14px] leading-5 text-sidebar-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground focus-visible:bg-sidebar-accent focus-visible:outline-hidden",
                        collapsed ? "justify-center" : "px-4",
                        active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                      )}
                    >
                      <Icon
                        className="size-[17px] shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      {collapsed ? null : <span className="truncate">{item.label}</span>}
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
