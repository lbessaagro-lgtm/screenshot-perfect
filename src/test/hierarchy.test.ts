import { describe, expect, it } from "vitest";
import {
  anyRoleAllows,
  buildTeamTree,
  leaderOptions,
  levelNameTaken,
  levelSchema,
  roleAllows,
  wouldCreateCycle,
} from "@/lib/hierarchy";

const team = [
  { id: "diretor", user_id: "u1", leader_member_id: null },
  { id: "gerente", user_id: "u2", leader_member_id: "diretor" },
  { id: "rtv", user_id: "u3", leader_member_id: "gerente" },
  { id: "logistica", user_id: "u4", leader_member_id: null },
];

describe("permissões por perfil", () => {
  it("sem configuração mantém o padrão inicial de cada perfil", () => {
    expect(roleAllows([], "gestor", "catalogo")).toBe(true);
    expect(roleAllows([], "representante", "catalogo")).toBe(false);
    for (const role of ["gestor", "representante", "logistica"])
      expect(roleAllows([], role, "pedidos")).toBe(true);
    for (const role of ["gestor", "representante", "logistica"])
      expect(roleAllows([], role, "regioes")).toBe(false);
    expect(roleAllows([], "gestor", "cotacoes")).toBe(true);
    expect(roleAllows([], "representante", "cotacoes")).toBe(false);
    expect(roleAllows([], "logistica", "cotacoes")).toBe(false);
    expect(roleAllows([], "gestor", "clientes")).toBe(true);
    expect(roleAllows([], "representante", "clientes")).toBe(false);
    expect(roleAllows([], "logistica", "clientes")).toBe(false);
    expect(roleAllows([], "gestor", "visitas")).toBe(true);
    expect(roleAllows([], "representante", "visitas")).toBe(false);
    expect(roleAllows([], "logistica", "visitas")).toBe(false);
    expect(roleAllows([], "gestor", "aprovacoes")).toBe(true);
    expect(roleAllows([], "representante", "aprovacoes")).toBe(false);
    expect(roleAllows([], "logistica", "aprovacoes")).toBe(false);
    expect(roleAllows([], "administrador", "aprovacoes")).toBe(true);
  });
  it("a escolha da empresa substitui o padrão do perfil", () => {
    const rows = [
      { role: "gestor", permission: "catalogo", allowed: false },
      { role: "representante", permission: "catalogo", allowed: true },
      { role: "gestor", permission: "regioes", allowed: true },
      { role: "representante", permission: "cotacoes", allowed: true },
      { role: "gestor", permission: "cotacoes", allowed: false },
    ];
    expect(roleAllows(rows, "gestor", "catalogo")).toBe(false);
    expect(roleAllows(rows, "representante", "catalogo")).toBe(true);
    expect(roleAllows(rows, "gestor", "regioes")).toBe(true);
    expect(roleAllows(rows, "logistica", "regioes")).toBe(false);
    expect(roleAllows(rows, "representante", "cotacoes")).toBe(true);
    expect(roleAllows(rows, "gestor", "cotacoes")).toBe(false);
    expect(roleAllows(rows, "representante", "clientes")).toBe(false);
    expect(
      roleAllows(
        [{ role: "representante", permission: "clientes", allowed: true }],
        "representante",
        "clientes",
      ),
    ).toBe(true);
  });
  it("administrador sempre pode e cliente nunca recebe essas permissões", () => {
    const rows = [
      { role: "administrador", permission: "catalogo", allowed: false },
      { role: "cliente", permission: "pedidos", allowed: true },
    ];
    expect(roleAllows(rows, "administrador", "catalogo")).toBe(true);
    expect(roleAllows(rows, "cliente", "pedidos")).toBe(false);
  });
  it("quem tem mais de um perfil pode pelo perfil que permite", () => {
    expect(anyRoleAllows([], ["representante", "gestor"], "catalogo")).toBe(true);
    expect(anyRoleAllows([], ["representante", "cliente"], "catalogo")).toBe(false);
  });
});

describe("liderança da equipe", () => {
  it("impede que um líder passe a responder a quem já responde a ele", () => {
    expect(wouldCreateCycle(team, "diretor", "rtv")).toBe(true);
    expect(wouldCreateCycle(team, "diretor", "gerente")).toBe(true);
    expect(wouldCreateCycle(team, "rtv", "diretor")).toBe(false);
    expect(wouldCreateCycle(team, "logistica", "rtv")).toBe(false);
  });
  it("não oferece a própria pessoa nem subordinados como líder", () => {
    const sameUser = { id: "diretor-rtv", user_id: "u1", leader_member_id: null };
    const options = leaderOptions([...team, sameUser], team[0]!).map((member) => member.id);
    expect(options).toEqual(["logistica"]);
    expect(leaderOptions(team, team[2]!).map((member) => member.id)).toEqual([
      "diretor",
      "gerente",
      "logistica",
    ]);
  });
  it("lista cada líder seguido de quem responde a ele", () => {
    expect(buildTeamTree(team).map((row) => [row.member.id, row.depth])).toEqual([
      ["diretor", 0],
      ["gerente", 1],
      ["rtv", 2],
      ["logistica", 0],
    ]);
  });
  it("mostra todos mesmo com líder removido ou dados em ciclo", () => {
    const broken = [
      { id: "a", user_id: "u1", leader_member_id: "b" },
      { id: "b", user_id: "u2", leader_member_id: "a" },
      { id: "c", user_id: "u3", leader_member_id: "sumiu" },
    ];
    expect(
      buildTeamTree(broken)
        .map((row) => row.member.id)
        .sort(),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("níveis da empresa", () => {
  it("exige nome de 1 a 60 caracteres", () => {
    expect(levelSchema.parse({ name: "  Diretoria  " }).name).toBe("Diretoria");
    expect(levelSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(levelSchema.safeParse({ name: "a".repeat(61) }).success).toBe(false);
  });
  it("não repete nome de nível, ignorando maiúsculas e o próprio nível", () => {
    const levels = [{ id: "1", name: "Diretoria" }];
    expect(levelNameTaken(levels, " diretoria ")).toBe(true);
    expect(levelNameTaken(levels, "Diretoria", "1")).toBe(false);
    expect(levelNameTaken(levels, "Gerência")).toBe(false);
  });
});
