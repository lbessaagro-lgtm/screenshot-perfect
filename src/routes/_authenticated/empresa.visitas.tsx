import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CalendarPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { selectClass } from "@/components/fields";
import {
  DataTable,
  FilterField,
  PageHeader,
  RowActions,
  StatusTag,
  TabBar,
  Toolbar,
  recordCount,
} from "@/components/layout";
import { useProfileMemberships } from "@/lib/workspace";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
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
import { formatDateTime } from "@/lib/format";
import { anyRoleAllows } from "@/lib/hierarchy";
import {
  companyClientsQuery,
  companyPermissionsQuery,
  companyTeamQuery,
  companyVisitChecklistQuery,
  companyVisitsQuery,
  currentUserId,
  myCompaniesQuery,
} from "@/lib/queries";
import { membershipStatus, teamErrorMessage } from "@/lib/team";
import { commercialMembers, memberLabel } from "@/lib/territories";
import {
  VISIT_STATUS_LABELS,
  checklistProgress,
  splitAgenda,
  toDateTimeInput,
  visitScheduleSchema,
  visitState,
} from "@/lib/visits";

export const Route = createFileRoute("/_authenticated/empresa/visitas")({
  head: () => ({
    meta: [
      { title: "Visitas de campo — WeFarm" },
      {
        name: "description",
        content: "Agende visitas aos clientes da carteira e acompanhe os relatórios da equipe.",
      },
      { property: "og:title", content: "Visitas de campo — WeFarm" },
      {
        property: "og:description",
        content: "Agenda, checklist, anotações e fotos das visitas da sua revenda.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    const memberships = await context.queryClient.ensureQueryData(myCompaniesQuery);
    const ids = [
      ...new Set(
        memberships.flatMap((membership) =>
          membership.companies ? [membership.companies.id] : [],
        ),
      ),
    ];
    await Promise.all(
      ids.flatMap((id) => [
        context.queryClient.ensureQueryData(companyVisitsQuery(id)),
        context.queryClient.ensureQueryData(companyVisitChecklistQuery(id)),
        context.queryClient.ensureQueryData(companyClientsQuery(id)),
        context.queryClient.ensureQueryData(companyTeamQuery(id)),
        context.queryClient.ensureQueryData(companyPermissionsQuery(id)),
      ]),
    );
    return { userId: await currentUserId() };
  },
  component: VisitsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function VisitsPage() {
  const { userId } = Route.useLoaderData();
  const { data: memberships } = useProfileMemberships();
  const [selected, setSelected] = useState("");
  const companies = memberships
    .flatMap((membership) => (membership.companies ? [membership.companies] : []))
    .filter((company, index, all) => all.findIndex((other) => other.id === company.id) === index);
  const company = companies.find((item) => item.id === selected) ?? companies[0];
  const roles = company
    ? memberships
        .filter((membership) => membership.companies?.id === company.id)
        .map((membership) => membership.role)
    : [];

  return (
    <div className="space-y-3">
      {companies.length > 1 && company ? (
        <div className="max-w-sm space-y-2">
          <Label htmlFor="visits-company">Empresa</Label>
          <select
            id="visits-company"
            className={selectClass}
            value={company.id}
            onChange={(event) => setSelected(event.target.value)}
          >
            {companies.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {company ? (
        <CompanyVisits
          key={company.id}
          companyId={company.id}
          companyName={company.name}
          roles={roles}
          userId={userId}
        />
      ) : (
        <div>
          <h1 className="text-2xl font-semibold">Visitas de campo</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Você ainda não faz parte de uma empresa.
          </p>
        </div>
      )}
    </div>
  );
}

function CompanyVisits({
  companyId,
  companyName,
  roles,
  userId,
}: {
  companyId: string;
  companyName: string;
  roles: string[];
  userId: string;
}) {
  const { data: visits } = useSuspenseQuery(companyVisitsQuery(companyId));
  const { data: clients } = useSuspenseQuery(companyClientsQuery(companyId));
  const { data: team } = useSuspenseQuery(companyTeamQuery(companyId));
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(companyId));
  const [search, setSearch] = useState("");
  const [rtvFilter, setRtvFilter] = useState("");
  const [scheduling, setScheduling] = useState(false);
  const [aba, setAba] = useState<"agenda" | "historico">("agenda");
  const canManage = anyRoleAllows(permissions, roles, "visitas");
  const members = commercialMembers(team).filter((member) => membershipStatus(member) === "ativo");
  // Without the team-wide permission a person schedules only for clients assigned to them.
  const schedulable = canManage
    ? clients
    : clients.filter((client) => client.assigned_rtv_id === userId);
  const wanted = search.trim().toLocaleLowerCase("pt-BR");
  const filtered = visits.filter(
    (visit) =>
      (!rtvFilter || visit.rtv_id === rtvFilter) &&
      `${visit.producer_name} ${visit.city ?? ""} ${visit.state ?? ""} ${visit.purpose} ${visit.rtv_name}`
        .toLocaleLowerCase("pt-BR")
        .includes(wanted),
  );
  const { agenda, history } = splitAgenda(filtered);
  const pending = agenda.filter((visit) => visitState(visit) === "atrasada").length;

  return (
    <>
      <PageHeader
        trail={[{ label: "Comercial", to: "/empresa" }, { label: "Visitas de campo" }]}
        contextLabel={companyName}
        title="Visitas de campo"
        summary={`${agenda.length} ${agenda.length === 1 ? "visita agendada" : "visitas agendadas"}${
          pending ? ` · ${pending} com relatório pendente` : ""
        }${canManage ? " · toda a equipe" : " · somente as suas"}`}
        actions={
          schedulable.length ? (
            <Button onClick={() => setScheduling(true)}>
              <CalendarPlus aria-hidden="true" /> Agendar visita
            </Button>
          ) : null
        }
      />
      {!schedulable.length ? (
        <p className="rounded-xl border p-6 text-sm text-muted-foreground">
          {canManage
            ? "Para agendar visitas, adicione produtores à carteira de clientes."
            : "Você agenda visitas para os clientes da sua carteira. A gestão define os responsáveis."}{" "}
          <Link to="/empresa/clientes" className="font-medium text-foreground underline">
            Abrir carteira
          </Link>
        </p>
      ) : null}
      <Toolbar count={recordCount(filtered.length, visits.length)}>
        <FilterField label="Pesquisar" htmlFor="visits-search" className="sm:max-w-xl sm:flex-1">
          <Input
            id="visits-search"
            type="search"
            placeholder="Produtor, município ou objetivo"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </FilterField>
        {canManage ? (
          <FilterField label="Responsável" htmlFor="visits-rtv" className="sm:w-64">
            <select
              id="visits-rtv"
              className={selectClass}
              value={rtvFilter}
              onChange={(event) => setRtvFilter(event.target.value)}
            >
              <option value="">Toda a equipe</option>
              {members.map((member) => (
                <option key={member.user_id} value={member.user_id}>
                  {memberLabel(member)}
                </option>
              ))}
            </select>
          </FilterField>
        ) : null}
      </Toolbar>
      <TabBar<"agenda" | "historico">
        label="Visitas"
        value={aba}
        onChange={setAba}
        tabs={[
          { key: "agenda", label: "Agenda", count: agenda.length },
          { key: "historico", label: "Histórico", count: history.length },
        ]}
      />
      {aba === "agenda" ? (
        <VisitList
          id="agenda"
          title="Agenda"
          visits={agenda}
          empty={
            visits.length && (wanted || rtvFilter)
              ? "Nenhuma visita agendada com estes filtros."
              : "Nenhuma visita agendada."
          }
        />
      ) : (
        <VisitList
          id="historico"
          title="Histórico"
          visits={history}
          empty="Visitas realizadas e canceladas aparecem aqui."
        />
      )}
      <Dialog open={scheduling} onOpenChange={setScheduling}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Agendar visita</DialogTitle>
            <DialogDescription>{companyName}</DialogDescription>
          </DialogHeader>
          {scheduling ? (
            <ScheduleForm
              companyId={companyId}
              clients={schedulable}
              members={canManage ? members : []}
              onSaved={() => setScheduling(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

type VisitRow = {
  id: string;
  producer_name: string;
  city: string | null;
  state: string | null;
  rtv_id: string;
  rtv_name: string;
  scheduled_for: string;
  purpose: string;
  status: string;
  field_visit_checklist: { done: boolean }[];
  field_visit_photos: { id: string }[];
};

function VisitList({
  id,
  title,
  visits,
  empty,
}: {
  id: string;
  title: string;
  visits: VisitRow[];
  empty: string;
}) {
  return (
    <section id={id} aria-label={title}>
      <DataTable
        caption={title}
        rows={visits}
        rowKey={(visit) => visit.id}
        empty={empty}
        columns={[
          {
            key: "data",
            header: "Data e hora",
            cell: (visit) => (
              <span className="font-medium tabular-nums">
                {formatDateTime(visit.scheduled_for)}
              </span>
            ),
          },
          {
            key: "produtor",
            header: "Produtor",
            bare: true,
            cell: (visit) => <span className="font-medium">{visit.producer_name}</span>,
          },
          {
            key: "municipio",
            header: "Município",
            cell: (visit) => (visit.city && visit.state ? `${visit.city}/${visit.state}` : "—"),
          },
          { key: "rtv", header: "RTV", cell: (visit) => visit.rtv_name },
          {
            key: "objetivo",
            header: "Objetivo",
            className: "md:max-w-xs",
            cell: (visit) => visit.purpose || "—",
          },
          {
            key: "relatorio",
            header: "Relatório",
            cell: (visit) => {
              const progress = checklistProgress(visit.field_visit_checklist);
              return `${
                progress.total ? `Checklist ${progress.done} de ${progress.total}` : "Sem checklist"
              } · ${visit.field_visit_photos.length} ${
                visit.field_visit_photos.length === 1 ? "foto" : "fotos"
              }`;
            },
          },
          {
            key: "situacao",
            header: "Situação",
            cell: (visit) => {
              const state = visitState(visit);
              return (
                <StatusTag {...(state === "atrasada" ? { tone: "negative" as const } : {})}>
                  {VISIT_STATUS_LABELS[state] ?? state}
                </StatusTag>
              );
            },
          },
          {
            key: "acao",
            header: "Ação",
            bare: true,
            align: "right",
            cell: (visit) => (
              <RowActions>
                <Button asChild size="sm" variant="outline">
                  <Link to="/empresa/visita/$id" params={{ id: visit.id }}>
                    Abrir visita <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </RowActions>
            ),
          },
        ]}
      />
    </section>
  );
}

function ScheduleForm({
  companyId,
  clients,
  members,
  onSaved,
}: {
  companyId: string;
  clients: {
    client_id: string;
    producer_name: string;
    city: string | null;
    state: string | null;
    assigned_rtv_id: string | null;
  }[];
  members: { user_id: string; display_name: string; title: string | null; role: string }[];
  onSaved: () => void;
}) {
  const queryClient = useQueryClient();
  const [clientId, setClientId] = useState("");
  const [when, setWhen] = useState(() => {
    const next = new Date(Date.now() + 86_400_000);
    next.setHours(8, 0, 0, 0);
    return toDateTimeInput(next);
  });
  const [purpose, setPurpose] = useState("");
  const [rtvId, setRtvId] = useState("");
  const save = useMutation({
    mutationFn: async () => {
      const parsed = visitScheduleSchema.safeParse({
        clientId,
        scheduledFor: when,
        purpose,
        rtvId,
      });
      if (!parsed.success)
        throw new Error(parsed.error.issues[0]?.message ?? "Revise os dados da visita.");
      const { error } = await supabase.rpc("schedule_field_visit", {
        p_client_id: parsed.data.clientId,
        p_scheduled_for: new Date(parsed.data.scheduledFor).toISOString(),
        p_purpose: parsed.data.purpose,
        ...(parsed.data.rtvId ? { p_rtv_id: parsed.data.rtvId } : {}),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      onSaved();
      await queryClient.invalidateQueries({ queryKey: ["company", companyId, "visits"] });
      toast.success("Visita agendada.");
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível agendar a visita.")),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="visit-client">Cliente</Label>
        <select
          id="visit-client"
          className={selectClass}
          required
          value={clientId}
          onChange={(event) => {
            setClientId(event.target.value);
            setRtvId(
              clients.find((client) => client.client_id === event.target.value)?.assigned_rtv_id ??
                "",
            );
          }}
        >
          <option value="">Escolha um cliente da carteira</option>
          {clients.map((client) => (
            <option key={client.client_id} value={client.client_id}>
              {client.producer_name || "Produtor"}
              {client.city && client.state ? ` · ${client.city}/${client.state}` : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="visit-when">Data e hora</Label>
        <Input
          id="visit-when"
          type="datetime-local"
          required
          value={when}
          onChange={(event) => setWhen(event.target.value)}
        />
      </div>
      {members.length ? (
        <div className="space-y-2">
          <Label htmlFor="visit-rtv">Responsável pela visita</Label>
          <select
            id="visit-rtv"
            className={selectClass}
            value={rtvId}
            onChange={(event) => setRtvId(event.target.value)}
          >
            <option value="">RTV do cliente ou eu</option>
            {members.map((member) => (
              <option key={member.user_id} value={member.user_id}>
                {memberLabel(member)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="visit-purpose">Objetivo (opcional)</Label>
        <Input
          id="visit-purpose"
          maxLength={300}
          placeholder="Ex.: Acompanhamento da soqueira"
          value={purpose}
          onChange={(event) => setPurpose(event.target.value)}
        />
      </div>
      <Button type="submit" disabled={save.isPending || !clientId}>
        Agendar visita
      </Button>
    </form>
  );
}
