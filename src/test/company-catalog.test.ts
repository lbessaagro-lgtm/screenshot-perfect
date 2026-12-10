import { describe, expect, it } from "vitest";
import { canManageCatalog, companyProductSchema } from "@/lib/company-catalog";

describe("Gestão do catálogo da própria revenda", () => {
  it("permite administrador e gestor", () => {
    expect(canManageCatalog("administrador")).toBe(true);
    expect(canManageCatalog("gestor")).toBe(true);
  });
  it("não permite representante, cliente ou logística editar", () => {
    for (const role of ["representante", "cliente", "logistica", "outro"]) {
      expect(canManageCatalog(role)).toBe(false);
    }
  });
});
const product = {
  name: "dna Cana Nutri",
  brand: "DNAgro",
  package: "Galão 20 L",
  unit: "L",
  unit_price: 38.9,
  available: true,
  catalog_product_id: null,
};
describe("Produto comercial", () => {
  it("preserva preço e disponibilidade da revenda", () => {
    expect(companyProductSchema.parse(product).unit_price).toBe(38.9);
    expect(companyProductSchema.parse({ ...product, available: false }).available).toBe(false);
  });
  it("exige preço positivo e finito", () => {
    for (const unit_price of [0, -1, Infinity, NaN])
      expect(companyProductSchema.safeParse({ ...product, unit_price }).success).toBe(false);
  });
  it("exige nome e unidade válida", () => {
    expect(companyProductSchema.safeParse({ ...product, name: " " }).success).toBe(false);
    expect(companyProductSchema.safeParse({ ...product, unit: "inválida" }).success).toBe(false);
  });
});
