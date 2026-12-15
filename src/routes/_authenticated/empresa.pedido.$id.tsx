import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { useProfileMemberships } from "@/lib/workspace";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { OrderDetails } from "@/components/orders/OrderDetails";
import { anyRoleAllows } from "@/lib/hierarchy";
import { companyPermissionsQuery, myCompaniesQuery, orderDetailQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/empresa/pedido/$id")({
  head: () => ({
    meta: [
      { title: "Gerenciar pedido — WeFarm" },
      {
        name: "description",
        content:
          "Atualize a separação e a entrega do pedido e acompanhe os recebimentos do produtor.",
      },
      { property: "og:title", content: "Gerenciar pedido — WeFarm" },
      {
        property: "og:description",
        content: "Separação, envio, retirada e recebimentos registrados pelo produtor.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context, params }) => {
    const [order] = await Promise.all([
      context.queryClient.ensureQueryData(orderDetailQuery(params.id)),
      context.queryClient.ensureQueryData(myCompaniesQuery),
    ]);
    await context.queryClient.ensureQueryData(companyPermissionsQuery(order.company_id));
  },
  component: CompanyOrderPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function CompanyOrderPage() {
  const { id } = Route.useParams();
  const { data: order } = useSuspenseQuery(orderDetailQuery(id));
  const { data: memberships } = useProfileMemberships();
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(order.company_id));
  const roles = memberships
    .filter((membership) => membership.companies?.id === order.company_id)
    .map((membership) => membership.role);
  return (
    <OrderDetails
      order={order}
      audience="empresa"
      canManage={anyRoleAllows(permissions, roles, "pedidos")}
      canApprove={anyRoleAllows(permissions, roles, "aprovacoes")}
    />
  );
}
