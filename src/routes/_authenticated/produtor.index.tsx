import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Plus } from "lucide-react";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import {
  AreaBanner,
  DataTable,
  RowActions,
  SectionHeader,
  StatStrip,
  StatusTag,
  recordCount,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, formatDate, formatDateTime, formatQty, hoursLeft } from "@/lib/format";
import { aggregateReceivedStock, orderSituationLabel } from "@/lib/orders";
import { myOrdersQuery, myRequestsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/produtor/")({
  head: () => ({
    meta: [
      { title: "Painel do produtor — WeFarm" },
      {
        name: "description",
        content:
          "Solicite cotações, compare propostas, acompanhe pedidos e consulte o estoque recebido.",
      },
      { property: "og:title", content: "Painel do produtor — WeFarm" },
      {
        property: "og:description",
        content: "Suas cotações, propostas, pedidos e estoque de insumos em um só lugar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(myRequestsQuery),
      context.queryClient.ensureQueryData(myOrdersQuery),
    ]);
  },
  component: ProducerDashboard,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ProducerDashboard() {
  const { data: requests } = useSuspenseQuery(myRequestsQuery);
  const { data: orders } = useSuspenseQuery(myOrdersQuery);
  const today = new Date().toLocaleDateString("en-CA");

  const open = requests.filter((r) => r.status === "aberta");
  const acceptable = (r: (typeof requests)[number]) =>
    r.status === "aberta"
      ? r.proposals.filter(
          (p) => p.status === "enviada" && (!p.valid_until || p.valid_until >= today),
        ).length
      : 0;
  const acceptableTotal = open.reduce((n, r) => n + acceptable(r), 0);
  const pendingOrders = orders.filter((o) => o.status !== "entregue" && o.status !== "cancelado");
  const stock = aggregateReceivedStock(orders);

  return (
    <div className="space-y-8">
      <div>
        <AreaBanner
          eyebrow="Painel de compras"
          title="O que você precisa comprar?"
          description="Descreva a compra uma vez e receba propostas das revendas que atendem a sua região."
          action={
            <Button
              asChild
              size="lg"
              className="w-fit bg-lime text-lime-foreground hover:bg-lime/90"
            >
              <Link to="/produtor/cotacao/nova">
                <Plus aria-hidden="true" />
                Solicitar cotação
              </Link>
            </Button>
          }
        />
        <StatStrip
          stats={[
            { label: "Solicitações abertas", value: open.length },
            { label: "Propostas que você pode aceitar", value: acceptableTotal },
            { label: "Pedidos com entrega ou retirada pendente", value: pendingOrders.length },
          ]}
        />
      </div>

      <section aria-labelledby="solicitacoes">
        <SectionHeader
          id="solicitacoes"
          title="Suas solicitações"
          hint={requests.length ? recordCount(requests.length, requests.length) : undefined}
        />
        <DataTable
          caption="Suas solicitações de cotação"
          rows={requests}
          rowKey={(r) => r.id}
          empty="Você ainda não pediu nenhuma cotação. Use o botão Solicitar cotação."
          columns={[
            {
              key: "enviada",
              header: "Enviada em",
              cell: (r) => <span className="tabular-nums">{formatDateTime(r.created_at)}</span>,
            },
            {
              key: "regiao",
              header: "Município",
              bare: true,
              cell: (r) => (
                <span className="font-semibold">
                  {r.city}/{r.state}
                </span>
              ),
            },
            {
              key: "produtos",
              header: "Produtos",
              className: "md:max-w-xs",
              cell: (r) => (
                <>
                  {r.quote_request_items.length}{" "}
                  {r.quote_request_items.length === 1 ? "produto" : "produtos"}
                  <span className="block text-xs text-muted-foreground">
                    {r.quote_request_items.map((i) => i.product_name).join(", ")}
                  </span>
                </>
              ),
            },
            {
              key: "respostas",
              header: "Respostas",
              cell: (r) => {
                const responded = new Set(r.proposals.map((p) => p.company_id));
                return (
                  <>
                    <strong>
                      {responded.size} de {r.quote_request_suppliers.length}
                    </strong>{" "}
                    {r.quote_request_suppliers.length === 1
                      ? "revenda respondeu"
                      : "revendas responderam"}
                    <ul className="mt-0.5 text-xs text-muted-foreground">
                      {r.quote_request_suppliers.map((s) => (
                        <li key={s.company_id}>
                          {s.companies?.name ?? "Revenda"}
                          {responded.has(s.company_id) ? " · respondeu" : " · aguardando"}
                        </li>
                      ))}
                    </ul>
                  </>
                );
              },
            },
            {
              key: "situacao",
              header: "Situação",
              cell: (r) => {
                const left = hoursLeft(r.expires_at);
                return (
                  <StatusTag>
                    {r.status === "aceita"
                      ? "Proposta aceita"
                      : r.status === "cancelada"
                        ? "Cancelada"
                        : left > 0
                          ? `Respostas por mais ${left} h`
                          : "Prazo de respostas encerrado"}
                  </StatusTag>
                );
              },
            },
            {
              key: "acao",
              header: "Ação",
              bare: true,
              align: "right",
              cell: (r) => {
                const canAccept = acceptable(r);
                return (
                  <RowActions>
                    <Button asChild size="sm" variant={canAccept > 0 ? "default" : "outline"}>
                      <Link to="/produtor/cotacao/$id" params={{ id: r.id }}>
                        {canAccept > 0
                          ? `Comparar ${canAccept} ${canAccept === 1 ? "proposta" : "propostas"}`
                          : "Ver solicitação"}
                        <ArrowRight aria-hidden="true" />
                      </Link>
                    </Button>
                  </RowActions>
                );
              },
            },
          ]}
        />
      </section>

      <section aria-labelledby="pedidos">
        <SectionHeader
          id="pedidos"
          title="Pedidos"
          hint={orders.length ? recordCount(orders.length, orders.length) : undefined}
        />
        <DataTable
          caption="Seus pedidos"
          rows={orders}
          rowKey={(o) => o.id}
          empty="Os pedidos aparecem aqui depois que você aceitar uma proposta."
          columns={[
            {
              key: "revenda",
              header: "Revenda",
              bare: true,
              cell: (o) => <span className="font-semibold">{o.companies?.name ?? "Revenda"}</span>,
            },
            {
              key: "modalidade",
              header: "Modalidade",
              cell: (o) => DELIVERY_LABELS[o.delivery_type],
            },
            { key: "destino", header: "Município", cell: (o) => `${o.city}/${o.state}` },
            {
              key: "data",
              header: "Data desejada",
              cell: (o) => (
                <span className="tabular-nums">
                  {o.desired_date ? formatDate(o.desired_date) : "—"}
                </span>
              ),
            },
            {
              key: "situacao",
              header: "Situação",
              cell: (o) => <StatusTag>{orderSituationLabel(o)}</StatusTag>,
            },
            {
              key: "valor",
              header: "Valor",
              align: "right",
              cell: (o) => (
                <span className="font-semibold tabular-nums">{formatBRL(Number(o.total))}</span>
              ),
            },
            {
              key: "acao",
              header: "Ação",
              bare: true,
              align: "right",
              cell: (o) => (
                <RowActions>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/produtor/pedido/$id" params={{ id: o.id }}>
                      Acompanhar <ArrowRight aria-hidden="true" />
                    </Link>
                  </Button>
                </RowActions>
              ),
            },
          ]}
        />
      </section>

      {stock.length > 0 ? (
        <section aria-labelledby="estoque-recebido">
          <SectionHeader
            id="estoque-recebido"
            title="Estoque recebido"
            hint="Somente as quantidades que você confirmou como recebidas entram neste estoque."
          />
          <div className="max-w-2xl">
            <DataTable
              caption="Estoque recebido"
              rows={stock}
              rowKey={(item) => `${item.product_name}-${item.unit}`}
              columns={[
                {
                  key: "produto",
                  header: "Produto",
                  bare: true,
                  cell: (item) => <span className="font-semibold">{item.product_name}</span>,
                },
                {
                  key: "quantidade",
                  header: "Quantidade",
                  align: "right",
                  cell: (item) => (
                    <span className="font-semibold tabular-nums">{formatQty(item.quantity)}</span>
                  ),
                },
                { key: "unidade", header: "Unidade", cell: (item) => item.unit },
              ]}
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
