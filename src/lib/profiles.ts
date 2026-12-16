import { roleAllows, type PermissionKey, type PermissionRow } from "@/lib/hierarchy";

/**
 * One source for what each profile may open. The sidebar, the route guard and the tests all
 * read this matrix; the database enforces the same rules for the data itself.
 */
export const PROFILES = ["produtor", "rtv", "gerente", "revenda", "logistica"] as const;
export type Profile = (typeof PROFILES)[number];
export type SellerProfile = Exclude<Profile, "produtor">;

export const PROFILE_LABELS: Record<Profile, string> = {
  produtor: "Produtor rural",
  rtv: "RTV",
  gerente: "Gerente comercial",
  revenda: "Revenda",
  logistica: "Logística",
};

/** Company role that grants each selling profile. */
export const PROFILE_ROLE: Record<SellerProfile, string> = {
  revenda: "administrador",
  gerente: "gestor",
  rtv: "representante",
  logistica: "logistica",
};

export type AccessMembership = { company_id: string; role: string };
export type AccessPermission = PermissionRow & { company_id: string };

/** Profiles an account is authorised for: its own base profile plus the roles companies gave it. */
export function profilesFor(
  kind: string | null,
  memberships: readonly AccessMembership[],
): Profile[] {
  const roles = new Set(memberships.map((membership) => membership.role));
  return PROFILES.filter((profile) =>
    profile === "produtor"
      ? kind === "produtor"
      : roles.has(PROFILE_ROLE[profile]) || (profile === "revenda" && kind === "revenda"),
  );
}

export function resolveProfile(available: readonly Profile[], stored: string | null) {
  return available.find((profile) => profile === stored) ?? available[0] ?? null;
}

export type ModuleKey =
  | "compras"
  | "nova-cotacao"
  | "cotacoes"
  | "compras-pedidos"
  | "estoque"
  | "propriedades"
  | "painel"
  | "pedidos"
  | "clientes"
  | "visitas"
  | "catalogo"
  | "equipe"
  | "configuracoes"
  | "assistente"
  | "conta";

export type ModulePath =
  | "/produtor"
  | "/produtor/cotacao/nova"
  | "/produtor/cotacoes"
  | "/produtor/pedidos"
  | "/produtor/estoque"
  | "/produtor/propriedades"
  | "/empresa"
  | "/empresa/pedidos"
  | "/empresa/clientes"
  | "/empresa/visitas"
  | "/empresa/catalogo"
  | "/empresa/equipe"
  | "/empresa/configuracoes"
  | "/assistente"
  | "/conta";

/** Where each module lives; `also` lists the detail screens that belong to it. */
export const MODULE_PATHS: Record<ModuleKey, { to: ModulePath; also?: string[] }> = {
  compras: { to: "/produtor" },
  "nova-cotacao": { to: "/produtor/cotacao/nova" },
  cotacoes: { to: "/produtor/cotacoes", also: ["/produtor/cotacao/"] },
  "compras-pedidos": { to: "/produtor/pedidos", also: ["/produtor/pedido/"] },
  estoque: { to: "/produtor/estoque" },
  propriedades: { to: "/produtor/propriedades" },
  painel: { to: "/empresa", also: ["/empresa/cotacao/"] },
  pedidos: { to: "/empresa/pedidos", also: ["/empresa/pedido/"] },
  clientes: { to: "/empresa/clientes" },
  visitas: { to: "/empresa/visitas", also: ["/empresa/visita/"] },
  catalogo: { to: "/empresa/catalogo" },
  equipe: { to: "/empresa/equipe" },
  configuracoes: { to: "/empresa/configuracoes" },
  assistente: { to: "/assistente", also: ["/assistente/"] },
  conta: { to: "/conta" },
};

export type NavItem = {
  module: ModuleKey;
  label: string;
  group: string;
  /** Shown only when the company grants one of these permissions to the profile's role. */
  needs?: PermissionKey[];
};

/** Every environment has the assistant; what it can see and prepare follows the environment. */
const ASSISTANT: NavItem = { module: "assistente", label: "Meu Assistente", group: "Ajuda" };
const ACCOUNT: NavItem = { module: "conta", label: "Configurações pessoais", group: "Conta" };

export const NAVIGATION: Record<Profile, NavItem[]> = {
  produtor: [
    { module: "compras", label: "Painel de compras", group: "Compras" },
    { module: "nova-cotacao", label: "Nova cotação", group: "Compras" },
    { module: "cotacoes", label: "Minhas cotações", group: "Compras" },
    { module: "compras-pedidos", label: "Meus pedidos", group: "Compras" },
    { module: "estoque", label: "Estoque", group: "Fazenda" },
    { module: "propriedades", label: "Propriedades", group: "Fazenda" },
    ASSISTANT,
    ACCOUNT,
  ],
  rtv: [
    { module: "painel", label: "Painel comercial", group: "Comercial" },
    { module: "clientes", label: "Minha carteira", group: "Comercial" },
    { module: "visitas", label: "Visitas de campo", group: "Comercial" },
    ASSISTANT,
    ACCOUNT,
  ],
  gerente: [
    { module: "painel", label: "Visão geral", group: "Comercial" },
    { module: "clientes", label: "Carteira de clientes", group: "Comercial" },
    { module: "visitas", label: "Agenda e visitas", group: "Comercial" },
    { module: "pedidos", label: "Pedidos da revenda", group: "Operação" },
    { module: "catalogo", label: "Catálogo comercial", group: "Operação", needs: ["catalogo"] },
    { module: "equipe", label: "Gestão da equipe", group: "Administração" },
    {
      module: "configuracoes",
      label: "Configurações",
      group: "Administração",
      needs: ["regioes", "visitas"],
    },
    ASSISTANT,
    ACCOUNT,
  ],
  revenda: [
    { module: "painel", label: "Painel da revenda", group: "Comercial" },
    { module: "clientes", label: "Clientes", group: "Comercial" },
    { module: "pedidos", label: "Pedidos e logística", group: "Operação" },
    { module: "catalogo", label: "Catálogo comercial", group: "Operação" },
    { module: "equipe", label: "Equipe", group: "Administração" },
    { module: "configuracoes", label: "Configurações da empresa", group: "Administração" },
    ASSISTANT,
    ACCOUNT,
  ],
  logistica: [
    { module: "pedidos", label: "Pedidos e logística", group: "Operação" },
    ASSISTANT,
    ACCOUNT,
  ],
};

/** Modules the profile can open right now, after the company's own permission choices. */
export function modulesFor(
  profile: Profile,
  memberships: readonly AccessMembership[],
  permissions: readonly AccessPermission[],
): NavItem[] {
  if (profile === "produtor") return NAVIGATION.produtor;
  const role = PROFILE_ROLE[profile];
  const companies = memberships.filter((m) => m.role === role).map((m) => m.company_id);
  return NAVIGATION[profile].filter(
    (item) =>
      !item.needs ||
      companies.some((company) =>
        item.needs?.some((permission) =>
          roleAllows(
            permissions.filter((row) => row.company_id === company),
            role,
            permission,
          ),
        ),
      ),
  );
}

export function moduleOfPath(pathname: string): ModuleKey | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  const keys = Object.keys(MODULE_PATHS) as ModuleKey[];
  return (
    keys.find((key) => MODULE_PATHS[key].to === path) ??
    keys.find((key) => (MODULE_PATHS[key].also ?? []).some((prefix) => path.startsWith(prefix))) ??
    null
  );
}

/** True when the address belongs to a module this profile holds. Unknown addresses are refused. */
export function canOpenPath(
  profile: Profile,
  pathname: string,
  memberships: readonly AccessMembership[],
  permissions: readonly AccessPermission[],
) {
  const module = moduleOfPath(pathname);
  return (
    module !== null &&
    modulesFor(profile, memberships, permissions).some((item) => item.module === module)
  );
}

export function homeOf(profile: Profile): ModulePath {
  const first = NAVIGATION[profile][0];
  return first ? MODULE_PATHS[first.module].to : "/conta";
}

export function moduleLabel(profile: Profile, module: ModuleKey) {
  return NAVIGATION[profile].find((item) => item.module === module)?.label ?? "";
}
