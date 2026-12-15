import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { selectClass } from "@/components/fields";
import { DataTable, PageHeader, RowActions, SectionHeader, StatusTag } from "@/components/layout";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, formatDate } from "@/lib/format";
import { anyRoleAllows } from "@/lib/hierarchy";
import { orderSituationLabel, splitOrderQueues } from "@/lib/orders";
import { companyOrdersQuery, companyPermissionsQuery, myCompaniesQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/empresa/pedidos")({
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
  const { data: memberships } = useSuspenseQuery(myCompaniesQuery);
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
    <div className="space-y-6">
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
          <h1 className="text-2xl font-bold sm:text-[1.75rem]">Pedidos e logística</h1>
          <p className="mt-4 text-muted-foreground">Você ainda não faz parte de uma empresa.</p>
          <Button asChild className="mt-6">
            <Link to="/empresa">Cadastrar empresa</Link>
          </Button>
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
  const canApprove = anyRoleAllows(permissions, roles, "aprovacoes");
  const canManage = anyRoleAllows(permissions, roles, "pedidos");
  const queues = splitOrderQueues(orders);

  return (
    <div className="space-y-8">
      <PageHeader
        trail={[{ label: "Vender", to: "/empresa" }, { label: "Pedidos e logística" }]}
        eyebrow={company.name}
        title="Pedidos e logística"
        summary={`${orders.length} ${orders.length === 1 ? "pedido" : "pedidos"} · ${queues.logistics.length} na fila da logística`}
      />

      <ApprovalRule company={company} canEdit={roles.includes("administrador")} />

      {company.requires_order_approval || queues.approval.length > 0 ? (
        <OrderList
          id="fila-aprovacao"
          title="Aguardando aprovação da gestão"
          hint={
            canApprove
              ? "Pedidos aceitos pelo produtor que esperam a sua decisão, do mais antigo ao mais recente."
              : "Esses pedidos seguem para a logística assim que a gestão aprovar."
          }
          empty="Nenhum pedido aguardando aprovação."
          orders={queues.approval}
          action={canApprove ? "Analisar" : "Ver"}
          highlight={canApprove}
        />
      ) : null}

      <OrderList
        id="fila-logistica"
        title="Fila da logística"
        hint="Pedidos liberados para separar ou com saldo a enviar, pela data desejada mais próxima."
        empty="Nenhum pedido para separar ou enviar."
        orders={queues.logistics}
        action={canManage ? "Atualizar" : "Ver"}
        highlight={canManage}
      />

      <OrderList
        id="pedidos-enviados"
        title="Enviados ou prontos para retirada"
        hint="Aguardando o produtor registrar o recebimento."
        empty="Nenhum pedido aguardando recebimento."
        orders={queues.sent}
        action="Ver"
      />

      {queues.closed.length > 0 ? (
        <OrderList
          id="pedidos-encerrados"
          title="Encerrados"
          hint="Pedidos recebidos por completo, recusados ou cancelados."
          empty=""
          orders={queues.closed}
          action="Ver"
        />
      ) : null}
    </div>
  );
}

function ApprovalRule({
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
    <section className="border bg-secondary p-4" aria-labelledby="regra-aprovacao">
      <h2 id="regra-aprovacao" className="text-lg font-bold">
        Regra da revenda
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
            {canEdit
              ? "A mudança vale para os próximos pedidos."
              : "Somente administradores alteram essa regra."}
          </p>
        </div>
      </div>
    </section>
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
  id,
  title,
  hint,
  empty,
  orders,
  action,
  highlight = false,
}: {
  id: string;
  title: string;
  hint: string;
  empty: string;
  orders: ListedOrder[];
  action: string;
  highlight?: boolean;
}) {
  return (
    <section aria-labelledby={id}>
      <SectionHeader id={id} title={`${title} (${orders.length})`} hint={hint} />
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
              <span className="font-semibold">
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
              <span className="font-semibold tabular-nums">{formatBRL(Number(order.total))}</span>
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
