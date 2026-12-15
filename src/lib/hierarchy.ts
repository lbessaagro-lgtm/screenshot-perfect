import { z } from "zod";

export const PERMISSIONS = [
  { key: "catalogo", label: "Gerenciar catálogo e preços" },
  { key: "pedidos", label: "Atualizar o andamento dos pedidos" },
  { key: "regioes", label: "Gerenciar regiões e responsáveis" },
  { key: "cotacoes", label: "Acompanhar todas as cotações da empresa" },
  { key: "clientes", label: "Gerenciar a carteira de clientes" },
  { key: "visitas", label: "Acompanhar as visitas de toda a equipe e o checklist" },
  { key: "aprovacoes", label: "Aprovar ou recusar pedidos antes da logística" },
] as const;
export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
/** Profiles whose permissions a company may adjust. The RTV never holds a management permission. */
export const CONFIGURABLE_ROLES = ["gestor", "logistica"] as const;

/** Logistics may only be given (or denied) the order workflow. */
export function isConfigurable(role: string, permission: PermissionKey) {
  return role === "gestor" || (role === "logistica" && permission === "pedidos");
}

export type PermissionRow = { role: string; permission: string; allowed: boolean };

/** What each profile may do while the company has not changed anything. */
export function defaultPermission(role: string, permission: PermissionKey) {
  if (
    permission === "catalogo" ||
    permission === "cotacoes" ||
    permission === "clientes" ||
    permission === "visitas" ||
    permission === "aprovacoes"
  )
    return role === "gestor";
  if (permission === "pedidos") return CONFIGURABLE_ROLES.some((item) => item === role);
  return false;
}

/** Administrators always may; clients and RTVs never; the others follow the company's choice. */
export function roleAllows(
  rows: readonly PermissionRow[],
  role: string,
  permission: PermissionKey,
) {
  if (role === "administrador") return true;
  if (!isConfigurable(role, permission)) return false;
  const row = rows.find((item) => item.role === role && item.permission === permission);
  return row ? row.allowed : defaultPermission(role, permission);
}

export function anyRoleAllows(
  rows: readonly PermissionRow[],
  roles: readonly string[],
  permission: PermissionKey,
) {
  return roles.some((role) => roleAllows(rows, role, permission));
}

export type HierarchyMember = { id: string; user_id: string; leader_member_id: string | null };

/** True when answering to `leaderId` would make `memberId` its own superior. */
export function wouldCreateCycle(
  members: readonly HierarchyMember[],
  memberId: string,
  leaderId: string,
) {
  const seen = new Set<string>();
  let cursor: string | null = leaderId;
  while (cursor) {
    if (cursor === memberId) return true;
    if (seen.has(cursor)) return false;
    seen.add(cursor);
    cursor = members.find((member) => member.id === cursor)?.leader_member_id ?? null;
  }
  return false;
}

/** Links a person may answer to: another person who does not already answer to them. */
export function leaderOptions<T extends HierarchyMember>(members: readonly T[], member: T): T[] {
  return members.filter(
    (other) =>
      other.id !== member.id &&
      other.user_id !== member.user_id &&
      !wouldCreateCycle(members, member.id, other.id),
  );
}

/** Flattens the team into reading order: each leader followed by whoever answers to them. */
export function buildTeamTree<T extends HierarchyMember>(members: readonly T[]) {
  const ids = new Set(members.map((member) => member.id));
  const rows: Array<{ member: T; depth: number }> = [];
  const visited = new Set<string>();
  const visit = (member: T, depth: number) => {
    if (visited.has(member.id)) return;
    visited.add(member.id);
    rows.push({ member, depth });
    for (const child of members) if (child.leader_member_id === member.id) visit(child, depth + 1);
  };
  for (const member of members)
    if (!member.leader_member_id || !ids.has(member.leader_member_id)) visit(member, 0);
  for (const member of members) visit(member, 0);
  return rows;
}

export const levelSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome do nível.")
    .max(60, "O nome do nível deve ter até 60 caracteres."),
});

export function levelNameTaken(
  levels: readonly { id: string; name: string }[],
  name: string,
  ignoreId?: string,
) {
  const wanted = name.trim().toLocaleLowerCase("pt-BR");
  return levels.some(
    (level) => level.id !== ignoreId && level.name.trim().toLocaleLowerCase("pt-BR") === wanted,
  );
}
