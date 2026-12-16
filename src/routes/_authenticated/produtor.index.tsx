import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Plus } from "lucide-react";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { PageHeader, SectionHeader, StatStrip } from "@/components/layout";
import { FieldBand } from "@/components/motion";
import { OrdersTable } from "@/components/producer/OrdersTable";
import { RequestsTable, acceptableProposals } from "@/components/producer/RequestsTable";
import { Button } from "@/components/ui/button";
import { hoursLeft } from "@/lib/format";
import { splitProducerOrders } from "@/lib/orders";
import { requestStage } from "@/lib/proposals";
import { myOrdersQuery, myRequestsQuery, myStockQuery } from "@/lib/queries";
import { buildStock } from "@/lib/stock";

export const Route = createFileRoute("/_authenticated/produtor/")({
  head: () => ({
    meta: [
      { title: "Painel de compras — WeFarm" },
      {
        name: "description",
        content: "Propostas em análise, recebimentos pendentes e a situação das suas compras.",
      },
      { property: "og:title", content: "Painel de compras — WeFarm" },
      {
        property: "og:description",
        content: "Resumo das suas cotações, pedidos e estoque de insumos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(myRequestsQuery),
      context.queryClient.ensureQueryData(myOrdersQuery),
      context.queryClient.ensureQueryData(myStockQuery),
    ]);
  },
  component: ProducerDashboard,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ProducerDashboard() {
  const { data: requests } = useSuspenseQuery(myRequestsQuery);
  const { data: orders } = useSuspenseQuery(myOrdersQuery);
  const { data: stockData } = useSuspenseQuery(myStockQuery);
  const today = new Date().toLocaleDateString("en-CA");

  const stageOf = (r: (typeof requests)[number]) =>
    requestStage({
      status: r.status,
      hoursLeft: hoursLeft(r.expires_at),
      acceptable: acceptableProposals(r, today),
    });
  const receivingAnswers = requests.filter((r) => stageOf(r) === "recebendo");
  const toChoose = requests.filter((r) => acceptableProposals(r, today) > 0);
  const split = splitProducerOrders(orders);
  const inStock = buildStock(stockData.orders, stockData.movements).balances.filter(
    (line) => line.balance > 0,
  ).length;

  return (
    <div className="space-y-6">
      <FieldBand>
        <PageHeader
          trail={[{ label: "Compras" }, { label: "Painel de compras" }]}
          title="Painel de compras"
          summary="Operações em andamento e pendências que dependem de você."
          actions={
            <Button asChild>
              <Link to="/produtor/cotacao/nova">
                <Plus aria-hidden="true" />
                Solicitar cotação
              </Link>
            </Button>
          }
        />
      </FieldBand>
      <StatStrip
        stats={[
          { label: "Cotações abertas", value: receivingAnswers.length },
          {
            label: "Propostas em análise",
            value: toChoose.length,
            attention: toChoose.length > 0,
          },
          { label: "Pedidos em preparo", value: split.preparing.length },
          {
            label: "Recebimentos pendentes",
            value: split.receiving.length,
            attention: split.receiving.length > 0,
          },
          { label: "Produtos em estoque", value: inStock },
        ]}
      />

      <section aria-labelledby="painel-propostas">
        <SectionHeader
          id="painel-propostas"
          title="Análise de propostas"
          hint="Cotações com proposta recebida. Compare as condições e aceite a mais adequada."
          actions={
            <Button asChild size="sm" variant="outline">
              <Link to="/produtor/cotacoes">
                Todas as cotações <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          }
        />
        <RequestsTable
          caption="Cotações com proposta em análise"
          rows={toChoose}
          today={today}
          empty="Nenhuma proposta aguardando análise."
        />
      </section>

      <section aria-labelledby="painel-receber">
        <SectionHeader
          id="painel-receber"
          title="Recebimentos pendentes"
          hint="Pedidos enviados ou liberados pela revenda. Ao confirmar o recebimento, a quantidade entra no estoque."
          actions={
            <Button asChild size="sm" variant="outline">
              <Link to="/produtor/pedidos">
                Todos os pedidos <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          }
        />
        <OrdersTable
          caption="Pedidos com recebimento pendente"
          rows={split.receiving}
          empty="Nenhum recebimento pendente."
        />
      </section>
    </div>
  );
}
