import { useQueries, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import {
  CalendarCheck,
  ContactRound,
  FilePlus2,
  LayoutDashboard,
  MapPin,
  Package,
  Store,
  Truck,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

import { anyRoleAllows } from "@/lib/hierarchy";
import { companyPermissionsQuery, myCompaniesQuery } from "@/lib/queries";
import { isCommercialRole } from "@/lib/territories";
import { cn } from "@/lib/utils";

type ModuleTo =
  | "/produtor"
  | "/produtor/cotacao/nova"
  | "/produtor/propriedades"
  | "/empresa"
  | "/empresa/pedidos"
  | "/empresa/clientes"
  | "/empresa/visitas"
  | "/empresa/catalogo"
  | "/empresa/equipe"
  | "/conta";

type Module = {
  to: ModuleTo;
  label: string;
  icon: LucideIcon;
  /** Detail screens that belong to this module keep it highlighted. */
  also?: string[];
  except?: string;
};

const BUY: Module[] = [
  {
    to: "/produtor",
    label: "Painel de compras",
    icon: LayoutDashboard,
    also: ["/produtor/cotacao/", "/produtor/pedido/"],
    except: "/produtor/cotacao/nova",
  },
  { to: "/produtor/cotacao/nova", label: "Nova cotação", icon: FilePlus2 },
  { to: "/produtor/propriedades", label: "Propriedades", icon: MapPin },
];
const SELL: Module[] = [
  { to: "/empresa", label: "Painel da revenda", icon: Store, also: ["/empresa/cotacao/"] },
  { to: "/empresa/pedidos", label: "Pedidos e logística", icon: Truck, also: ["/empresa/pedido/"] },
  { to: "/empresa/clientes", label: "Carteira de clientes", icon: ContactRound },
  {
    to: "/empresa/visitas",
    label: "Visitas de campo",
    icon: CalendarCheck,
    also: ["/empresa/visita/"],
  },
  { to: "/empresa/catalogo", label: "Catálogo comercial", icon: Package },
  { to: "/empresa/equipe", label: "Equipe", icon: Users },
];
const ACCOUNT: Module[] = [{ to: "/conta", label: "Sua conta", icon: UserRound }];

function isCurrent(module: Module, path: string) {
  if (path === module.to) return true;
  if (module.except && path === module.except) return false;
  return (module.also ?? []).some((prefix) => path.startsWith(prefix));
}

/** Which selling modules this person can open, mirroring what each screen already allows. */
function useSellModules() {
  const { data: memberships } = useQuery(myCompaniesQuery);
  const companies = new Map<string, string[]>();
  for (const membership of memberships ?? []) {
    if (!membership.companies) continue;
    companies.set(membership.companies.id, [
      ...(companies.get(membership.companies.id) ?? []),
      membership.role,
    ]);
  }
  const ids = [...companies.keys()];
  const permissions = useQueries({ queries: ids.map((id) => companyPermissionsQuery(id)) });
  if (!memberships) return SELL;
  if (!ids.length) return SELL.filter((module) => module.to === "/empresa");
  const allows = (permission: "clientes" | "visitas") =>
    ids.some((id, index) => {
      const roles = companies.get(id) ?? [];
      return (
        roles.some(isCommercialRole) ||
        anyRoleAllows(permissions[index]?.data ?? [], roles, permission)
      );
    });
  return SELL.filter(
    (module) =>
      (module.to !== "/empresa/clientes" || allows("clientes")) &&
      (module.to !== "/empresa/visitas" || allows("visitas")),
  );
}

export function AppSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const path = useLocation({ select: (location) => location.pathname.replace(/\/+$/, "") });
  const groups = [
    { title: "Comprar", modules: BUY },
    { title: "Vender", modules: useSellModules() },
    { title: "Conta", modules: ACCOUNT },
  ];
  return (
    <nav aria-label="Módulos" className="pb-6">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="px-5 pt-6 pb-2 text-xs font-semibold tracking-wider text-lime uppercase">
            {group.title}
          </p>
          <ul>
            {group.modules.map((module) => {
              const current = isCurrent(module, path);
              return (
                <li key={module.to}>
                  <Link
                    to={module.to}
                    {...(onNavigate ? { onClick: onNavigate } : {})}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 border-l-4 border-transparent py-2 pr-4 pl-4 text-[0.9375rem] leading-5 font-medium text-primary-foreground/90 transition-colors hover:bg-primary-foreground/10 focus-visible:bg-primary-foreground/10 focus-visible:outline-hidden",
                      current &&
                        "border-lime bg-primary-foreground/15 font-semibold text-primary-foreground",
                    )}
                  >
                    <module.icon className="size-[1.125rem] shrink-0" aria-hidden="true" />
                    {module.label}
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
