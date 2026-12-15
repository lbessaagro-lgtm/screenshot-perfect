import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { roleAllows } from "@/lib/hierarchy";
import { alwaysHasPriceAutonomy } from "@/lib/proposals";
import { companyPermissionsQuery, companyTeamQuery, currentUserId } from "@/lib/queries";
import { TEAM_ROLE_LABELS, membershipStatus, teamErrorMessage } from "@/lib/team";

const RESPONDER_ROLES = ["administrador", "gestor", "representante"];

/** Who sends prices straight to the producer and who waits for management's approval. */
export function PriceAutonomy({ companyId }: { companyId: string }) {
  const client = useQueryClient();
  const { data: members } = useSuspenseQuery(companyTeamQuery(companyId));
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(companyId));
  const me = useQuery({ queryKey: ["me"], queryFn: currentUserId, staleTime: Infinity });
  const canEdit = members.some(
    (member) =>
      member.user_id === me.data &&
      membershipStatus(member) === "ativo" &&
      roleAllows(permissions, member.role, "aprovacoes"),
  );
  const change = useMutation({
    mutationFn: async (input: { id: string; autonomy: boolean }) => {
      const { error } = await supabase.rpc("set_member_price_autonomy", {
        p_member_id: input.id,
        p_autonomy: input.autonomy,
      });
      if (error) throw error;
      return input.autonomy;
    },
    onSuccess: async (autonomy) => {
      await client.invalidateQueries({ queryKey: ["company", companyId, "team"] });
      toast.success(
        autonomy
          ? "As propostas dessa pessoa vão direto ao produtor."
          : "As propostas dessa pessoa passam pela aprovação da gestão.",
      );
    },
    onError: (error) =>
      toast.error(teamErrorMessage(error, "Não foi possível alterar a autonomia de preços.")),
  });
  const responders = members.filter((member) => RESPONDER_ROLES.includes(member.role));

  return (
    <section className="pt-4" aria-labelledby="price-autonomy">
      <h2 id="price-autonomy" className="text-lg font-bold">
        Autonomia de preços
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Quem tem autonomia envia a proposta direto ao produtor. Sem autonomia, a proposta espera a
        aprovação da gestão antes de o produtor ver.{" "}
        {canEdit
          ? "Você não altera a sua própria autonomia."
          : "Somente quem aprova propostas altera essa escolha."}
      </p>
      <ul className="mt-4 divide-y border-y">
        {responders.map((member) => {
          const name = member.display_name || member.title || "Integrante da equipe";
          const always = alwaysHasPriceAutonomy(permissions, member.role);
          return (
            <li
              key={member.id}
              className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 py-4"
            >
              <Checkbox
                id={`autonomy-${member.id}`}
                className="mt-0.5"
                aria-label={`Autonomia de preços de ${name}`}
                checked={always || member.price_autonomy}
                disabled={!canEdit || always || member.user_id === me.data || change.isPending}
                onCheckedChange={(checked) =>
                  change.mutate({ id: member.id, autonomy: checked === true })
                }
              />
              <div className="min-w-0">
                <p className="break-words font-semibold">{name}</p>
                <p className="break-words text-sm text-muted-foreground">
                  {TEAM_ROLE_LABELS[member.role]} ·{" "}
                  {always
                    ? "aprova propostas e sempre tem autonomia"
                    : member.price_autonomy
                      ? "envia propostas direto ao produtor"
                      : "precisa da aprovação da gestão"}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
