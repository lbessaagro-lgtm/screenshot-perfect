import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, CalendarCheck, ContactRound, Package, Truck, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { CompanyLocation } from "@/components/company/CompanyLocation";
import { QuoteAssignment } from "@/components/company/QuoteAssignment";
import { ServiceAreas } from "@/components/company/ServiceAreas";
import { PendingInvitations } from "@/components/company/PendingInvitations";
import { CityInput, UfSelect } from "@/components/fields";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, hoursLeft } from "@/lib/format";
import { anyRoleAllows } from "@/lib/hierarchy";
import { awaitsApproval, orderSituationLabel } from "@/lib/orders";
import { proposalApprovalLabel } from "@/lib/proposals";
import { canAssignQuotes, canRespondAssignedQuote, isCommercialRole } from "@/lib/territories";
import {
  companyAreasQuery,
  companyInboxQuery,
  companyPermissionsQuery,
  companyTeamQuery,
  currentUserId,
  myCompaniesQuery,
  pendingInvitationsQuery,
} from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/empresa/")({
  head: () => ({
    meta: [
      { title: "Área da empresa — WeFarm" },
      {
        name: "description",
        content: "Responda cotações, acompanhe propostas e gerencie os pedidos da sua revenda.",
      },
      { property: "og:title", content: "Área da empresa — WeFarm" },
      {
        property: "og:description",
        content: "Cotações, propostas, pedidos e regiões atendidas da sua revenda.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(myCompaniesQuery),
      context.queryClient.ensureQueryData(pendingInvitationsQuery),
    ]);
    const memberships = await context.queryClient.ensureQueryData(myCompaniesQuery);
    await Promise.all(
      memberships.flatMap((membership) =>
        membership.companies
          ? [
              context.queryClient.ensureQueryData(companyAreasQuery(membership.companies.id)),
              context.queryClient.ensureQueryData(companyTeamQuery(membership.companies.id)),
              context.queryClient.ensureQueryData(companyPermissionsQuery(membership.companies.id)),
            ]
          : [],
      ),
    );
    return { userId: await currentUserId() };
  },
  component: CompanyHome,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const ROLE_LABELS: Record<string, string> = {
  administrador: "Administrador",
  gestor: "Gestor",
  representante: "Representante",
  cliente: "Cliente",
  logistica: "Logística",
};

function CompanyHome() {
  const { userId } = Route.useLoaderData();
  const { data: memberships } = useSuspenseQuery(myCompaniesQuery);
  const membership = [...memberships]
    .sort(
      (a, b) =>
        ["administrador", "gestor", "representante", "logistica", "cliente"].indexOf(a.role) -
        ["administrador", "gestor", "representante", "logistica", "cliente"].indexOf(b.role),
    )
    .find((m) => m.companies);
  return (
    <>
      <PendingInvitations />
      {membership?.companies ? (
        <CompanyDashboard
          company={membership.companies}
          role={membership.role}
          userId={userId}
          roles={memberships
            .filter((other) => other.companies?.id === membership.companies?.id)
            .map((other) => other.role)}
        />
      ) : (
        <CreateCompany />
      )}
    </>
  );
}

function CreateCompany() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");

  const create = useMutation({
    mutationFn: async () => {
      const uid = await currentUserId();
      const { data, error } = await supabase
        .from("companies")
        .insert({
          name: name.trim(),
          city: city.trim(),
          state: uf,
          description: description.trim() || null,
          created_by: uid,
        })
        .select("id")
        .single();
      if (error) throw error;
      // Start by serving the home city; more regions can be added right after.
      const area = await supabase
        .from("company_service_areas")
        .insert({ company_id: data.id, state: uf, city: city.trim(), rtv_user_id: uid });
      if (area.error) throw area.error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["companies"] });
      toast.success("Empresa cadastrada.");
    },
    onError: () => toast.error("Não foi possível cadastrar a empresa."),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !uf || !city.trim()) {
      toast.error("Informe o nome, o estado e o município da empresa.");
      return;
    }
    create.mutate();
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl font-bold">Cadastre sua empresa</h1>
      <p className="mt-2 text-muted-foreground">
        Você será o responsável pela empresa na WeFarm e passará a receber as cotações da sua
        região.
      </p>
      <form onSubmit={handleSubmit} className="mt-6 grid gap-4 rounded-lg border bg-card p-6">
        <div className="space-y-1.5">
          <Label htmlFor="company-name">Nome da empresa</Label>
          <Input id="company-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="company-uf">Estado</Label>
            <UfSelect id="company-uf" value={uf} onChange={setUf} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-city">Município da sede</Label>
            <CityInput
              id="company-city"
              uf={uf}
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="company-description">Sobre a empresa (opcional)</Label>
          <Textarea
            id="company-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-fit" disabled={create.isPending}>
          Cadastrar empresa
        </Button>
      </form>
    </div>
  );
}

function CompanyDashboard({
  company,
  role,
  userId,
  roles,
}: {
  company: {
    id: string;
    name: string;
    city: string;
    state: string;
    latitude: number | null;
    longitude: number | null;
  };
  role: string;
  userId: string;
  roles: string[];
}) {
  const inboxQuery = useQuery(companyInboxQuery(company.id));
  const inbox = inboxQuery.data?.inbox ?? [];
  const proposals = inboxQuery.data?.proposals ?? [];
  const orders = inboxQuery.data?.orders ?? [];
  const isAdmin = roles.includes("administrador");
  const canAssign = canAssignQuotes(roles);
  const { data: team } = useSuspenseQuery(companyTeamQuery(company.id));
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(company.id));
  const canViewAllQuotes = anyRoleAllows(permissions, roles, "cotacoes");
  const canApprove = anyRoleAllows(permissions, roles, "aprovacoes");

  const rows = inbox.flatMap((row) => {
    const req = row.quote_requests;
    if (!req) return [];
    const proposal = proposals.find((p) => p.request_id === req.id);
    const left = hoursLeft(req.expires_at);
    const canRespond = canRespondAssignedQuote(roles, userId, row.assigned_rtv_id);
    const state =
      proposal?.status === "aceita"
        ? "Sua proposta foi aceita"
        : proposal?.status === "nao_escolhida"
          ? "Não escolhida"
          : req.status !== "aberta"
            ? "Encerrada"
            : proposal
              ? proposalApprovalLabel(proposal.approval_status)
              : left > 0
                ? canRespond
                  ? "Aguardando sua resposta"
                  : "Aguardando o responsável"
                : "Prazo encerrado";
    return [{ req, proposal, left, state, assignedId: row.assigned_rtv_id }];
  });
  const waiting = rows.filter((r) => r.state === "Aguardando sua resposta").length;

  return (
    <div className="space-y-10">
      <section className="bg-forest-gradient rounded-lg p-6 text-primary-foreground sm:p-9">
        <p className="text-sm text-primary-foreground/80">
          {ROLE_LABELS[role] ?? role} · {company.city}/{company.state}
        </p>
        <h1 className="mt-1 text-3xl font-bold sm:text-4xl">{company.name}</h1>
        <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Cotações aguardando resposta", value: waiting },
            { label: "Propostas enviadas", value: proposals.length },
            ...(canApprove
              ? [
                  {
                    label: "Propostas aguardando aprovação",
                    value: proposals.filter(
                      (p) => p.status === "enviada" && p.approval_status === "pendente",
                    ).length,
                  },
                ]
              : []),
            { label: "Pedidos recebidos", value: orders.length },
          ].map((s) => (
            <div key={s.label} className="rounded-lg bg-primary-foreground/10 px-4 py-3">
              <dd className="text-2xl font-bold">{s.value}</dd>
              <dt className="text-sm text-primary-foreground/80">{s.label}</dt>
            </div>
          ))}
        </dl>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <h2 className="text-xl font-bold">Catálogo comercial</h2>
        <Button asChild variant="outline">
          <Link to="/empresa/catalogo">
            <Package aria-hidden="true" /> Abrir catálogo
          </Link>
        </Button>
      </div>

      {roles.some(isCommercialRole) || anyRoleAllows(permissions, roles, "clientes") ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
          <div>
            <h2 className="text-xl font-bold">Carteira de clientes</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Produtores, responsáveis comerciais e observações da revenda.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/empresa/clientes">
              <ContactRound aria-hidden="true" /> Abrir carteira
            </Link>
          </Button>
        </div>
      ) : null}

      {roles.some(isCommercialRole) || anyRoleAllows(permissions, roles, "visitas") ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
          <div>
            <h2 className="text-xl font-bold">Visitas de campo</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Agenda, checklist, anotações e fotos das visitas aos clientes.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/empresa/visitas">
              <CalendarCheck aria-hidden="true" /> Abrir visitas
            </Link>
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <div>
          <h2 className="text-xl font-bold">Pedidos e logística</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {orders.filter(awaitsApproval).length > 0
              ? `${orders.filter(awaitsApproval).length} aguardando aprovação da gestão.`
              : "Aprovações da gestão e fila de separação e envio."}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/empresa/pedidos">
            <Truck aria-hidden="true" /> Abrir pedidos
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
        <h2 className="text-xl font-bold">Equipe da revenda</h2>
        <Button asChild variant="outline">
          <Link to="/empresa/equipe">
            <Users aria-hidden="true" /> Abrir equipe
          </Link>
        </Button>
      </div>

      <section aria-labelledby="recebidas">
        <h2 id="recebidas" className="text-xl font-bold">
          Cotações recebidas
        </h2>
        {inboxQuery.isLoading ? (
          <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
        ) : rows.length === 0 ? (
          <p className="mt-4 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            {!canViewAllQuotes && roles.includes("representante")
              ? "Nenhuma cotação direcionada a você. A gestão define os responsáveis por região."
              : !canViewAllQuotes && roles.includes("logistica")
                ? "Nenhuma cotação com pedido aceito. Para acompanhar todas, peça essa permissão ao administrador."
                : "Nenhuma cotação disponível. Elas chegam quando um produtor da região escolher sua empresa."}
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {rows.map(({ req, proposal, left, state, assignedId }) => (
              <li
                key={req.id}
                className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="break-words font-semibold">
                    {req.producer_name || "Produtor"} · {req.city}/{req.state}
                  </p>
                  <p className="break-words text-sm text-muted-foreground">
                    {req.quote_request_items.length}{" "}
                    {req.quote_request_items.length === 1 ? "produto" : "produtos"} ·{" "}
                    {DELIVERY_LABELS[req.delivery_type]}
                  </p>
                  <QuoteAssignment
                    key={`${req.id}-${assignedId ?? "none"}`}
                    requestId={req.id}
                    companyId={company.id}
                    assignedId={assignedId}
                    team={team}
                    editable={canAssign && req.status === "aberta" && left > 0}
                  />
                  <p className="mt-1 text-sm">
                    {state}
                    {state === "Aguardando sua resposta" || state === "Proposta enviada"
                      ? ` · restam ${left} h`
                      : ""}
                  </p>
                </div>
                <Button
                  asChild
                  size="sm"
                  variant={
                    state === "Aguardando sua resposta" ||
                    (canApprove && state === "Proposta aguardando aprovação")
                      ? "default"
                      : "outline"
                  }
                >
                  <Link to="/empresa/cotacao/$id" params={{ id: req.id }}>
                    {state === "Aguardando sua resposta"
                      ? "Responder"
                      : canApprove && state === "Proposta aguardando aprovação"
                        ? "Analisar"
                        : proposal
                          ? "Ver proposta"
                          : "Ver"}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {orders.length > 0 ? (
        <section aria-labelledby="pedidos-empresa">
          <h2 id="pedidos-empresa" className="text-xl font-bold">
            Pedidos
          </h2>
          <ul className="mt-4 space-y-3">
            {orders.map((o) => (
              <li
                key={o.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border bg-card p-4 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {formatBRL(Number(o.total))} · {o.payment_method}
                  </p>
                  <p className="truncate text-muted-foreground">
                    {DELIVERY_LABELS[o.delivery_type]} · {o.city}/{o.state}
                    {o.delivery_address ? ` · ${o.delivery_address}` : ""}
                  </p>
                  <p className="mt-1 font-medium">{orderSituationLabel(o)}</p>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link to="/empresa/pedido/$id" params={{ id: o.id }}>
                    Gerenciar <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ServiceAreas companyId={company.id} canEdit={anyRoleAllows(permissions, roles, "regioes")} />
      <CompanyLocation key={company.id} company={company} canEdit={isAdmin} />
    </div>
  );
}
