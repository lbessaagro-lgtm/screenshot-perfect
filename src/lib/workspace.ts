import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { supabase } from "@/integrations/supabase/client";
import {
  PROFILE_ROLE,
  modulesFor,
  profilesFor,
  resolveProfile,
  type ModuleKey,
  type Profile,
} from "@/lib/profiles";
import { currentUserId, myCompaniesQuery } from "@/lib/queries";

/** Who the signed-in person is for the app: base profile, active company roles and permissions. */
export const accessQuery = queryOptions({
  // Under "companies" so every membership change already refreshes it.
  queryKey: ["companies", "access"],
  staleTime: 60_000,
  queryFn: async () => {
    const userId = await currentUserId();
    const today = new Date().toISOString().slice(0, 10);
    const [kind, memberships, permissions] = await Promise.all([
      supabase.from("account_profiles").select("kind").eq("user_id", userId).maybeSingle(),
      supabase
        .from("company_members")
        .select("company_id, role")
        .eq("user_id", userId)
        .lte("starts_on", today)
        .or(`ends_on.is.null,ends_on.gte.${today}`),
      supabase.from("company_role_permissions").select("company_id, role, permission, allowed"),
    ]);
    if (kind.error) throw kind.error;
    if (memberships.error) throw memberships.error;
    if (permissions.error) throw permissions.error;
    return {
      userId,
      kind: kind.data?.kind ?? null,
      memberships: memberships.data,
      permissions: permissions.data,
    };
  },
});
export type Access = Awaited<ReturnType<NonNullable<typeof accessQuery.queryFn>>>;

const KEY = "wefarm:perfil:";
const listeners = new Set<() => void>();

/** The environment a multi-profile account chose last; only a preference, never an authorisation. */
export function storedProfile(userId: string) {
  try {
    return window.localStorage.getItem(KEY + userId);
  } catch {
    return null;
  }
}
export function chooseProfile(userId: string, profile: Profile) {
  try {
    window.localStorage.setItem(KEY + userId, profile);
  } catch {
    // Without storage the choice simply does not survive a reload.
  }
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function activeProfile(access: Access) {
  return resolveProfile(profilesFor(access.kind, access.memberships), storedProfile(access.userId));
}

export function useWorkspace() {
  const { data: access } = useSuspenseQuery(accessQuery);
  const stored = useSyncExternalStore(
    subscribe,
    () => storedProfile(access.userId),
    () => null,
  );
  const profiles = profilesFor(access.kind, access.memberships);
  const profile = resolveProfile(profiles, stored);
  const modules = profile ? modulesFor(profile, access.memberships, access.permissions) : [];
  return {
    access,
    profiles,
    profile,
    modules,
    has: (module: ModuleKey) => modules.some((item) => item.module === module),
  };
}

/** Company links of the active environment only, so each profile works with its own role. */
export function useProfileMemberships() {
  const { profile } = useWorkspace();
  const { data } = useSuspenseQuery(myCompaniesQuery);
  const role = profile && profile !== "produtor" ? PROFILE_ROLE[profile] : null;
  return { data: data.filter((membership) => membership.role === role) };
}
