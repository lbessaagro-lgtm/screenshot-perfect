import { kml } from "@tmcw/togeojson";
import { strFromU8, unzipSync } from "fflate";
import type { Geometry, Position } from "geojson";

import { UFS } from "@/lib/constants";

export type ImportedProperty = {
  name: string;
  geometry: Geometry;
  latitude: number;
  longitude: number;
};

export type PropertyDraft = {
  name: string;
  city: string;
  state: string;
  address: string;
  reference: string;
  latitude: string;
  longitude: string;
};

export function geometryPositions(geometry: Geometry): Position[] {
  switch (geometry.type) {
    case "Point":
      return [geometry.coordinates];
    case "MultiPoint":
    case "LineString":
      return geometry.coordinates;
    case "Polygon":
    case "MultiLineString":
      return geometry.coordinates.flat();
    case "MultiPolygon":
      return geometry.coordinates.flat(2);
    case "GeometryCollection":
      return geometry.geometries.flatMap(geometryPositions);
  }
}

export function geometryCenter(geometry: Geometry) {
  const points = geometryPositions(geometry);
  if (
    !points.length ||
    points.some(
      ([lon, lat]) =>
        lon === undefined ||
        lat === undefined ||
        !Number.isFinite(lon) ||
        !Number.isFinite(lat) ||
        Math.abs(lon) > 180 ||
        Math.abs(lat) > 90,
    )
  ) {
    throw new Error("O arquivo contém coordenadas inválidas.");
  }
  let minLon = Infinity,
    maxLon = -Infinity,
    minLat = Infinity,
    maxLat = -Infinity;
  for (const point of points) {
    const lon = point[0];
    const lat = point[1];
    if (lon === undefined || lat === undefined) continue;
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  return { longitude: (minLon + maxLon) / 2, latitude: (minLat + maxLat) / 2 };
}

export function parsePropertyKml(xml: string): ImportedProperty[] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error("O arquivo contém declarações XML não permitidas.");
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (
    document.getElementsByTagName("parsererror").length ||
    document.documentElement.localName !== "kml"
  ) {
    throw new Error("Este arquivo não é um KML válido.");
  }
  const result: ImportedProperty[] = [];
  for (const feature of kml(document).features) {
    const geometry = feature.geometry;
    // Tracks and routes do not represent a property location or boundary.
    if (!geometry || !["Point", "Polygon", "MultiPolygon"].includes(geometry.type)) continue;
    const center = geometryCenter(geometry);
    const name = feature.properties?.["name"];
    result.push({
      name:
        typeof name === "string" && name.trim() ? name.trim() : `Propriedade ${result.length + 1}`,
      geometry,
      ...center,
    });
  }
  if (!result.length)
    throw new Error("Nenhum ponto ou contorno de propriedade foi encontrado no arquivo.");
  return result;
}

export async function readPropertyFile(file: File) {
  if (file.size > 5 * 1024 * 1024) throw new Error("O arquivo deve ter no máximo 5 MB.");
  if (/\.kml$/i.test(file.name)) return parsePropertyKml(await file.text());
  if (!/\.kmz$/i.test(file.name)) throw new Error("Selecione um arquivo KML ou KMZ.");
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => /\.kml$/i.test(entry.name) && entry.originalSize <= 10 * 1024 * 1024,
  });
  const names = Object.keys(entries).sort(
    (a, b) => Number(/(^|\/)doc\.kml$/i.test(b)) - Number(/(^|\/)doc\.kml$/i.test(a)),
  );
  const name = names[0];
  const content = name ? entries[name] : undefined;
  if (!content) throw new Error("O KMZ não contém um KML válido de até 10 MB.");
  return parsePropertyKml(strFromU8(content));
}

export function validateProperty(draft: PropertyDraft) {
  if (!draft.name.trim() || !draft.city.trim() || !UFS.some((uf) => uf === draft.state)) {
    throw new Error("Informe o nome, o município e um estado válido.");
  }
  const latText = draft.latitude.trim().replace(",", ".");
  const lonText = draft.longitude.trim().replace(",", ".");
  if (Boolean(latText) !== Boolean(lonText))
    throw new Error("Informe latitude e longitude juntas.");
  const latitude = latText ? Number(latText) : null;
  const longitude = lonText ? Number(lonText) : null;
  if (
    (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) ||
    (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180))
  ) {
    throw new Error("Latitude deve estar entre -90 e 90; longitude entre -180 e 180.");
  }
  return {
    name: draft.name.trim(),
    city: draft.city.trim(),
    state: draft.state,
    address: draft.address.trim() || null,
    reference: draft.reference.trim() || null,
    latitude,
    longitude,
  };
}
