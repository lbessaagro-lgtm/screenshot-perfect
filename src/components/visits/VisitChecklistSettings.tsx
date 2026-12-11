import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { companyVisitChecklistQuery } from "@/lib/queries";
import { teamErrorMessage } from "@/lib/team";
import { checklistLabelSchema, checklistLabelTaken } from "@/lib/visits";

export function VisitChecklistSettings({
  companyId,
  canEdit,
}: {
  companyId: string;
  canEdit: boolean;
}) {
  const client = useQueryClient();
  const { data: items } = useSuspenseQuery(companyVisitChecklistQuery(companyId));
  const [label, setLabel] = useState("");
  const refresh = () =>
    client.invalidateQueries({ queryKey: ["company", companyId, "visit-checklist"] });
  const add = useMutation({
    mutationFn: async () => {
      const parsed = checklistLabelSchema.safeParse(label);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Revise o item.");
      if (checklistLabelTaken(items, parsed.data))
        throw new Error("Este item já está no checklist.");
      const { error } = await supabase.from("company_visit_checklist_items").insert({
        company_id: companyId,
        label: parsed.data,
        position: items.reduce((max, item) => Math.max(max, item.position), 0) + 1,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setLabel("");
      await refresh();
      toast.success("Item adicionado ao checklist.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível adicionar o item.")),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("company_visit_checklist_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refresh();
      toast.success("Item removido. Visitas já agendadas mantêm o checklist que receberam.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível remover o item.")),
  });
  const move = useMutation({
    mutationFn: async ({ index, step }: { index: number; step: -1 | 1 }) => {
      const current = items[index];
      const other = items[index + step];
      if (!current || !other) return;
      const first = await supabase
        .from("company_visit_checklist_items")
        .update({ position: other.position })
        .eq("id", current.id);
      if (first.error) throw first.error;
      const second = await supabase
        .from("company_visit_checklist_items")
        .update({ position: current.position })
        .eq("id", other.id);
      if (second.error) throw second.error;
    },
    onSuccess: refresh,
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível reordenar.")),
  });
  const busy = add.isPending || remove.isPending || move.isPending;
  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate();
  }
  return (
    <section aria-labelledby="visit-checklist" className="border-t pt-6">
      <h2 id="visit-checklist" className="text-xl font-bold">
        Checklist da empresa
      </h2>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Cada nova visita recebe uma cópia destes itens. Alterações valem para as próximas visitas.
      </p>
      {items.length ? (
        <ol className="mt-4 divide-y border-y">
          {items.map((item, index) => (
            <li
              key={item.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
            >
              <span className="min-w-0 break-words text-sm">
                {index + 1}. {item.label}
              </span>
              {canEdit ? (
                <span className="flex shrink-0 gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={busy || index === 0}
                    aria-label={`Subir ${item.label}`}
                    onClick={() => move.mutate({ index, step: -1 })}
                  >
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={busy || index === items.length - 1}
                    aria-label={`Descer ${item.label}`}
                    onClick={() => move.mutate({ index, step: 1 })}
                  >
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={busy}
                    aria-label={`Remover ${item.label}`}
                    onClick={() => remove.mutate(item.id)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {canEdit
            ? "Nenhum item ainda. Adicione o que deve ser conferido em cada visita."
            : "A gestão ainda não definiu um checklist para as visitas."}
        </p>
      )}
      {canEdit ? (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Input
            aria-label="Novo item do checklist"
            placeholder="Ex.: Avaliar presença de pragas"
            maxLength={120}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
          <Button type="submit" variant="outline" disabled={busy || !label.trim()}>
            <Plus aria-hidden="true" /> Adicionar item
          </Button>
        </form>
      ) : null}
    </section>
  );
}
