export function isCommercialRole(role: string) {
  return ["administrador", "gestor", "representante"].includes(role);
}
export function canAssignQuotes(roles: readonly string[]) {
  return roles.some((role) => role === "administrador" || role === "gestor");
}
export function canRespondAssignedQuote(
  roles: readonly string[],
  userId: string,
  assignedId: string | null,
) {
  return canAssignQuotes(roles) || (roles.includes("representante") && userId === assignedId);
}
export function commercialMembers<T extends { user_id: string; role: string }>(members: T[]): T[] {
  return members
    .filter((member) => isCommercialRole(member.role))
    .filter(
      (member, index, all) => all.findIndex((other) => other.user_id === member.user_id) === index,
    );
}
export function memberLabel(member: { display_name: string; title: string | null; role: string }) {
  return (
    member.display_name ||
    member.title ||
    (
      {
        administrador: "Administrador",
        gestor: "Gestor",
        representante: "Representante",
      } as Record<string, string>
    )[member.role] ||
    "Integrante"
  );
}
export function selectRegionRtv<
  T extends { city: string | null; state: string; rtv_user_id: string | null },
>(areas: T[], city: string, state: string) {
  const matching = areas.filter(
    (area) =>
      area.state === state &&
      (area.city === null || area.city.trim().toLowerCase() === city.trim().toLowerCase()),
  );
  return (
    matching.find((area) => area.city !== null)?.rtv_user_id ??
    (matching.some((area) => area.city !== null)
      ? null
      : (matching.find((area) => area.city === null)?.rtv_user_id ?? null))
  );
}
