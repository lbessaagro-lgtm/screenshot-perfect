import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { levelNameTaken, levelSchema } from "@/lib/hierarchy";
import { companyLevelsQuery, companyTeamQuery } from "@/lib/queries";
import { teamErrorMessage } from "@/lib/team";

type Level = Database["public"]["Tables"]["company_levels"]["Row"];

export function TeamLevels({ companyId, canEdit }: { companyId: string; canEdit: boolean }) {
  const client = useQueryClient();
  const { data: levels } = useSuspenseQuery(companyLevelsQuery(companyId));
  const { data: members } = useSuspenseQuery(companyTeamQuery(companyId));
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Level | null>(null);
  const [editName, setEditName] = useState("");
  const [removing, setRemoving] = useState<Level | null>(null);
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["company", companyId, "levels"] }),
      client.invalidateQueries({ queryKey: ["company", companyId, "team"] }),
    ]);
  function validName(value: string, ignoreId?: string) {
    const result = levelSchema.safeParse({ name: value });
    if (!result.success)
      throw new Error(result.error.issues[0]?.message ?? "Revise o nome do nível.");
    if (levelNameTaken(levels, result.data.name, ignoreId))
      throw new Error("Já existe um nível com esse nome.");
    return result.data.name;
  }
  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("company_levels").insert({
        company_id: companyId,
        name: validName(name),
        position: levels.reduce((max, level) => Math.max(max, level.position), 0) + 1,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setName("");
      await refresh();
      toast.success("Nível criado.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível criar o nível.")),
  });
  const rename = useMutation({
    mutationFn: async (level: Level) => {
      const { error } = await supabase
        .from("company_levels")
        .update({ name: validName(editName, level.id) })
        .eq("id", level.id)
        .eq("company_id", companyId)
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: async () => {
      setEditing(null);
      await refresh();
      toast.success("Nível atualizado.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível salvar o nível.")),
  });
  const move = useMutation({
    mutationFn: async ({ index, step }: { index: number; step: -1 | 1 }) => {
      const order = [...levels];
      const current = order[index];
      const other = order[index + step];
      if (!current || !other) return;
      order[index] = other;
      order[index + step] = current;
      const results = await Promise.all(
        order.map((level, position) =>
          level.position === position + 1
            ? null
            : supabase
                .from("company_levels")
                .update({ position: position + 1 })
                .eq("id", level.id)
                .eq("company_id", companyId)
                .select("id")
                .single(),
        ),
      );
      const failed = results.find((result) => result?.error);
      if (failed?.error) throw failed.error;
    },
    onSuccess: refresh,
    onError: async (error) => {
      await refresh();
      toast.error(teamErrorMessage(error, "Não foi possível reordenar os níveis."));
    },
  });
  const remove = useMutation({
    mutationFn: async (level: Level) => {
      const { error } = await supabase
        .from("company_levels")
        .delete()
        .eq("id", level.id)
        .eq("company_id", companyId)
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: async () => {
      setRemoving(null);
      await refresh();
      toast.success("Nível apagado.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível apagar o nível.")),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    add.mutate();
  }
  return (
    <section className="pt-4" aria-labelledby="team-levels">
      <h2 id="team-levels" className="text-lg font-bold">
        Níveis da empresa
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Do nível mais alto para o mais baixo. Os nomes são livres e servem para organizar a equipe.
      </p>
      {!levels.length ? (
        <p className="mt-3 border bg-card px-4 py-5 text-sm text-muted-foreground">
          Nenhum nível criado.
        </p>
      ) : (
        <ol className="mt-4 divide-y border-y">
          {levels.map((level, index) => {
            const count = members.filter((member) => member.level_id === level.id).length;
            return (
              <li
                key={level.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
              >
                {editing?.id === level.id ? (
                  <form
                    className="col-span-2 flex flex-wrap items-center gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      rename.mutate(level);
                    }}
                  >
                    <Input
                      aria-label={`Novo nome para ${level.name}`}
                      className="min-w-0 flex-1"
                      maxLength={60}
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                    />
                    <Button
                      type="submit"
                      size="icon"
                      title="Salvar nome"
                      aria-label="Salvar nome do nível"
                      disabled={rename.isPending}
                    >
                      <Check aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      title="Cancelar"
                      aria-label="Cancelar edição do nível"
                      onClick={() => setEditing(null)}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </form>
                ) : (
                  <>
                    <div className="min-w-0">
                      <p className="break-words font-semibold">
                        {index + 1}. {level.name}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {count === 1 ? "1 vínculo" : `${count} vínculos`}
                      </p>
                    </div>
                    {canEdit ? (
                      <div className="flex shrink-0 gap-1">
                        <Button
                          size="icon"
                          variant="outline"
                          title="Subir nível"
                          aria-label={`Subir ${level.name}`}
                          disabled={index === 0 || move.isPending}
                          onClick={() => move.mutate({ index, step: -1 })}
                        >
                          <ArrowUp aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          title="Descer nível"
                          aria-label={`Descer ${level.name}`}
                          disabled={index === levels.length - 1 || move.isPending}
                          onClick={() => move.mutate({ index, step: 1 })}
                        >
                          <ArrowDown aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          title="Renomear nível"
                          aria-label={`Renomear ${level.name}`}
                          onClick={() => {
                            setEditing(level);
                            setEditName(level.name);
                          }}
                        >
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          title="Apagar nível"
                          aria-label={`Apagar ${level.name}`}
                          onClick={() => setRemoving(level)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {canEdit ? (
        <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 space-y-2">
            <Label htmlFor="level-name">Novo nível</Label>
            <Input
              id="level-name"
              maxLength={60}
              placeholder="Ex.: Diretoria, Gerência regional"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <Button type="submit" disabled={add.isPending}>
            <Plus aria-hidden="true" /> Adicionar nível
          </Button>
        </form>
      ) : null}
      <Dialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setRemoving(null);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>Apagar nível?</DialogTitle>
            <DialogDescription>
              As pessoas deste nível continuam na equipe, sem nível definido.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={remove.isPending} onClick={() => setRemoving(null)}>
              Voltar
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (removing) remove.mutate(removing);
              }}
            >
              Apagar nível
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
