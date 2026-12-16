import { describe, expect, it } from "vitest";

import {
  canOpenPath,
  homeOf,
  modulesFor,
  profilesFor,
  resolveProfile,
  type Profile,
} from "@/lib/profiles";

const member = (role: string, company_id = "c1") => ({ company_id, role });
const open = (
  profile: Profile,
  path: string,
  role?: string,
  rows: Parameters<typeof canOpenPath>[3] = [],
) => canOpenPath(profile, path, role ? [member(role)] : [], rows);

const SELLER_PATHS = [
  "/empresa",
  "/empresa/cotacao/abc",
  "/empresa/pedidos",
  "/empresa/pedido/abc",
  "/empresa/clientes",
  "/empresa/visitas",
  "/empresa/visita/abc",
  "/empresa/catalogo",
  "/empresa/equipe",
  "/empresa/configuracoes",
];
const PRODUCER_PATHS = [
  "/produtor",
  "/produtor/cotacao/nova",
  "/produtor/cotacao/abc",
  "/produtor/pedido/abc",
  "/produtor/propriedades",
  "/produtor/cotacoes",
  "/produtor/pedidos",
  "/produtor/estoque",
];

describe("perfis de uma conta", () => {
  it("a conta de produtor tem só o ambiente do produtor", () => {
    expect(profilesFor("produtor", [])).toEqual(["produtor"]);
  });
  it("cada vínculo com a revenda dá o ambiente do seu papel", () => {
    expect(profilesFor(null, [member("representante")])).toEqual(["rtv"]);
    expect(profilesFor(null, [member("gestor")])).toEqual(["gerente"]);
    expect(profilesFor("revenda", [member("administrador")])).toEqual(["revenda"]);
    expect(profilesFor(null, [member("logistica")])).toEqual(["logistica"]);
  });
  it("cliente da revenda e conta sem perfil não recebem ambiente", () => {
    expect(profilesFor(null, [member("cliente")])).toEqual([]);
    expect(profilesFor(null, [])).toEqual([]);
  });
  it("quem tem mais de um perfil autorizado alterna entre eles", () => {
    const profiles = profilesFor("produtor", [member("administrador")]);
    expect(profiles).toEqual(["produtor", "revenda"]);
    expect(resolveProfile(profiles, "revenda")).toBe("revenda");
    expect(resolveProfile(profiles, null)).toBe("produtor");
  });
  it("uma preferência salva não concede um perfil não autorizado", () => {
    expect(resolveProfile(["produtor"], "revenda")).toBe("produtor");
    expect(resolveProfile([], "revenda")).toBeNull();
  });
});

describe("módulos por perfil", () => {
  it("o produtor não abre nenhuma tela da revenda", () => {
    for (const path of SELLER_PATHS) expect(open("produtor", path)).toBe(false);
    for (const path of PRODUCER_PATHS) expect(open("produtor", path)).toBe(true);
  });
  it("nenhum perfil de venda abre as telas do produtor", () => {
    for (const [profile, role] of [
      ["rtv", "representante"],
      ["gerente", "gestor"],
      ["revenda", "administrador"],
      ["logistica", "logistica"],
    ] as const)
      for (const path of PRODUCER_PATHS) expect(open(profile, path, role)).toBe(false);
  });
  it("o RTV fica com painel, carteira e visitas, sem pedidos nem administração", () => {
    expect(modulesFor("rtv", [member("representante")], []).map((item) => item.module)).toEqual([
      "painel",
      "clientes",
      "visitas",
      "assistente",
      "conta",
    ]);
    for (const path of [
      "/empresa/pedidos",
      "/empresa/pedido/abc",
      "/empresa/catalogo",
      "/empresa/equipe",
      "/empresa/configuracoes",
    ])
      expect(open("rtv", path, "representante")).toBe(false);
    expect(open("rtv", "/empresa/cotacao/abc", "representante")).toBe(true);
  });
  it("o gerente tem equipe, carteira, visitas e pedidos; catálogo e configurações só se autorizados", () => {
    expect(open("gerente", "/empresa/equipe", "gestor")).toBe(true);
    expect(open("gerente", "/empresa/pedidos", "gestor")).toBe(true);
    expect(open("gerente", "/empresa/catalogo", "gestor")).toBe(true);
    expect(
      open("gerente", "/empresa/catalogo", "gestor", [
        { company_id: "c1", role: "gestor", permission: "catalogo", allowed: false },
      ]),
    ).toBe(false);
    expect(
      open("gerente", "/empresa/configuracoes", "gestor", [
        { company_id: "c1", role: "gestor", permission: "visitas", allowed: false },
      ]),
    ).toBe(false);
    expect(
      open("gerente", "/empresa/configuracoes", "gestor", [
        { company_id: "c1", role: "gestor", permission: "visitas", allowed: false },
        { company_id: "c1", role: "gestor", permission: "regioes", allowed: true },
      ]),
    ).toBe(true);
  });
  it("a permissão de outra empresa não libera o módulo", () => {
    expect(
      open("gerente", "/empresa/catalogo", "gestor", [
        { company_id: "c1", role: "gestor", permission: "catalogo", allowed: false },
        { company_id: "outra", role: "gestor", permission: "catalogo", allowed: true },
      ]),
    ).toBe(false);
  });
  it("a revenda administra pedidos, clientes, catálogo, equipe e configurações", () => {
    for (const path of [
      "/empresa",
      "/empresa/pedidos",
      "/empresa/clientes",
      "/empresa/catalogo",
      "/empresa/equipe",
      "/empresa/configuracoes",
    ])
      expect(open("revenda", path, "administrador")).toBe(true);
  });
  it("a logística abre somente os pedidos", () => {
    expect(open("logistica", "/empresa/pedidos", "logistica")).toBe(true);
    expect(open("logistica", "/empresa", "logistica")).toBe(false);
    expect(open("logistica", "/empresa/clientes", "logistica")).toBe(false);
  });
  it("todos abrem as configurações pessoais e endereços desconhecidos são recusados", () => {
    expect(open("produtor", "/conta")).toBe(true);
    expect(open("rtv", "/conta/", "representante")).toBe(true);
    expect(open("revenda", "/empresa/financeiro", "administrador")).toBe(false);
  });
  it("cada perfil começa no seu próprio painel", () => {
    expect(homeOf("produtor")).toBe("/produtor");
    expect(homeOf("rtv")).toBe("/empresa");
    expect(homeOf("logistica")).toBe("/empresa/pedidos");
  });
});
