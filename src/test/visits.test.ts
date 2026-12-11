import { describe, expect, it } from "vitest";
import {
  canChangeVisit,
  canFillVisitReport,
  checklistLabelSchema,
  checklistLabelTaken,
  checklistProgress,
  remainingPhotoSlots,
  splitAgenda,
  toDateTimeInput,
  visitNotesSchema,
  visitPhotoPath,
  visitScheduleSchema,
  visitState,
} from "@/lib/visits";

const clientId = "1b7dd17e-36f4-4b2b-a41b-cbe0a446c56d";
const now = new Date("2026-12-11T12:00:00Z");
const visit = (status: string, scheduled_for: string, rtv_id = "rtv") => ({
  status,
  scheduled_for,
  rtv_id,
});

describe("visitas de campo", () => {
  it("visita agendada com horário vencido fica com relatório pendente", () => {
    expect(visitState(visit("agendada", "2026-12-10T12:00:00Z"), now)).toBe("atrasada");
    expect(visitState(visit("agendada", "2026-12-12T12:00:00Z"), now)).toBe("agendada");
    expect(visitState(visit("realizada", "2026-12-10T12:00:00Z"), now)).toBe("realizada");
    expect(visitState(visit("cancelada", "2026-12-10T12:00:00Z"), now)).toBe("cancelada");
  });

  it("agenda traz as abertas da mais próxima à mais distante e o histórico da mais recente à mais antiga", () => {
    const { agenda, history } = splitAgenda([
      visit("agendada", "2026-12-20T12:00:00Z"),
      visit("realizada", "2026-11-01T12:00:00Z"),
      visit("agendada", "2026-12-12T12:00:00Z"),
      visit("cancelada", "2026-12-01T12:00:00Z"),
    ]);
    expect(agenda.map((item) => item.scheduled_for)).toEqual([
      "2026-12-12T12:00:00Z",
      "2026-12-20T12:00:00Z",
    ]);
    expect(history.map((item) => item.status)).toEqual(["cancelada", "realizada"]);
  });

  it("somente o RTV responsável preenche o relatório, e só enquanto a visita está agendada", () => {
    expect(canFillVisitReport(visit("agendada", "", "rtv"), "rtv")).toBe(true);
    expect(canFillVisitReport(visit("agendada", "", "rtv"), "gestor")).toBe(false);
    expect(canFillVisitReport(visit("realizada", "", "rtv"), "rtv")).toBe(false);
    expect(canFillVisitReport(visit("cancelada", "", "rtv"), "rtv")).toBe(false);
  });

  it("a gestão altera qualquer visita agendada; o RTV apenas as próprias", () => {
    expect(canChangeVisit(visit("agendada", "", "rtv"), "gestor", true)).toBe(true);
    expect(canChangeVisit(visit("agendada", "", "rtv"), "rtv", false)).toBe(true);
    expect(canChangeVisit(visit("agendada", "", "rtv"), "outro", false)).toBe(false);
    expect(canChangeVisit(visit("realizada", "", "rtv"), "gestor", true)).toBe(false);
  });

  it("cada visita aceita até 12 fotos", () => {
    expect(remainingPhotoSlots(0)).toBe(12);
    expect(remainingPhotoSlots(11)).toBe(1);
    expect(remainingPhotoSlots(12)).toBe(0);
    expect(remainingPhotoSlots(15)).toBe(0);
  });

  it("conta os itens conferidos do checklist", () => {
    expect(checklistProgress([{ done: true }, { done: false }, { done: true }])).toEqual({
      done: 2,
      total: 3,
    });
  });

  it("agendamento exige cliente e data dentro de um ano; objetivo até 300 caracteres", () => {
    const soon = toDateTimeInput(new Date(Date.now() + 86_400_000));
    expect(
      visitScheduleSchema.safeParse({ clientId, scheduledFor: soon, purpose: " Safra ", rtvId: "" })
        .success,
    ).toBe(true);
    expect(
      visitScheduleSchema.safeParse({ clientId: "", scheduledFor: soon, purpose: "", rtvId: "" })
        .success,
    ).toBe(false);
    expect(
      visitScheduleSchema.safeParse({ clientId, scheduledFor: "", purpose: "", rtvId: "" }).success,
    ).toBe(false);
    expect(
      visitScheduleSchema.safeParse({
        clientId,
        scheduledFor: toDateTimeInput(new Date(Date.now() + 400 * 86_400_000)),
        purpose: "",
        rtvId: "",
      }).success,
    ).toBe(false);
    expect(
      visitScheduleSchema.safeParse({
        clientId,
        scheduledFor: soon,
        purpose: "a".repeat(301),
        rtvId: "",
      }).success,
    ).toBe(false);
  });

  it("anotações têm até 4000 caracteres e itens do checklist até 120, sem repetir", () => {
    expect(visitNotesSchema.safeParse("a".repeat(4000)).success).toBe(true);
    expect(visitNotesSchema.safeParse("a".repeat(4001)).success).toBe(false);
    expect(checklistLabelSchema.safeParse("  ").success).toBe(false);
    expect(checklistLabelSchema.safeParse("a".repeat(121)).success).toBe(false);
    const items = [{ id: "1", label: "Avaliar pragas" }];
    expect(checklistLabelTaken(items, " avaliar PRAGAS ")).toBe(true);
    expect(checklistLabelTaken(items, "Avaliar pragas", "1")).toBe(false);
  });

  it("fotos ficam na pasta da empresa e da visita", () => {
    expect(visitPhotoPath("empresa", "visita", "foto")).toBe("empresa/visita/foto.jpg");
  });
});
