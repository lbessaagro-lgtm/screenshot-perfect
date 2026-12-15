import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { PageHeader, TabBar } from "@/components/layout";
import { OrdersTable } from "@/components/producer/OrdersTable";
import { splitProducerOrders } from "@/lib/orders";
import { myOrdersQuery } from "@/lib/queries";

const ABAS = ["preparing", "receiving", "received", "cancelled"] as const;
type Aba = (typeof ABAS)[number];

const TABS: Record<Aba, { label: string; hint: string; empty: string }> = {
  preparing: {
    label: "Em preparo na revenda",
    hint: "Pedidos confirmados que a revenda ainda está aprovando ou separando. Não há nada para você fazer agora.",
    empty: "Nenhum pedido em preparo. Os pedidos nascem quando você aceita uma proposta.",
  },
  receiving: {
    label: "Para receber",
    hint: "Pedidos enviados, liberados para retirada ou com parte ainda por chegar. Confirme o que você recebeu.",
    empty: "Nenhum pedido esperando a confirmação de recebimento.",
  },
  received: {
    label: "Recebidos",
    hint: "Pedidos em que você já confirmou o recebimento de tudo.",
    empty: "Nenhum pedido totalmente recebido ainda.",
  },
  cancelled: {
    label: "Cancelados",
    hint: "Pedidos cancelados ou recusados pela gestão da revenda.",
    empty: "Nenhum pedido cancelado.",
  },
};

export const Route = createFileRoute("/_authenticated/produtor/pedidos")({
  validateSearch: (search: Record<string, unknown>): { aba?: Aba } => {
    const aba = ABAS.find((item) => item === search["aba"]);
    return aba ? { aba } : {};
  },
  head: () => ({
    meta: [
      { title: "Meus pedidos — WeFarm" },
      {
        name: "description",
        content:
          "Seus pedidos separados por situação: em preparo, para receber, recebidos e cancelados.",
      },
      { property: "og:title", content: "Meus pedidos — WeFarm" },
      {
        property: "og:description",
        content: "Acompanhe a entrega de cada pedido e confirme o que chegou.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(myOrdersQuery),
  component: ProducerOrders,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ProducerOrders() {
  const navigate = Route.useNavigate();
  const { data: orders } = useSuspenseQuery(myOrdersQuery);
  const lists = splitProducerOrders(orders);
  const aba: Aba = Route.useSearch().aba ?? (lists.receiving.length ? "receiving" : "preparing");

  return (
    <div className="space-y-3">
      <PageHeader
        trail={[{ label: "Compras", to: "/produtor" }, { label: "Meus pedidos" }]}
        title="Meus pedidos"
        summary="Cada aba mostra uma situação."
      />
      <TabBar<Aba>
        label="Situação dos pedidos"
        value={aba}
        onChange={(key) => void navigate({ to: ".", search: { aba: key } })}
        tabs={ABAS.map((key) => ({ key, label: TABS[key].label, count: lists[key].length }))}
      />
      <p className="text-sm text-muted-foreground">{TABS[aba].hint}</p>
      <OrdersTable
        caption={`Pedidos: ${TABS[aba].label}`}
        rows={lists[aba]}
        empty={TABS[aba].empty}
      />
    </div>
  );
}
