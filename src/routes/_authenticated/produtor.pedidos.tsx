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
    label: "Em preparo",
    hint: "Pedidos confirmados, em aprovação ou separação na revenda. Nenhuma ação necessária.",
    empty: "Nenhum pedido em preparo.",
  },
  receiving: {
    label: "Recebimento pendente",
    hint: "Pedidos enviados, liberados para retirada ou com saldo a receber. Confirme o que foi recebido.",
    empty: "Nenhum recebimento pendente.",
  },
  received: {
    label: "Recebidos",
    hint: "Pedidos com recebimento total confirmado.",
    empty: "Nenhum pedido recebido.",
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
      { title: "Pedidos — WeFarm" },
      {
        name: "description",
        content:
          "Seus pedidos separados por situação: em preparo, para receber, recebidos e cancelados.",
      },
      { property: "og:title", content: "Pedidos — WeFarm" },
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
        trail={[{ label: "Compras", to: "/produtor" }, { label: "Pedidos" }]}
        title="Pedidos"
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
