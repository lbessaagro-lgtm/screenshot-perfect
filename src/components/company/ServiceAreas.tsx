import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CityInput, UfSelect, selectClass } from "@/components/fields";
import { DataTable, RowActions } from "@/components/layout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { companyAreasQuery, companyTeamQuery } from "@/lib/queries";
import { teamErrorMessage } from "@/lib/team";
import { commercialMembers, memberLabel } from "@/lib/territories";

type Area = Database["public"]["Tables"]["company_service_areas"]["Row"];
export function ServiceAreas({ companyId, canEdit }: { companyId: string; canEdit: boolean }) {
  const client = useQueryClient();
  const { data: areas } = useSuspenseQuery(companyAreasQuery(companyId));
  const { data: team } = useSuspenseQuery(companyTeamQuery(companyId));
  const members = commercialMembers(team);
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [rtv, setRtv] = useState("");
  const [editing, setEditing] = useState<Area | null>(null);
  const [removing, setRemoving] = useState<Area | null>(null);
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["company", companyId, "areas"] }),
      client.invalidateQueries({ queryKey: ["suppliers"] }),
    ]);
  const save = useMutation({
    mutationFn: async () => {
      if (!uf) throw new Error("Escolha o estado.");
      const values = {
        company_id: companyId,
        state: uf,
        city: city.trim() || null,
        rtv_user_id: rtv || null,
      };
      const result = editing
        ? await supabase
            .from("company_service_areas")
            .update(values)
            .eq("id", editing.id)
            .eq("company_id", companyId)
            .select("id")
            .single()
        : await supabase.from("company_service_areas").insert(values).select("id").single();
      if (result.error) throw result.error;
    },
    onSuccess: async () => {
      setEditing(null);
      setCity("");
      setRtv("");
      await refresh();
      toast.success("Região e responsável salvos.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível salvar a região.")),
  });
  const remove = useMutation({
    mutationFn: async (area: Area) => {
      const { error } = await supabase
        .from("company_service_areas")
        .delete()
        .eq("id", area.id)
        .eq("company_id", companyId)
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: async () => {
      setRemoving(null);
      await refresh();
      toast.success("Região removida.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível remover a região.")),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }
  function reset() {
    setEditing(null);
    setCity("");
    setUf("");
    setRtv("");
  }
  return (
    <section aria-labelledby="regioes">
      <h2 id="regioes" className="text-lg font-semibold">
        Regiões atendidas e responsáveis
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        O responsável municipal tem prioridade sobre o estadual. Alterações valem para novas
        cotações; cotações abertas podem ser redirecionadas pela gestão.
      </p>
      <div className="mt-3">
        <DataTable
          caption="Regiões atendidas"
          rows={areas}
          rowKey={(area) => area.id}
          empty="Nenhuma região cadastrada."
          columns={[
            {
              key: "regiao",
              header: "Região",
              bare: true,
              cell: (area) => (
                <span className="font-medium">
                  {area.city ? `${area.city}/${area.state}` : `Todo o estado de ${area.state}`}
                </span>
              ),
            },
            {
              key: "rtv",
              header: "Responsável",
              cell: (area) => {
                const member = members.find((member) => member.user_id === area.rtv_user_id);
                return member ? `RTV: ${memberLabel(member)}` : "Sem RTV · atendimento pela gestão";
              },
            },
            ...(canEdit
              ? [
                  {
                    key: "acoes",
                    header: "Ações",
                    bare: true,
                    align: "right" as const,
                    cell: (area: (typeof areas)[number]) => {
                      const member = members.find((member) => member.user_id === area.rtv_user_id);
                      return (
                        <RowActions>
                          <Button
                            size="icon"
                            variant="outline"
                            aria-label={`Editar região ${area.city ?? area.state}`}
                            title="Editar região"
                            onClick={() => {
                              setEditing(area);
                              setCity(area.city ?? "");
                              setUf(area.state);
                              setRtv(member ? member.user_id : "");
                            }}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon"
                            variant="outline"
                            aria-label={`Remover região ${area.city ?? area.state}`}
                            title="Remover região"
                            onClick={() => setRemoving(area)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </RowActions>
                      );
                    },
                  },
                ]
              : []),
          ]}
        />
      </div>
      {canEdit ? (
        <form
          onSubmit={submit}
          className="rounded-xl mt-3 grid gap-3 border bg-secondary p-3 sm:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]"
        >
          <div className="space-y-2">
            <Label htmlFor="area-uf">Estado</Label>
            <UfSelect id="area-uf" value={uf} onChange={setUf} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="area-city">Município (opcional)</Label>
            <CityInput
              id="area-city"
              uf={uf}
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="Vazio = todo o estado"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="area-rtv">RTV responsável</Label>
            <select
              id="area-rtv"
              className={selectClass}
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
          </div>
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" disabled={save.isPending}>
              {editing ? "Salvar região" : "Adicionar região"}
            </Button>
            {editing ? (
              <Button type="button" variant="ghost" onClick={reset}>
                <X aria-hidden="true" /> Cancelar edição
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
      <Dialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setRemoving(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remover região?</DialogTitle>
            <DialogDescription>
              Novas cotações não usarão esta região. Cotações e pedidos anteriores não serão
              alterados.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRemoving(null)} disabled={remove.isPending}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (removing) remove.mutate(removing);
              }}
              disabled={remove.isPending}
            >
              Remover região
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
