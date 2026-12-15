import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import {
  CONFIGURABLE_ROLES,
  PERMISSIONS,
  isConfigurable,
  roleAllows,
  type PermissionKey,
} from "@/lib/hierarchy";
import { companyPermissionsQuery } from "@/lib/queries";
import { TEAM_ROLE_LABELS, teamErrorMessage } from "@/lib/team";

export function RolePermissions({ companyId, canEdit }: { companyId: string; canEdit: boolean }) {
  const client = useQueryClient();
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(companyId));
  const change = useMutation({
    mutationFn: async (input: {
      role: (typeof CONFIGURABLE_ROLES)[number];
      permission: PermissionKey;
      allowed: boolean;
    }) => {
      const { error } = await supabase.rpc("set_company_role_permission", {
        p_company_id: companyId,
        p_role: input.role,
        p_permission: input.permission,
        p_allowed: input.allowed,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["company", companyId, "permissions"] });
      toast.success("Permissão atualizada.");
    },
    onError: (error) =>
      toast.error(teamErrorMessage(error, "Não foi possível alterar a permissão.")),
  });
  return (
    <section aria-labelledby="team-permissions">
      <h2 id="team-permissions" className="text-lg font-semibold">
        Permissões por perfil
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Administradores têm acesso total. O RTV trabalha somente com a própria carteira, visitas e
        cotações atribuídas.{" "}
        {canEdit
          ? "Marque o que o gerente e a logística podem fazer nesta empresa."
          : "Somente administradores alteram estas permissões."}
      </p>
      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        {CONFIGURABLE_ROLES.map((role) => (
          <fieldset key={role} className="min-w-0 border-t pt-4">
            <legend className="pr-2 font-semibold">{TEAM_ROLE_LABELS[role]}</legend>
            <ul className="space-y-3">
              {PERMISSIONS.filter((permission) => isConfigurable(role, permission.key)).map(
                (permission) => {
                  const id = `permission-${role}-${permission.key}`;
                  return (
                    <li key={permission.key} className="flex items-start gap-3">
                      <Checkbox
                        id={id}
                        className="mt-0.5"
                        checked={roleAllows(permissions, role, permission.key)}
                        disabled={!canEdit || change.isPending}
                        onCheckedChange={(checked) =>
                          change.mutate({
                            role,
                            permission: permission.key,
                            allowed: checked === true,
                          })
                        }
                      />
                      <label htmlFor={id} className="min-w-0 text-sm">
                        {permission.label}
                      </label>
                    </li>
                  );
                },
              )}
            </ul>
          </fieldset>
        ))}
      </div>
    </section>
  );
}
