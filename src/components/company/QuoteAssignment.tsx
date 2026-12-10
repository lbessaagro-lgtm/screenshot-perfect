import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { teamErrorMessage } from "@/lib/team";
import { commercialMembers, memberLabel } from "@/lib/territories";

export function QuoteAssignment({
  requestId,
  companyId,
  assignedId,
  team,
  editable,
}: {
  requestId: string;
  companyId: string;
  assignedId: string | null;
  team: Database["public"]["Tables"]["company_members"]["Row"][];
  editable: boolean;
}) {
  const client = useQueryClient();
  const members = commercialMembers(team);
  const current = members.find((member) => member.user_id === assignedId);
  const [rtv, setRtv] = useState(current?.user_id ?? "");
  const change = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("assign_quote_representative", {
        p_request_id: requestId,
        p_company_id: companyId,
        ...(rtv ? { p_rtv_user_id: rtv } : {}),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["company", companyId] }),
        client.invalidateQueries({ queryKey: ["request", requestId] }),
      ]);
      toast.success("Responsável pela cotação atualizado.");
    },
    onError: (error) =>
      toast.error(teamErrorMessage(error, "Não foi possível redirecionar a cotação.")),
  });
  return (
    <div className="mt-2 space-y-2">
      <p className="text-xs text-muted-foreground">
        {current ? `RTV: ${memberLabel(current)}` : "Sem RTV · atendimento pela gestão"}
      </p>
      {editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={`quote-rtv-${requestId}`} className="sr-only">
            Responsável pela cotação
          </Label>
          <select
            id={`quote-rtv-${requestId}`}
            className={`${selectClass} max-w-56`}
            value={rtv}
            onChange={(event) => setRtv(event.target.value)}
          >
            <option value="">Sem RTV · gestão</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {memberLabel(member)}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            disabled={change.isPending || rtv === (current?.user_id ?? "")}
            onClick={() => change.mutate()}
          >
            Redirecionar
          </Button>
        </div>
      ) : null}
    </div>
  );
}
