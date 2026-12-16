import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useState } from "react";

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
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, formatDate } from "@/lib/format";
import { anyRoleAllows } from "@/lib/hierarchy";
import { orderSituationLabel, splitOrderQueues } from "@/lib/orders";
import { moduleLabel } from "@/lib/profiles";
import { companyOrdersQuery, companyPermissionsQuery, myCompaniesQuery } from "@/lib/queries";
import { useProfileMemberships, useWorkspace } from "@/lib/workspace";

const ABAS = ["aprovacao", "logistica", "entrega", "encerrados"] as const;
type Aba = (typeof ABAS)[number];

export const Route = createFileRoute("/_authenticated/empresa/pedidos")({
  validateSearch: (search: Record<string, unknown>): { aba?: Aba } => {
    const aba = ABAS.find((item) => item === search["aba"]);
    return aba ? { aba } : {};
  },
  head: () => ({
    meta: [
      { title: "Pedidos e logística — WeFarm" },
      {
        name: "description",
        content: "Aprove pedidos e acompanhe a fila de separação e envio da sua revenda.",
      },
      { property: "og:title", content: "Pedidos e logística — WeFarm" },
      {
        property: "og:description",
        content: "Aprovações da gestão e fila da logística da sua revenda.",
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
        context.queryClient.ensureQueryData(companyOrdersQuery(id)),
        context.queryClient.ensureQueryData(companyPermissionsQuery(id)),
      ]),
    );
  },
  component: OrdersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function OrdersPage() {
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
          <Label htmlFor="orders-company">Empresa</Label>
          <select
            id="orders-company"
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
        <CompanyOrders key={company.id} company={company} roles={roles} />
      ) : (
        <div>
          <h1 className="text-2xl font-semibold">Pedidos e logística</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Você ainda não faz parte de uma empresa.
          </p>
        </div>
      )}
    </div>
  );
}

function CompanyOrders({
  company,
  roles,
}: {
  company: { id: string; name: string; requires_order_approval: boolean };
  roles: string[];
}) {
  const { data: orders } = useSuspenseQuery(companyOrdersQuery(company.id));
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(company.id));
  const { profile } = useWorkspace();
  const navigate = Route.useNavigate();
  const chosen = Route.useSearch().aba;
  const [search, setSearch] = useState("");
  const [delivery, setDelivery] = useState("");
  const canApprove = anyRoleAllows(permissions, roles, "aprovacoes");
  const canManage = anyRoleAllows(permissions, roles, "pedidos");
  const queues = splitOrderQueues(orders);
  const showApproval = company.requires_order_approval || queues.approval.length > 0;
  const aba: Aba =
    chosen && (chosen !== "aprovacao" || showApproval)
      ? chosen
      : canApprove && queues.approval.length > 0
        ? "aprovacao"
        : "logistica";
  const wanted = search.trim().toLocaleLowerCase("pt-BR");
  const list = {
    aprovacao: queues.approval,
    logistica: queues.logistics,
    entrega: queues.sent,
    encerrados: queues.closed,
  }[aba];
  const shown = list.filter(
    (order) =>
      (!delivery || order.delivery_type === delivery) &&
      `${order.quote_requests?.producer_name ?? ""} ${order.city} ${order.state} ${order.order_items
        .map((item) => item.product_name)
        .join(" ")}`
        .toLocaleLowerCase("pt-BR")
        .includes(wanted),
  );
  const title = (profile && moduleLabel(profile, "pedidos")) || "Pedidos e logística";
  const view = {
    aprovacao: {
      caption: "Pedidos aguardando aprovação",
      empty: "Nenhum pedido aguardando aprovação.",
      action: canApprove ? "Analisar" : "Ver",
      highlight: canApprove,
    },
    logistica: {
      caption: "Fila da logística",
      empty: "Nenhum pedido para separar ou enviar.",
      action: canManage ? "Atualizar" : "Ver",
      highlight: canManage,
    },
    entrega: {
      caption: "Pedidos em entrega",
      empty: "Nenhum pedido aguardando o recebimento pelo produtor.",
      action: "Ver",
      highlight: false,
    },
    encerrados: {
      caption: "Pedidos encerrados",
      empty: "Nenhum pedido entregue, recusado ou cancelado.",
      action: "Ver",
      highlight: false,
    },
  }[aba];

  return (
    <div className="space-y-3">
      <PageHeader
        trail={[{ label: "Operação" }, { label: title }]}
        contextLabel={company.name}
        title={title}
        summary={
          company.requires_order_approval
            ? "Pedidos passam pela aprovação da gestão antes da logística"
            : "Pedidos aceitos seguem direto para a logística"
        }
      />
      <TabBar<Aba>
        label="Filas de pedidos"
        value={aba}
        onChange={(key) => void navigate({ to: ".", search: { aba: key } })}
        tabs={[
          ...(showApproval
            ? [{ key: "aprovacao" as const, label: "Aprovação", count: queues.approval.length }]
            : []),
          { key: "logistica", label: "Fila da logística", count: queues.logistics.length },
          { key: "entrega", label: "Em entrega", count: queues.sent.length },
          { key: "encerrados", label: "Entregues e encerrados", count: queues.closed.length },
        ]}
      />
      <Toolbar count={recordCount(shown.length, list.length)}>
        <FilterField label="Pesquisar" htmlFor="orders-search" className="sm:w-80">
          <Input
            id="orders-search"
            type="search"
            placeholder="Produtor, município ou produto"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </FilterField>
        <FilterField label="Modalidade" htmlFor="orders-delivery" className="sm:w-56">
          <select
            id="orders-delivery"
            className={selectClass}
            value={delivery}
            onChange={(event) => setDelivery(event.target.value)}
          >
            <option value="">Todas</option>
            {Object.entries(DELIVERY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </FilterField>
      </Toolbar>
      <OrderList
        title={view.caption}
        empty={list.length ? "Nenhum pedido com estes filtros." : view.empty}
        orders={shown}
        action={view.action}
        highlight={view.highlight}
      />
    </div>
  );
}

type ListedOrder = {
  id: string;
  status: Parameters<typeof orderSituationLabel>[0]["status"];
  approval_status: string;
  total: number;
  city: string;
  state: string;
  desired_date: string | null;
  delivery_type: keyof typeof DELIVERY_LABELS;
  quote_requests: { producer_name: string } | null;
  order_items: Array<{ id: string; product_name: string }>;
};

function OrderList({
  title,
  empty,
  orders,
  action,
  highlight = false,
}: {
  title: string;
  empty: string;
  orders: ListedOrder[];
  action: string;
  highlight?: boolean;
}) {
  return (
    <section aria-label={title}>
      <DataTable
        caption={title}
        rows={orders}
        rowKey={(order) => order.id}
        empty={empty}
        columns={[
          {
            key: "produtor",
            header: "Produtor",
            bare: true,
            cell: (order) => (
              <span className="font-medium">
                {order.quote_requests?.producer_name || "Produtor"}
              </span>
            ),
          },
          {
            key: "municipio",
            header: "Município",
            cell: (order) => `${order.city}/${order.state}`,
          },
          {
            key: "produtos",
            header: "Produtos",
            cell: (order) =>
              order.order_items.map((item) => item.product_name).join(", ") || "Sem produtos",
          },
          {
            key: "modalidade",
            header: "Modalidade",
            cell: (order) => DELIVERY_LABELS[order.delivery_type],
          },
          {
            key: "data",
            header: "Data desejada",
            cell: (order) => <span className="tabular-nums">{formatDate(order.desired_date)}</span>,
          },
          {
            key: "situacao",
            header: "Situação",
            cell: (order) => <StatusTag>{orderSituationLabel(order)}</StatusTag>,
          },
          {
            key: "valor",
            header: "Valor",
            align: "right",
            cell: (order) => (
              <span className="font-medium tabular-nums">{formatBRL(Number(order.total))}</span>
            ),
          },
          {
            key: "acao",
            header: "Ação",
            bare: true,
            align: "right",
            cell: (order) => (
              <RowActions>
                <Button asChild size="sm" variant={highlight ? "default" : "outline"}>
                  <Link to="/empresa/pedido/$id" params={{ id: order.id }}>
                    {action} <ArrowRight aria-hidden="true" />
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
