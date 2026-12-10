import { describe, expect, it } from "vitest";
import {
  canAssignQuotes,
  canRespondAssignedQuote,
  commercialMembers,
  selectRegionRtv,
} from "@/lib/territories";
describe("RTV responsável por região", () => {
  it("prioriza o responsável municipal sobre o estadual", () => {
    expect(
      selectRegionRtv(
        [
          { city: null, state: "SP", rtv_user_id: "estadual" },
          { city: "Ribeirão Preto", state: "SP", rtv_user_id: "municipal" },
        ],
        " ribeirão preto ",
        "SP",
      ),
    ).toBe("municipal");
  });
  it("usa o responsável estadual quando não existe município e nunca outro estado", () => {
    expect(
      selectRegionRtv([{ city: null, state: "SP", rtv_user_id: "estadual" }], "Sertãozinho", "SP"),
    ).toBe("estadual");
    expect(
      selectRegionRtv([{ city: null, state: "MG", rtv_user_id: "outro" }], "Sertãozinho", "SP"),
    ).toBeNull();
  });
  it("uma região municipal sem RTV fica para a gestão, sem inventar um responsável", () => {
    expect(
      selectRegionRtv(
        [
          { city: null, state: "SP", rtv_user_id: "estadual" },
          { city: "Ribeirão Preto", state: "SP", rtv_user_id: null },
        ],
        "Ribeirão Preto",
        "SP",
      ),
    ).toBeNull();
  });
  it("só gestão redireciona cotações", () => {
    expect(canAssignQuotes(["administrador"])).toBe(true);
    expect(canAssignQuotes(["gestor", "representante"])).toBe(true);
    expect(canAssignQuotes(["representante", "logistica", "cliente"])).toBe(false);
  });
  it("só RTV responsável ou gestão responde", () => {
    expect(canRespondAssignedQuote(["representante"], "rtv-a", "rtv-a")).toBe(true);
    expect(canRespondAssignedQuote(["representante"], "rtv-b", "rtv-a")).toBe(false);
    expect(canRespondAssignedQuote(["cliente", "logistica"], "rtv-a", "rtv-a")).toBe(false);
    expect(canRespondAssignedQuote(["gestor"], "gestor", null)).toBe(true);
    expect(canRespondAssignedQuote(["representante"], "rtv-a", null)).toBe(false);
  });
  it("oferece somente integrantes comerciais, sem duplicar pessoas com vários perfis", () => {
    expect(
      commercialMembers([
        { user_id: "a", role: "cliente" },
        { user_id: "b", role: "representante" },
        { user_id: "b", role: "gestor" },
        { user_id: "c", role: "logistica" },
      ]),
    ).toEqual([{ user_id: "b", role: "representante" }]);
  });
});
