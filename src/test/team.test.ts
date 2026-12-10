import { describe, expect, it } from "vitest";
import {
  canChangeMemberRole,
  canManageTeam,
  invitationSchema,
  invitationStatus,
  teamErrorMessage,
} from "@/lib/team";

describe("equipe da revenda", () => {
  it("preserva os motivos de recusa retornados pelo banco", () => {
    expect(
      teamErrorMessage({ message: "Já existe um convite pendente para esse e-mail." }, "Falhou"),
    ).toBe("Já existe um convite pendente para esse e-mail.");
    expect(teamErrorMessage(null, "Falhou")).toBe("Falhou");
  });
  it("somente administradores gerenciam a equipe, inclusive com múltiplos perfis", () => {
    expect(canManageTeam(["representante", "administrador"])).toBe(true);
    for (const role of ["gestor", "representante", "cliente", "logistica"])
      expect(canManageTeam([role])).toBe(false);
    expect(canManageTeam([])).toBe(false);
  });
  it("normaliza o e-mail e preserva o perfil escolhido", () => {
    expect(
      invitationSchema.parse({
        email: "  Pessoa@EXEMPLO.com  ",
        role: "representante",
        title: " RTV ",
      }),
    ).toEqual({ email: "pessoa@exemplo.com", role: "representante", title: "RTV" });
  });
  it("rejeita e-mail inválido, perfil desconhecido e cargo longo", () => {
    expect(
      invitationSchema.safeParse({ email: "inválido", role: "gestor", title: "" }).success,
    ).toBe(false);
    expect(
      invitationSchema.safeParse({ email: "pessoa@exemplo.com", role: "dono", title: "" }).success,
    ).toBe(false);
    expect(
      invitationSchema.safeParse({
        email: "pessoa@exemplo.com",
        role: "gestor",
        title: "a".repeat(121),
      }).success,
    ).toBe(false);
  });
  it("não permite remover ou rebaixar o último administrador", () => {
    expect(canChangeMemberRole("administrador", null, 1)).toBe(false);
    expect(canChangeMemberRole("administrador", "gestor", 1)).toBe(false);
    expect(canChangeMemberRole("administrador", "administrador", 1)).toBe(true);
    expect(canChangeMemberRole("administrador", "gestor", 2)).toBe(true);
    expect(canChangeMemberRole("representante", null, 1)).toBe(true);
  });
  it("considera o convite expirado na data limite sem reabrir convites aceitos", () => {
    const expires_at = "2026-12-17T19:50:00Z";
    expect(
      invitationStatus({ status: "pendente", expires_at }, new Date("2026-12-17T19:49:59Z")),
    ).toBe("pendente");
    expect(invitationStatus({ status: "pendente", expires_at }, new Date(expires_at))).toBe(
      "expirado",
    );
    expect(invitationStatus({ status: "aceito", expires_at }, new Date(expires_at))).toBe("aceito");
  });
});
