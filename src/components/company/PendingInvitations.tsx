import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { formatDateTime } from "@/lib/format";
import { pendingInvitationsQuery } from "@/lib/queries";
import { TEAM_ROLE_LABELS, teamErrorMessage } from "@/lib/team";

export function PendingInvitations() {
  const client = useQueryClient();
  const { data: invitations } = useSuspenseQuery(pendingInvitationsQuery);
  const accept = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("accept_company_invitation", { p_invitation_id: id });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["team"] }),
        client.invalidateQueries({ queryKey: ["companies"] }),
        client.invalidateQueries({ queryKey: ["company"] }),
      ]);
      toast.success("Convite aceito. Você agora faz parte da equipe.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível aceitar o convite.")),
  });
  if (!invitations.length) return null;
  return (
    <section className="rounded-sm border bg-card p-4" aria-labelledby="pending-invitations">
      <h2 id="pending-invitations" className="text-lg font-semibold">
        Convites para você
      </h2>
      <ul className="mt-2 divide-y">
        {invitations.map((invite) => (
          <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="break-words font-semibold">{invite.company_name}</p>
              <p className="text-sm text-muted-foreground">
                {TEAM_ROLE_LABELS[invite.role]}
                {invite.title ? ` · ${invite.title}` : ""}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Válido até {formatDateTime(invite.expires_at)}
              </p>
            </div>
            <Button disabled={accept.isPending} onClick={() => accept.mutate(invite.id)}>
              Aceitar convite
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
