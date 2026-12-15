import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

/** Whether accepted orders wait for management before logistics; administrators only. */
export function ApprovalRule({
  company,
  canEdit,
}: {
  company: { id: string; requires_order_approval: boolean };
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: async (required: boolean) => {
      const { data, error } = await supabase
        .from("companies")
        .update({ requires_order_approval: required })
        .eq("id", company.id)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Somente administradores alteram essa regra.");
      return required;
    },
    onSuccess: async (required) => {
      await queryClient.invalidateQueries({ queryKey: ["companies"] });
      toast.success(
        required
          ? "Novos pedidos passarão pela aprovação da gestão."
          : "Novos pedidos seguirão direto para a logística.",
      );
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar a regra."),
  });
  return (
    <section aria-labelledby="regra-aprovacao">
      <h2 id="regra-aprovacao" className="text-lg font-semibold">
        Aprovação de pedidos
      </h2>
      <div className="mt-3 flex items-start gap-3">
        <Checkbox
          id="requires-approval"
          className="mt-0.5"
          checked={company.requires_order_approval}
          disabled={!canEdit || change.isPending}
          onCheckedChange={(checked) => change.mutate(checked === true)}
        />
        <div>
          <Label htmlFor="requires-approval">Exigir aprovação da gestão antes da logística</Label>
          <p className="mt-1 text-sm text-muted-foreground">
            {company.requires_order_approval
              ? "Cada pedido aceito espera a aprovação antes de entrar na fila da logística."
              : "Cada pedido aceito entra direto na fila da logística."}{" "}
            A mudança vale para os próximos pedidos.
          </p>
        </div>
      </div>
    </section>
  );
}
