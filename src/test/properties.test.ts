import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import {
  parsePropertyKml,
  readPropertyFile,
  validateProperty,
  type PropertyDraft,
} from "@/lib/properties";

const wrap = (body: string) =>
  `<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${body}</Document></kml>`;
const point = wrap(
  "<Placemark><name>Fazenda Boa Vista</name><Point><coordinates>-47.8,-21.2,0</coordinates></Point></Placemark>",
);
const draft: PropertyDraft = {
  name: "Boa Vista",
  city: "Ribeirão Preto",
  state: "SP",
  address: "",
  reference: "",
  latitude: "",
  longitude: "",
};

describe("importação de propriedades", () => {
  it("preserva nome e ordem longitude/latitude de um ponto", () => {
    expect(parsePropertyKml(point)[0]).toMatchObject({
      name: "Fazenda Boa Vista",
      longitude: -47.8,
      latitude: -21.2,
    });
  });
  it("preserva o contorno e calcula o centro dos limites", () => {
    const result = parsePropertyKml(
      wrap(
        "<Placemark><name>Talhão</name><Polygon><outerBoundaryIs><LinearRing><coordinates>-48,-22 -46,-22 -46,-20 -48,-20 -48,-22</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>",
      ),
    );
    expect(result[0]).toMatchObject({
      longitude: -47,
      latitude: -21,
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-48, -22],
            [-46, -22],
            [-46, -20],
            [-48, -20],
            [-48, -22],
          ],
        ],
      },
    });
  });
  it("não importa trajetos como propriedades", () => {
    expect(() =>
      parsePropertyKml(
        wrap(
          "<Placemark><LineString><coordinates>-48,-22 -46,-20</coordinates></LineString></Placemark>",
        ),
      ),
    ).toThrow("Nenhum ponto");
  });
  it("rejeita XML inválido e coordenadas fora da faixa", () => {
    expect(() => parsePropertyKml("<kml>")).toThrow("KML válido");
    expect(() => parsePropertyKml(point.replace("-47.8,-21.2", "-200,-21.2"))).toThrow(
      "coordenadas inválidas",
    );
  });
  it("lê doc.kml dentro de um KMZ", async () => {
    const bytes = zipSync({ "doc.kml": strToU8(point) });
    const file = {
      name: "fazenda.kmz",
      size: bytes.length,
      arrayBuffer: async () => bytes.buffer,
    } as File;
    expect((await readPropertyFile(file))[0]?.name).toBe("Fazenda Boa Vista");
  });
  it("revisa cada propriedade de um arquivo com vários pontos", () => {
    expect(
      parsePropertyKml(
        point.replace(
          "</Document>",
          "<Placemark><name>Outra fazenda</name><Point><coordinates>-48,-22</coordinates></Point></Placemark></Document>",
        ),
      ).map((p) => p.name),
    ).toEqual(["Fazenda Boa Vista", "Outra fazenda"]);
  });
});

describe("cadastro de propriedade", () => {
  it("permite cadastrar sem coordenadas", () => {
    expect(validateProperty(draft)).toMatchObject({
      latitude: null,
      longitude: null,
      name: "Boa Vista",
      state: "SP",
    });
  });
  it("exige município e UF válida", () => {
    expect(() => validateProperty({ ...draft, city: " " })).toThrow("município");
    expect(() => validateProperty({ ...draft, state: "XX" })).toThrow("estado válido");
  });
  it("exige coordenadas em par e aceita vírgula decimal", () => {
    expect(() => validateProperty({ ...draft, latitude: "-21" })).toThrow("juntas");
    expect(validateProperty({ ...draft, latitude: "-21,2", longitude: "-47,8" })).toMatchObject({
      latitude: -21.2,
      longitude: -47.8,
    });
  });
});
