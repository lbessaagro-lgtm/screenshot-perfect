export type Location = { latitude: number | null; longitude: number | null };

export function hasLocation(
  location: Location,
): location is { latitude: number; longitude: number } {
  return (
    location.latitude !== null &&
    location.longitude !== null &&
    Number.isFinite(location.latitude) &&
    Number.isFinite(location.longitude) &&
    Math.abs(location.latitude) <= 90 &&
    Math.abs(location.longitude) <= 180
  );
}

export function parseCompanyLocation(latitudeText: string, longitudeText: string): Location {
  const lat = latitudeText.trim().replace(",", ".");
  const lon = longitudeText.trim().replace(",", ".");
  if (!lat && !lon) return { latitude: null, longitude: null };
  const location = { latitude: Number(lat), longitude: Number(lon) };
  if (!lat || !lon || !hasLocation(location)) {
    throw new Error("Informe latitude entre -90 e 90 e longitude entre -180 e 180, juntas.");
  }
  return location;
}

/** Great-circle distance, not road distance or commercial coverage. */
export function supplierDistanceKm(origin: Location | null, destination: Location): number | null {
  if (!origin || !hasLocation(origin) || !hasLocation(destination)) return null;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(destination.latitude - origin.latitude);
  const dLon = radians(destination.longitude - origin.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(origin.latitude)) *
      Math.cos(radians(destination.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

export function withinSupplierRadius(distanceKm: number | null, radiusKm: number | null) {
  return radiusKm === null || (distanceKm !== null && distanceKm <= radiusKm);
}

export function compareSupplierDistance(
  a: { name: string; distanceKm: number | null },
  b: { name: string; distanceKm: number | null },
) {
  return (
    (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.name.localeCompare(b.name, "pt-BR")
  );
}
