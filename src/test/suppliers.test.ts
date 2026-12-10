import { describe, expect, it } from "vitest";
import {
  compareSupplierDistance,
  parseCompanyLocation,
  supplierDistanceKm,
  withinSupplierRadius,
} from "@/lib/suppliers";

describe("localização comercial", () => {
  it("aceita localização opcional e coordenadas com vírgula", () => {
    expect(parseCompanyLocation("", "")).toEqual({ latitude: null, longitude: null });
    expect(parseCompanyLocation("-21,17", "-47,81")).toEqual({
      latitude: -21.17,
      longitude: -47.81,
    });
  });
  it("exige o par válido de coordenadas", () => {
    for (const [latitude, longitude] of [
      ["0", ""],
      ["91", "0"],
      ["0", "181"],
      ["NaN", "0"],
      ["Infinity", "0"],
    ]) {
      expect(() => parseCompanyLocation(latitude ?? "", longitude ?? "")).toThrow();
    }
  });
  it("mede em linha reta e aceita coordenadas zero", () => {
    expect(
      supplierDistanceKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 }),
    ).toBeCloseTo(111.195, 3);
    expect(
      supplierDistanceKm({ latitude: -21, longitude: -47 }, { latitude: -21, longitude: -47 }),
    ).toBe(0);
  });
  it("não inventa distância quando a localização é desconhecida", () => {
    expect(supplierDistanceKm(null, { latitude: 0, longitude: 0 })).toBeNull();
    expect(
      supplierDistanceKm({ latitude: 0, longitude: 0 }, { latitude: null, longitude: null }),
    ).toBeNull();
  });
  it("mantém fornecedores sem localização somente quando não há limite", () => {
    expect(withinSupplierRadius(null, null)).toBe(true);
    expect(withinSupplierRadius(null, 50)).toBe(false);
    expect(withinSupplierRadius(50, 50)).toBe(true);
    expect(withinSupplierRadius(50.001, 50)).toBe(false);
  });
  it("ordena os mais próximos primeiro e desconhecidos por último", () => {
    const items = [
      { name: "Sem sede", distanceKm: null },
      { name: "Distante", distanceKm: 100 },
      { name: "Próxima", distanceKm: 10 },
    ];
    expect(items.sort(compareSupplierDistance).map((item) => item.name)).toEqual([
      "Próxima",
      "Distante",
      "Sem sede",
    ]);
  });
});
