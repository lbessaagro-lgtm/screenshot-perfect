import { z } from "zod";

export const MAX_VISIT_PHOTOS = 12;
export const VISIT_NOTES_LIMIT = 4000;
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export const VISIT_STATUS_LABELS: Record<string, string> = {
  agendada: "Agendada",
  atrasada: "Relatório pendente",
  realizada: "Realizada",
  cancelada: "Cancelada",
};

export type VisitSummary = { status: string; scheduled_for: string; rtv_id: string };

/** A scheduled visit whose time has passed still waits for its report. */
export function visitState(
  visit: Pick<VisitSummary, "status" | "scheduled_for">,
  now = new Date(),
) {
  if (visit.status === "agendada" && new Date(visit.scheduled_for).getTime() < now.getTime())
    return "atrasada";
  return visit.status;
}

/** Agenda: open visits, soonest first. History: finished or cancelled, newest first. */
export function splitAgenda<T extends VisitSummary>(visits: readonly T[]) {
  const time = (visit: T) => new Date(visit.scheduled_for).getTime();
  return {
    agenda: visits.filter((visit) => visit.status === "agendada").sort((a, b) => time(a) - time(b)),
    history: visits
      .filter((visit) => visit.status !== "agendada")
      .sort((a, b) => time(b) - time(a)),
  };
}

/** Only the person responsible fills the report, and only while the visit is open. */
export function canFillVisitReport(visit: Pick<VisitSummary, "status" | "rtv_id">, userId: string) {
  return visit.status === "agendada" && visit.rtv_id === userId;
}

/** Management reschedules, reassigns or cancels any open visit; the RTV only their own. */
export function canChangeVisit(
  visit: Pick<VisitSummary, "status" | "rtv_id">,
  userId: string,
  canManage: boolean,
) {
  return visit.status === "agendada" && (canManage || visit.rtv_id === userId);
}

export function checklistProgress(items: readonly { done: boolean }[]) {
  return { done: items.filter((item) => item.done).length, total: items.length };
}

export function remainingPhotoSlots(count: number) {
  return Math.max(0, MAX_VISIT_PHOTOS - count);
}

/** Value for a datetime-local field, in the device's own time zone. */
export function toDateTimeInput(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const scheduledFor = z
  .string()
  .min(1, "Informe a data e a hora da visita.")
  .refine((value) => !Number.isNaN(new Date(value).getTime()), "Informe uma data válida.")
  .refine(
    (value) => Math.abs(new Date(value).getTime() - Date.now()) <= YEAR_MS,
    "Informe uma data de visita dentro de um ano.",
  );
const purpose = z.string().trim().max(300, "O objetivo deve ter até 300 caracteres.");
const rtvId = z.union([z.literal(""), z.string().uuid("Escolha um RTV válido.")]);

export const visitScheduleSchema = z.object({
  clientId: z.string().uuid("Escolha um cliente da carteira."),
  scheduledFor,
  purpose,
  rtvId,
});
export const visitChangeSchema = z.object({ scheduledFor, purpose, rtvId });

export const visitNotesSchema = z
  .string()
  .trim()
  .max(VISIT_NOTES_LIMIT, "As anotações devem ter até 4000 caracteres.");

export const checklistLabelSchema = z
  .string()
  .trim()
  .min(1, "Informe o item do checklist.")
  .max(120, "O item deve ter até 120 caracteres.");

export function checklistLabelTaken(
  items: readonly { id: string; label: string }[],
  label: string,
  ignoreId?: string,
) {
  const wanted = label.trim().toLocaleLowerCase("pt-BR");
  return items.some(
    (item) => item.id !== ignoreId && item.label.trim().toLocaleLowerCase("pt-BR") === wanted,
  );
}

export const visitPhotoPath = (companyId: string, visitId: string, photoId: string) =>
  `${companyId}/${visitId}/${photoId}.jpg`;
