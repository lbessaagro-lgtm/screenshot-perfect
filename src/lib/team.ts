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

export const currentDateInput = () => new Date().toISOString().slice(0, 10);
const dateInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida.");
export const membershipPeriodSchema = z
  .object({ starts_on: dateInput, ends_on: z.union([z.literal(""), dateInput]) })
  .refine((period) => !period.ends_on || period.ends_on >= period.starts_on, {
    message: "A data final deve ser igual ou posterior à data inicial.",
    path: ["ends_on"],
  });

export function membershipStatus(
  member: { starts_on: string; ends_on: string | null },
  today = currentDateInput(),
) {
  if (member.starts_on > today) return "agendado";
  if (member.ends_on && member.ends_on < today) return "encerrado";
  return "ativo";
}
export function canChangeMemberRole(
  role: string,
  nextRole: string | null,
  administratorCount: number,
) {
  return role !== "administrador" || nextRole === "administrador" || administratorCount > 1;
}
