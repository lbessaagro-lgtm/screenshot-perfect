import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Package, Trash2, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { CompanyLocation } from "@/components/company/CompanyLocation";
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
import { ORDER_STATUS_LABELS } from "@/lib/orders";
import {
  companyAreasQuery,
  companyInboxQuery,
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
  const { data: memberships } = useSuspenseQuery(myCompaniesQuery);
  const membership = memberships.find((m) => m.companies);
  return (
    <>
      <PendingInvitations />
      {membership?.companies ? (
        <CompanyDashboard company={membership.companies} role={membership.role} />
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
}) {
  const inboxQuery = useQuery(companyInboxQuery(company.id));
  const inbox = inboxQuery.data?.inbox ?? [];
  const proposals = inboxQuery.data?.proposals ?? [];
  const orders = inboxQuery.data?.orders ?? [];
  const isAdmin = role === "administrador";

  const rows = inbox.flatMap((row) => {
    const req = row.quote_requests;
    if (!req) return [];
    const proposal = proposals.find((p) => p.request_id === req.id);
    const left = hoursLeft(req.expires_at);
    const state =
      proposal?.status === "aceita"
        ? "Sua proposta foi aceita"
        : proposal?.status === "nao_escolhida"
          ? "Não escolhida"
          : req.status !== "aberta"
            ? "Encerrada"
            : proposal
              ? "Proposta enviada"
              : left > 0
                ? "Aguardando sua resposta"
                : "Prazo encerrado";
    return [{ req, proposal, left, state }];
  });
  const waiting = rows.filter((r) => r.state === "Aguardando sua resposta").length;

  return (
    <div className="space-y-10">
      <section className="bg-forest-gradient rounded-lg p-6 text-primary-foreground sm:p-9">
        <p className="text-sm text-primary-foreground/80">
          {ROLE_LABELS[role] ?? role} · {company.city}/{company.state}
        </p>
        <h1 className="mt-1 text-3xl font-bold sm:text-4xl">{company.name}</h1>
        <dl className="mt-6 grid gap-3 sm:grid-cols-3">
          {[
            { label: "Cotações aguardando resposta", value: waiting },
            { label: "Propostas enviadas", value: proposals.length },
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
            Nenhuma cotação ainda. Elas chegam quando um produtor da sua região escolher a sua
            empresa.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {rows.map(({ req, proposal, left, state }) => (
              <li
                key={req.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border bg-card p-4"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {req.producer_name || "Produtor"} · {req.city}/{req.state}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {req.quote_request_items.length}{" "}
                    {req.quote_request_items.length === 1 ? "produto" : "produtos"} ·{" "}
                    {DELIVERY_LABELS[req.delivery_type]}
                  </p>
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
                  variant={state === "Aguardando sua resposta" ? "default" : "outline"}
                >
                  <Link to="/empresa/cotacao/$id" params={{ id: req.id }}>
                    {state === "Aguardando sua resposta"
                      ? "Responder"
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
                  <p className="mt-1 font-medium">{ORDER_STATUS_LABELS[o.status]}</p>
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

      <ServiceAreas companyId={company.id} canEdit={isAdmin} />
      <CompanyLocation key={company.id} company={company} canEdit={isAdmin} />
    </div>
  );
}

function ServiceAreas({ companyId, canEdit }: { companyId: string; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const { data: areas = [] } = useQuery(companyAreasQuery(companyId));
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["company", companyId, "areas"] });

  const add = useMutation({
    mutationFn: async () => {
      const uid = await currentUserId();
      const { error } = await supabase
        .from("company_service_areas")
        .insert({ company_id: companyId, state: uf, city: city.trim() || null, rtv_user_id: uid });
      if (error) throw error;
    },
    onSuccess: async () => {
      setCity("");
      await invalidate();
    },
    onError: () => toast.error("Não foi possível adicionar a região."),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("company_service_areas").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: () => toast.error("Não foi possível remover a região."),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!uf) {
      toast.error("Escolha o estado.");
      return;
    }
    add.mutate();
  }

  return (
    <section aria-labelledby="regioes">
      <h2 id="regioes" className="text-xl font-bold">
        Regiões atendidas
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Produtores dessas regiões encontram a sua empresa ao pedir cotação.
      </p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {areas.map((a) => (
          <li
            key={a.id}
            className="inline-flex items-center gap-1 rounded-full border bg-card py-1 pr-1 pl-3 text-sm"
          >
            {a.city ? `${a.city}/${a.state}` : `Todo o estado de ${a.state}`}
            {canEdit ? (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={`Remover ${a.city ?? a.state}`}
                onClick={() => remove.mutate(a.id)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            ) : (
              <span className="w-2" />
            )}
          </li>
        ))}
        {areas.length === 0 ? (
          <li className="text-sm text-muted-foreground">Nenhuma região cadastrada.</li>
        ) : null}
      </ul>
      {canEdit ? (
        <form
          onSubmit={handleSubmit}
          className="mt-4 grid max-w-xl grid-cols-[6rem_minmax(0,1fr)] items-end gap-3 sm:grid-cols-[6rem_minmax(0,1fr)_auto]"
        >
          <div className="space-y-1.5">
            <Label htmlFor="area-uf">Estado</Label>
            <UfSelect id="area-uf" value={uf} onChange={setUf} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="area-city">Município (vazio = estado todo)</Label>
            <CityInput
              id="area-city"
              uf={uf}
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={add.isPending}
            className="col-span-2 w-fit sm:col-span-1"
          >
            Adicionar região
          </Button>
        </form>
      ) : null}
    </section>
  );
}
