import { z } from "zod";

export const TEAM_ROLES = [
  "administrador",
  "gestor",
  "representante",
  "cliente",
  "logistica",
] as const;
export const TEAM_ROLE_LABELS: Record<string, string> = {
  administrador: "Administrador",
  gestor: "Gestor",
  representante: "Representante",
  cliente: "Cliente",
  logistica: "Logística",
};
export function canManageTeam(roles: readonly string[]) {
  return roles.includes("administrador");
}
export function teamErrorMessage(error: unknown, fallback: string) {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  )
    return error.message;
  return fallback;
}
export const invitationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido.").max(254),
  role: z.enum(TEAM_ROLES),
  title: z.string().trim().max(120, "O cargo deve ter até 120 caracteres."),
});
export function invitationStatus(invite: { status: string; expires_at: string }, now = new Date()) {
  return invite.status === "pendente" && new Date(invite.expires_at).getTime() <= now.getTime()
    ? "expirado"
    : invite.status;
}
export function canChangeMemberRole(
  role: string,
  nextRole: string | null,
  administratorCount: number,
) {
  return role !== "administrador" || nextRole === "administrador" || administratorCount > 1;
}
