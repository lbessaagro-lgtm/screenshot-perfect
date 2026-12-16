import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Camera, Trash2 } from "lucide-react";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/fields";
import { useProfileMemberships } from "@/lib/workspace";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Trail } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { formatDateTime } from "@/lib/format";
import { anyRoleAllows } from "@/lib/hierarchy";
import { resizeImageToJpeg } from "@/lib/image-resize";
import {
  companyPermissionsQuery,
  companyTeamQuery,
  currentUserId,
  myCompaniesQuery,
  visitDetailQuery,
  visitPhotoUrlsQuery,
} from "@/lib/queries";
import { membershipStatus, teamErrorMessage } from "@/lib/team";
import { commercialMembers, memberLabel } from "@/lib/territories";
import {
  MAX_VISIT_PHOTOS,
  VISIT_NOTES_LIMIT,
  VISIT_STATUS_LABELS,
  canChangeVisit,
  canFillVisitReport,
  checklistProgress,
  remainingPhotoSlots,
  toDateTimeInput,
  visitChangeSchema,
  visitNotesSchema,
  visitPhotoPath,
  visitState,
} from "@/lib/visits";

export const Route = createFileRoute("/_authenticated/empresa/visita/$id")({
  head: () => ({
    meta: [
      { title: "Visita de campo — WeFarm" },
      {
        name: "description",
        content: "Checklist, anotações e fotos de uma visita de campo da sua revenda.",
      },
      { property: "og:title", content: "Visita de campo — WeFarm" },
      {
        property: "og:description",
        content: "Relatório da visita: checklist da empresa, anotações e fotos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context, params }) => {
    const [visit] = await Promise.all([
      context.queryClient.ensureQueryData(visitDetailQuery(params.id)),
      context.queryClient.ensureQueryData(myCompaniesQuery),
    ]);
    await Promise.all([
      context.queryClient.ensureQueryData(companyPermissionsQuery(visit.company_id)),
      context.queryClient.ensureQueryData(companyTeamQuery(visit.company_id)),
    ]);
    return { userId: await currentUserId() };
  },
  component: VisitPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function VisitPage() {
  const { id } = Route.useParams();
  const { userId } = Route.useLoaderData();
  const queryClient = useQueryClient();
  const { data: visit } = useSuspenseQuery(visitDetailQuery(id));
  const { data: memberships } = useProfileMemberships();
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(visit.company_id));
  const { data: team } = useSuspenseQuery(companyTeamQuery(visit.company_id));
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const canManage = anyRoleAllows(
    permissions,
    memberships
      .filter((membership) => membership.companies?.id === visit.company_id)
      .map((membership) => membership.role),
    "visitas",
  );
  const canChange = canChangeVisit(visit, userId, canManage);
  const canFill = canFillVisitReport(visit, userId);
  const state = visitState(visit);
  const members = commercialMembers(team).filter((member) => membershipStatus(member) === "ativo");
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["visit", id] });
    await queryClient.invalidateQueries({ queryKey: ["company", visit.company_id, "visits"] });
  };
  const cancel = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("cancel_field_visit", { p_visit_id: id });
      if (error) throw error;
    },
    onSuccess: async () => {
      setCancelling(false);
      await refresh();
      toast.success("Visita cancelada.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível cancelar a visita.")),
  });

  return (
    <div className="space-y-4">
      <Trail
        trail={[
          { label: "Comercial", to: "/empresa" },
          { label: "Visitas de campo", to: "/empresa/visitas" },
          { label: "Visita" },
        ]}
      />
      <header className="grid gap-4 border-b pb-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{visit.companies?.name}</p>
          <h1 className="mt-1 break-words text-2xl font-semibold">{visit.producer_name}</h1>
          <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Situação</dt>
              <dd className={state === "atrasada" ? "font-medium text-destructive" : "font-medium"}>
                {VISIT_STATUS_LABELS[state] ?? state}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Data e hora</dt>
              <dd className="font-medium">{formatDateTime(visit.scheduled_for)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Responsável</dt>
              <dd className="break-words font-medium">{visit.rtv_name}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Município</dt>
              <dd className="font-medium">
                {visit.city && visit.state ? `${visit.city}/${visit.state}` : "—"}
              </dd>
            </div>
            {visit.purpose ? (
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Objetivo</dt>
                <dd className="break-words font-medium">{visit.purpose}</dd>
              </div>
            ) : null}
            {visit.completed_at ? (
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Concluída em</dt>
                <dd className="font-medium">{formatDateTime(visit.completed_at)}</dd>
              </div>
            ) : null}
          </dl>
        </div>
        {canChange ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setChanging(true)}>
              Reagendar
            </Button>
            <Button variant="outline" onClick={() => setCancelling(true)}>
              Cancelar visita
            </Button>
          </div>
        ) : null}
      </header>

      <VisitReport
        key={visit.id}
        visit={visit}
        canFill={canFill}
        userId={userId}
        onChanged={refresh}
      />

      <Dialog open={changing} onOpenChange={setChanging}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reagendar visita</DialogTitle>
            <DialogDescription>{visit.producer_name}</DialogDescription>
          </DialogHeader>
          {changing ? (
            <ChangeForm
              visit={visit}
              members={canManage ? members : []}
              onSaved={async () => {
                setChanging(false);
                await refresh();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog
        open={cancelling}
        onOpenChange={(open) => {
          if (!open && !cancel.isPending) setCancelling(false);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>Cancelar esta visita?</DialogTitle>
            <DialogDescription>
              A visita vai para o histórico como cancelada e não poderá mais ser alterada.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setCancelling(false)}
              disabled={cancel.isPending}
            >
              Manter visita
            </Button>
            <Button
              variant="destructive"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              Cancelar visita
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type Visit = {
  id: string;
  company_id: string;
  rtv_id: string;
  status: string;
  scheduled_for: string;
  purpose: string;
  notes: string;
  field_visit_checklist: { id: string; label: string; position: number; done: boolean }[];
  field_visit_photos: { id: string; storage_path: string; caption: string; created_at: string }[];
};

function VisitReport({
  visit,
  canFill,
  userId,
  onChanged,
}: {
  visit: Visit;
  canFill: boolean;
  userId: string;
  onChanged: () => Promise<void>;
}) {
  const items = [...visit.field_visit_checklist].sort((a, b) => a.position - b.position);
  const photos = [...visit.field_visit_photos].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const [done, setDone] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(items.map((item) => [item.id, item.done])),
  );
  const [notes, setNotes] = useState(visit.notes);
  const [completing, setCompleting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const urls = useQuery(visitPhotoUrlsQuery(photos.map((photo) => photo.storage_path)));
  const progress = checklistProgress(items.map((item) => ({ done: done[item.id] ?? item.done })));
  const slots = remainingPhotoSlots(photos.length);

  const save = useMutation({
    mutationFn: async (complete: boolean) => {
      const parsed = visitNotesSchema.safeParse(notes);
      if (!parsed.success)
        throw new Error(parsed.error.issues[0]?.message ?? "Revise as anotações.");
      const { error } = await supabase.rpc("save_field_visit_report", {
        p_visit_id: visit.id,
        p_notes: parsed.data,
        p_checklist: items.map((item) => ({ id: item.id, done: done[item.id] ?? item.done })),
        p_complete: complete,
      });
      if (error) throw error;
      return complete;
    },
    onSuccess: async (complete) => {
      setCompleting(false);
      await onChanged();
      toast.success(complete ? "Visita concluída." : "Relatório salvo.");
    },
    onError: (error) =>
      toast.error(teamErrorMessage(error, "Não foi possível salvar o relatório.")),
  });
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      let sent = 0;
      for (const file of files.slice(0, slots)) {
        const blob = await resizeImageToJpeg(file);
        const path = visitPhotoPath(visit.company_id, visit.id, crypto.randomUUID());
        const stored = await supabase.storage
          .from("visit-photos")
          .upload(path, blob, { contentType: "image/jpeg" });
        if (stored.error) throw stored.error;
        const { error } = await supabase.rpc("add_field_visit_photo", {
          p_visit_id: visit.id,
          p_path: path,
        });
        if (error) {
          await supabase.storage.from("visit-photos").remove([path]);
          throw error;
        }
        sent += 1;
      }
      return { sent, skipped: files.length - sent };
    },
    onSuccess: async ({ sent, skipped }) => {
      await onChanged();
      toast.success(
        skipped
          ? `${sent} ${sent === 1 ? "foto enviada" : "fotos enviadas"}; ${skipped} além do limite de ${MAX_VISIT_PHOTOS}.`
          : sent === 1
            ? "Foto enviada."
            : `${sent} fotos enviadas.`,
      );
    },
    onError: async (error) => {
      await onChanged();
      toast.error(teamErrorMessage(error, "Não foi possível enviar a foto."));
    },
  });
  const removePhoto = useMutation({
    mutationFn: async (photoId: string) => {
      const { data, error } = await supabase.rpc("remove_field_visit_photo", {
        p_photo_id: photoId,
      });
      if (error) throw error;
      if (data) await supabase.storage.from("visit-photos").remove([data]);
    },
    onSuccess: async () => {
      await onChanged();
      toast.success("Foto removida.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível remover a foto.")),
  });
  function pickFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (files.length) upload.mutate(files);
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(false);
  }
  const busy = save.isPending || upload.isPending || removePhoto.isPending;

  return (
    <form onSubmit={submit} className="space-y-8">
      {!canFill && visit.status === "agendada" ? (
        <p className="rounded-xl border p-4 text-sm text-muted-foreground">
          {visit.rtv_id === userId
            ? "Esta visita não pode ser alterada."
            : "Somente o responsável pela visita preenche o relatório. Você acompanha o andamento por aqui."}
        </p>
      ) : null}
      <section aria-labelledby="visit-items">
        <h2 id="visit-items" className="text-lg font-semibold">
          Checklist
        </h2>
        {items.length ? (
          <>
            <p className="mt-1 text-sm text-muted-foreground">
              {progress.done} de {progress.total} conferidos
            </p>
            <ul className="mt-4 divide-y border-y">
              {items.map((item) => {
                const inputId = `visit-item-${item.id}`;
                return (
                  <li key={item.id} className="flex items-start gap-3 py-3">
                    <Checkbox
                      id={inputId}
                      className="mt-0.5 rounded-sm"
                      checked={done[item.id] ?? item.done}
                      disabled={!canFill || busy}
                      onCheckedChange={(checked) =>
                        setDone((current) => ({ ...current, [item.id]: checked === true }))
                      }
                    />
                    <label htmlFor={inputId} className="min-w-0 break-words text-sm">
                      {item.label}
                    </label>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="rounded-xl mt-4 border p-6 text-sm text-muted-foreground">
            A empresa não tinha um checklist quando esta visita foi agendada.
          </p>
        )}
      </section>

      <section aria-labelledby="visit-notes-title" className="space-y-2">
        <h2 id="visit-notes-title" className="text-lg font-semibold">
          Anotações
        </h2>
        {canFill ? (
          <>
            <Label htmlFor="visit-notes" className="sr-only">
              Anotações da visita
            </Label>
            <Textarea
              id="visit-notes"
              rows={7}
              maxLength={VISIT_NOTES_LIMIT}
              value={notes}
              disabled={busy}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="O que foi observado, recomendações e próximos passos"
            />
            <p className="text-xs text-muted-foreground">Visível somente à revenda.</p>
          </>
        ) : visit.notes ? (
          <p className="max-w-3xl whitespace-pre-wrap break-words border-l-2 border-primary pl-3 text-sm">
            {visit.notes}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma anotação registrada.</p>
        )}
      </section>

      <section aria-labelledby="visit-photos-title">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div>
            <h2 id="visit-photos-title" className="text-lg font-semibold">
              Fotos
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {photos.length} de {MAX_VISIT_PHOTOS}
            </p>
          </div>
          {canFill ? (
            <>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="sr-only"
                aria-label="Escolher fotos da visita"
                tabIndex={-1}
                onChange={pickFiles}
              />
              <Button
                type="button"
                variant="outline"
                className="w-fit"
                disabled={busy || slots === 0}
                onClick={() => fileInput.current?.click()}
              >
                <Camera aria-hidden="true" />
                {upload.isPending ? "Enviando…" : "Adicionar fotos"}
              </Button>
            </>
          ) : null}
        </div>
        {photos.length ? (
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {photos.map((photo, index) => {
              const url = urls.data?.[photo.storage_path];
              return (
                <li key={photo.id} className="rounded-xl relative aspect-square border bg-muted">
                  {url ? (
                    <a href={url} target="_blank" rel="noreferrer" className="block size-full">
                      <img
                        src={url}
                        alt={`Foto ${index + 1} da visita`}
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    </a>
                  ) : (
                    <span className="flex size-full items-center justify-center text-xs text-muted-foreground">
                      {urls.isError ? "Foto indisponível" : "Carregando…"}
                    </span>
                  )}
                  {canFill ? (
                    <Button
                      type="button"
                      size="icon"
                      variant="secondary"
                      className="absolute right-1 top-1"
                      disabled={busy}
                      aria-label={`Remover foto ${index + 1}`}
                      onClick={() => removePhoto.mutate(photo.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl mt-4 border p-6 text-sm text-muted-foreground">
            Nenhuma foto nesta visita.
          </p>
        )}
      </section>

      {canFill ? (
        <div className="flex flex-wrap gap-2 border-t pt-6">
          <Button type="submit" variant="outline" disabled={busy}>
            Salvar relatório
          </Button>
          <Button type="button" disabled={busy} onClick={() => setCompleting(true)}>
            Concluir visita
          </Button>
        </div>
      ) : null}
      <Dialog
        open={completing}
        onOpenChange={(open) => {
          if (!open && !save.isPending) setCompleting(false);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>Concluir esta visita?</DialogTitle>
            <DialogDescription>
              O relatório será salvo e a visita irá para o histórico. Depois de concluída,
              checklist, anotações e fotos não poderão mais ser alterados.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCompleting(false)}
              disabled={save.isPending}
            >
              Continuar editando
            </Button>
            <Button type="button" disabled={save.isPending} onClick={() => save.mutate(true)}>
              Concluir visita
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function ChangeForm({
  visit,
  members,
  onSaved,
}: {
  visit: Visit;
  members: { user_id: string; display_name: string; title: string | null; role: string }[];
  onSaved: () => Promise<void>;
}) {
  const [when, setWhen] = useState(() => toDateTimeInput(visit.scheduled_for));
  const [purpose, setPurpose] = useState(visit.purpose);
  const [rtvId, setRtvId] = useState(
    members.some((member) => member.user_id === visit.rtv_id) ? visit.rtv_id : "",
  );
  const save = useMutation({
    mutationFn: async () => {
      const parsed = visitChangeSchema.safeParse({ scheduledFor: when, purpose, rtvId });
      if (!parsed.success)
        throw new Error(parsed.error.issues[0]?.message ?? "Revise os dados da visita.");
      const { error } = await supabase.rpc("update_field_visit", {
        p_visit_id: visit.id,
        p_scheduled_for: new Date(parsed.data.scheduledFor).toISOString(),
        p_purpose: parsed.data.purpose,
        ...(parsed.data.rtvId ? { p_rtv_id: parsed.data.rtvId } : {}),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await onSaved();
      toast.success("Visita atualizada.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível alterar a visita.")),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="change-visit-when">Data e hora</Label>
        <Input
          id="change-visit-when"
          type="datetime-local"
          required
          value={when}
          onChange={(event) => setWhen(event.target.value)}
        />
      </div>
      {members.length ? (
        <div className="space-y-2">
          <Label htmlFor="change-visit-rtv">Responsável pela visita</Label>
          <select
            id="change-visit-rtv"
            className={selectClass}
            value={rtvId}
            onChange={(event) => setRtvId(event.target.value)}
          >
            <option value="">Manter o responsável atual</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {memberLabel(member)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="change-visit-purpose">Objetivo (opcional)</Label>
        <Input
          id="change-visit-purpose"
          maxLength={300}
          value={purpose}
          onChange={(event) => setPurpose(event.target.value)}
        />
      </div>
      <Button type="submit" disabled={save.isPending}>
        Salvar alterações
      </Button>
    </form>
  );
}
