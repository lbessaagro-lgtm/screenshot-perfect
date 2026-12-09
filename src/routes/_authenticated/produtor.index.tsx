import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, ClipboardList, PackageCheck, Plus } from "lucide-react";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, formatDate, formatDateTime, hoursLeft } from "@/lib/format";
import { myOrdersQuery, myRequestsQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/produtor/")({
  head: () => ({ meta: [{ title: "Painel do produtor — WeFarm" }] }),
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

const ORDER_STATUS: Record<string, string> = {
  confirmado: "Pedido confirmado",
  em_separacao: "Em separação",
  expedido: "A caminho",
  disponivel_retirada: "Disponível para retirada",
  entregue_parcial: "Entrega parcial",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

function ProducerDashboard() {
  const { data: requests } = useSuspenseQuery(myRequestsQuery);
  const { data: orders } = useSuspenseQuery(myOrdersQuery);
  const today = new Date().toLocaleDateString("en-CA");

  const open = requests.filter((r) => r.status === "aberta");
  const acceptable = (r: (typeof requests)[number]) =>
    r.status === "aberta"
      ? r.proposals.filter((p) => p.status === "enviada" && (!p.valid_until || p.valid_until >= today)).length
      : 0;
  const acceptableTotal = open.reduce((n, r) => n + acceptable(r), 0);
  const pendingOrders = orders.filter((o) => o.status !== "entregue" && o.status !== "cancelado");

  return (
    <div className="space-y-10">
      <section className="bg-forest-gradient rounded-3xl p-6 text-primary-foreground sm:p-9">
        <h1 className="text-3xl font-extrabold sm:text-4xl">O que você precisa comprar?</h1>
        <p className="mt-2 max-w-xl text-primary-foreground/80">
          Descreva a compra uma vez e receba propostas das revendas que atendem a sua região.
        </p>
        <Button asChild size="lg" className="mt-6 h-12 bg-lime px-6 text-base text-lime-foreground hover:bg-lime/90">
          <Link to="/produtor/cotacao/nova">
            <Plus aria-hidden="true" />
            Solicitar cotação
          </Link>
        </Button>
        <dl className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            { label: "Solicitações abertas", value: open.length },
            { label: "Propostas que você pode aceitar", value: acceptableTotal },
            { label: "Pedidos com entrega ou retirada pendente", value: pendingOrders.length },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl bg-primary-foreground/10 px-4 py-3">
              <dd className="text-2xl font-bold">{s.value}</dd>
              <dt className="text-sm text-primary-foreground/80">{s.label}</dt>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="solicitacoes">
        <h2 id="solicitacoes" className="flex items-center gap-2 text-xl font-bold">
          <ClipboardList className="size-5 text-primary" aria-hidden="true" />
          Suas solicitações
        </h2>
        {requests.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
            Você ainda não pediu nenhuma cotação. Comece pelo botão acima.
          </p>
        ) : (
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {requests.map((r) => {
              const responded = new Set(r.proposals.map((p) => p.company_id));
              const left = hoursLeft(r.expires_at);
              const canAccept = acceptable(r);
              return (
                <li key={r.id} className="rounded-2xl border bg-card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {r.city}/{r.state} · {r.quote_request_items.length}{" "}
                        {r.quote_request_items.length === 1 ? "produto" : "produtos"}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        {r.quote_request_items.map((i) => i.product_name).join(", ")}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground">
                      {r.status === "aceita"
                        ? "Proposta aceita"
                        : r.status === "cancelada"
                          ? "Cancelada"
                          : left > 0
                            ? `Respostas por mais ${left} h`
                            : "Prazo de respostas encerrado"}
                    </span>
                  </div>
                  <p className="mt-4 text-sm">
                    <strong>
                      {responded.size} de {r.quote_request_suppliers.length}
                    </strong>{" "}
                    {r.quote_request_suppliers.length === 1 ? "revenda respondeu" : "revendas responderam"}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {r.quote_request_suppliers.map((s) => (
                      <li
                        key={s.company_id}
                        className={
                          responded.has(s.company_id)
                            ? "rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground"
                            : "rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground"
                        }
                      >
                        {s.companies?.name ?? "Revenda"}
                        {responded.has(s.company_id) ? " · respondeu" : " · aguardando"}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">Enviada em {formatDateTime(r.created_at)}</span>
                    <Button asChild size="sm" variant={canAccept > 0 ? "default" : "outline"}>
                      <Link to="/produtor/cotacao/$id" params={{ id: r.id }}>
                        {canAccept > 0 ? `Comparar ${canAccept} ${canAccept === 1 ? "proposta" : "propostas"}` : "Ver solicitação"}
                        <ArrowRight aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="pedidos">
        <h2 id="pedidos" className="flex items-center gap-2 text-xl font-bold">
          <PackageCheck className="size-5 text-primary" aria-hidden="true" />
          Pedidos
        </h2>
        {orders.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
            Os pedidos aparecem aqui depois que você aceitar uma proposta.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {orders.map((o) => (
              <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{o.companies?.name ?? "Revenda"}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {DELIVERY_LABELS[o.delivery_type]} · {o.city}/{o.state}
                    {o.desired_date ? ` · para ${formatDate(o.desired_date)}` : ""}
                  </p>
                  <p className="mt-1 text-sm">
                    {ORDER_STATUS[o.status] ?? o.status} · {formatBRL(Number(o.total))}
                  </p>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link to="/produtor/cotacao/$id" params={{ id: o.request_id }}>
                    Ver
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
