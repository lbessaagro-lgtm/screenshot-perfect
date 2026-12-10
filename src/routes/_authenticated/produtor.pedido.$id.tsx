import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { OrderDetails } from "@/components/orders/OrderDetails";
import { orderDetailQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/produtor/pedido/$id")({
  head: () => ({
    meta: [
      { title: "Acompanhar pedido — WeFarm" },
      {
        name: "description",
        content:
          "Acompanhe o andamento do pedido, registre recebimentos e confira o saldo de cada produto.",
      },
      { property: "og:title", content: "Acompanhar pedido — WeFarm" },
      {
        property: "og:description",
        content: "Andamento, recebimentos parciais e saldo pendente do seu pedido.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(orderDetailQuery(params.id)),
  component: ProducerOrderPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ProducerOrderPage() {
  const { id } = Route.useParams();
  const { data: order } = useSuspenseQuery(orderDetailQuery(id));
  return <OrderDetails order={order} audience="produtor" />;
}
