import { describe, expect, it } from "vitest";
import { clientAssignmentSchema, clientNotesSchema, portfolioCounts } from "@/lib/clients";

const producerId = "1b7dd17e-36f4-4b2b-a41b-cbe0a446c56d";
const rtvId = "d5f56ff0-b0a3-4e7f-b9f0-eb6d258ee6a4";

describe("carteira de clientes", () => {
  it("permite cliente sem RTV e observações vazias", () => {
    expect(clientAssignmentSchema.parse({ producerId, assignedRtvId: "", notes: "  " })).toEqual({
      producerId,
      assignedRtvId: "",
      notes: "",
    });
  });

  it("aceita um RTV válido e limita observações a 2000 caracteres", () => {
    expect(
      clientAssignmentSchema.safeParse({
        producerId,
        assignedRtvId: rtvId,
        notes: "a".repeat(2000),
      }).success,
    ).toBe(true);
    expect(clientNotesSchema.safeParse("a".repeat(2001)).success).toBe(false);
  });

  it("exige um produtor válido", () => {
    expect(
      clientAssignmentSchema.safeParse({ producerId: "", assignedRtvId: "", notes: "" }).success,
    ).toBe(false);
  });

  it("conta separadamente os clientes ainda sem responsável", () => {
    expect(portfolioCounts([{ assigned_rtv_id: rtvId }, { assigned_rtv_id: null }])).toEqual({
      total: 2,
      unassigned: 1,
    });
  });
});
