import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, CircleAlert, CircleCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, formatDate, formatDateTime, formatQty, hoursLeft } from "@/lib/format";
import { rankOffers } from "@/lib/proposals";
import { requestDetailQuery } from "@/lib/queries";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/produtor/cotacao/$id")({
  head: () => ({
    meta: [
      { title: "Comparar propostas — WeFarm" },
      {
        name: "description",
        content:
          "Compare preços, quantidades, produtos similares e condições das propostas recebidas.",
      },
      { property: "og:title", content: "Comparar propostas — WeFarm" },
      {
        property: "og:description",
        content: "Compare a compra inteira ou um produto por vez antes de aceitar uma proposta.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(requestDetailQuery(params.id)),
  component: QuoteDetailPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const warn =
  "inline-flex items-center gap-1 rounded-md bg-warning px-1.5 py-0.5 text-xs font-medium text-warning-foreground";
const good =
  "inline-flex items-center gap-1 rounded-md bg-accent px-1.5 py-0.5 text-xs font-medium text-accent-foreground";

function QuoteDetailPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: request } = useSuspenseQuery(requestDetailQuery(id));
  const [view, setView] = useState<"inteira" | "produto">("inteira");
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const items = useMemo(
    () => [...request.quote_request_items].sort((a, b) => a.position - b.position),
    [request.quote_request_items],
  );
  const [focusItemId, setFocusItemId] = useState(items[0]?.id ?? "");
  const proposals = request.proposals;
  const today = new Date().toLocaleDateString("en-CA");

  const ranking = useMemo(
    () =>
      rankOffers(
        items.map((i) => ({ id: i.id, quantity: Number(i.quantity) })),
        proposals.map((p) => ({
          id: p.id,
          freight: Number(p.freight),
          items: p.proposal_items.map((pi) => ({
            request_item_id: pi.request_item_id,
            quantity_offered: Number(pi.quantity_offered),
            unit_price: Number(pi.unit_price),
            is_similar: pi.is_similar,
          })),
        })),
      ),
    [items, proposals],
  );
  const summaryOf = (proposalId: string) => ranking.summaries.find((s) => s.id === proposalId);
  const canAccept = (p: (typeof proposals)[number]) =>
    request.status === "aberta" &&
    p.status === "enviada" &&
    (!p.valid_until || p.valid_until >= today);

  const accept = useMutation({
    mutationFn: async (proposalId: string) => {
      const { error } = await supabase.rpc("accept_proposal", { p_proposal_id: proposalId });
      if (error) throw error;
    },
    onSuccess: async () => {
      setConfirmId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["request", id] }),
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
      ]);
      toast.success("Pedido confirmado.");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Não foi possível aceitar a proposta."),
  });

  const responded = new Set(proposals.map((p) => p.company_id));
  const left = hoursLeft(request.expires_at);
  const order = request.orders[0];
  const confirming = proposals.find((p) => p.id === confirmId);
  const focusItem = items.find((i) => i.id === focusItemId) ?? items[0];

  const destination = (
    <>
      <span className="font-medium">{DELIVERY_LABELS[request.delivery_type]}</span>
      {request.delivery_name ? ` — ${request.delivery_name}` : ""}
      {request.delivery_address ? (
        <>
          <br />
          {request.delivery_address}
        </>
      ) : null}
      {request.delivery_reference ? (
        <>
          <br />
          Referência: {request.delivery_reference}
        </>
      ) : null}
      <br />
      {request.city}/{request.state} · data desejada {formatDate(request.desired_date)}
    </>
  );

  return (
    <div className="space-y-8">
      <div>
        <Link
          to="/produtor"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Voltar ao painel
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">
              Cotação em {request.city}/{request.state}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Enviada em {formatDateTime(request.created_at)} · pagamento:{" "}
              {request.payment_methods.join(", ")}
            </p>
          </div>
          <span className="rounded-full bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground">
            {request.status === "aceita"
              ? "Proposta aceita"
              : left > 0
                ? `Respostas por mais ${left} h`
                : "Prazo de respostas encerrado"}
          </span>
        </div>
      </div>

      {order ? (
        <section
          className="rounded-lg border border-primary bg-accent/60 p-5"
          aria-label="Pedido confirmado"
        >
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <CircleCheck className="size-5 text-primary" aria-hidden="true" />
            Pedido confirmado
          </h2>
          <p className="mt-2 text-sm">
            {proposals.find((p) => p.id === order.proposal_id)?.companies?.name ?? "Revenda"} ·{" "}
            {formatBRL(Number(order.total))} · {order.payment_method}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">{destination}</p>
          <Button asChild className="mt-4">
            <Link to="/produtor/pedido/$id" params={{ id: order.id }}>
              Acompanhar pedido
            </Link>
          </Button>
        </section>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border bg-card p-5">
          <h2 className="text-base font-bold">Fornecedores escolhidos</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {responded.size} de {request.quote_request_suppliers.length} responderam
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {request.quote_request_suppliers.map((s) => (
              <li key={s.company_id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate">{s.companies?.name ?? "Revenda"}</span>
                <span
                  className={responded.has(s.company_id) ? good : "text-xs text-muted-foreground"}
                >
                  {responded.has(s.company_id) ? "Respondeu" : "Aguardando"}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border bg-card p-5">
          <h2 className="text-base font-bold">Destino</h2>
          <p className="mt-2 text-sm text-muted-foreground">{destination}</p>
        </div>
      </section>

      <section aria-labelledby="comparar">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="comparar" className="text-xl font-bold">
            Comparar propostas
          </h2>
          {proposals.length > 0 ? (
            <div
              className="inline-flex rounded-none border bg-card p-1"
              role="group"
              aria-label="Modo de comparação"
            >
              {(
                [
                  ["inteira", "Compra inteira"],
                  ["produto", "Um produto por vez"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={view === value}
                  onClick={() => setView(value)}
                  className={cn(
                    "cursor-pointer rounded-none px-3 py-1.5 text-sm font-medium",
                    view === value ? "bg-primary text-primary-foreground" : "text-muted-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {proposals.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            <p>Nenhuma revenda respondeu ainda. As propostas aparecem aqui assim que chegarem.</p>
            <ul className="mt-3 list-disc pl-5">
              {items.map((i) => (
                <li key={i.id}>
                  {formatQty(Number(i.quantity))} {i.unit} de {i.product_name}
                </li>
              ))}
            </ul>
          </div>
        ) : view === "inteira" ? (
          <div className="mt-4 overflow-x-auto rounded-lg border bg-card">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="border-b align-top">
                  <th
                    scope="col"
                    className="w-52 p-4 text-left font-semibold text-muted-foreground"
                  >
                    Produto pedido
                  </th>
                  {proposals.map((p) => {
                    const s = summaryOf(p.id);
                    return (
                      <th key={p.id} scope="col" className="min-w-52 p-4 text-left">
                        <span className="block text-base font-bold">
                          {p.companies?.name ?? "Revenda"}
                        </span>
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          {p.status === "aceita" ? <span className={good}>Aceita</span> : null}
                          {ranking.lowestTotalId === p.id ? (
                            <span className={good}>Menor total</span>
                          ) : null}
                          {ranking.lowestCompleteId === p.id && ranking.lowestTotalId !== p.id ? (
                            <span className={good}>Menor total com a lista completa</span>
                          ) : null}
                          {s && !s.complete ? (
                            <span className={warn}>
                              <CircleAlert className="size-3.5" aria-hidden="true" />
                              Não atende toda a lista
                            </span>
                          ) : null}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="border-b align-top">
                    <th scope="row" className="p-4 text-left font-normal">
                      <span className="block font-semibold">{item.product_name}</span>
                      <span className="block text-muted-foreground">
                        {formatQty(Number(item.quantity))} {item.unit}
                        {item.preferred_brand ? ` · prefere ${item.preferred_brand}` : ""}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {item.accepts_similar ? "Aceita similares" : "Não aceita similares"}
                      </span>
                    </th>
                    {proposals.map((p) => {
                      const offer = p.proposal_items.find((pi) => pi.request_item_id === item.id);
                      if (!offer) {
                        return (
                          <td key={p.id} className="p-4">
                            <span className={warn}>Não ofertado</span>
                          </td>
                        );
                      }
                      const partial = Number(offer.quantity_offered) < Number(item.quantity);
                      return (
                        <td key={p.id} className="p-4">
                          <span className="block font-medium">{offer.offered_product_name}</span>
                          <span className="block text-muted-foreground">
                            {[offer.brand, offer.package].filter(Boolean).join(" · ") || "—"}
                          </span>
                          <span className="mt-1 flex flex-wrap gap-1.5">
                            {offer.is_similar ? <span className={warn}>Similar</span> : null}
                            {partial ? (
                              <span className={warn}>
                                Atende {formatQty(Number(offer.quantity_offered))} de{" "}
                                {formatQty(Number(item.quantity))} {item.unit}
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Atende {formatQty(Number(offer.quantity_offered))} {item.unit}
                              </span>
                            )}
                          </span>
                          <span className="mt-1 block">
                            {formatBRL(Number(offer.unit_price))} / {item.unit}
                          </span>
                          <span className="block font-semibold">
                            {formatBRL(Number(offer.quantity_offered) * Number(offer.unit_price))}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {(
                  [
                    ["Frete", (p) => formatBRL(Number(p.freight))],
                    [
                      "Total",
                      (p) => (
                        <strong className="text-base">
                          {formatBRL(summaryOf(p.id)?.total ?? 0)}
                        </strong>
                      ),
                    ],
                    [
                      "Pagamento",
                      (p) => [p.payment_method, p.payment_terms].filter(Boolean).join(" — "),
                    ],
                    [
                      "Prazo",
                      (p) =>
                        p.delivery_days == null
                          ? "—"
                          : `${p.delivery_days} ${p.delivery_days === 1 ? "dia" : "dias"}`,
                    ],
                    ["Validade", (p) => formatDate(p.valid_until)],
                    ["Representante", (p) => p.rtv_name || "—"],
                    ["Observações", (p) => p.notes ?? "—"],
                  ] as [string, (p: (typeof proposals)[number]) => React.ReactNode][]
                ).map(([label, render]) => (
                  <tr key={label} className="border-b">
                    <th scope="row" className="p-4 text-left font-semibold text-muted-foreground">
                      {label}
                    </th>
                    {proposals.map((p) => (
                      <td key={p.id} className="p-4">
                        {render(p)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td className="p-4" />
                  {proposals.map((p) => (
                    <td key={p.id} className="p-4">
                      {canAccept(p) ? (
                        <Button
                          onClick={() => setConfirmId(p.id)}
                          aria-label={`Aceitar proposta de ${p.companies?.name ?? "revenda"}`}
                        >
                          Aceitar proposta
                        </Button>
                      ) : request.status === "aberta" && p.status === "enviada" ? (
                        <span className={warn}>Validade encerrada</span>
                      ) : null}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        ) : focusItem ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Produto">
              {items.map((i) => (
                <button
                  key={i.id}
                  type="button"
                  aria-pressed={focusItem.id === i.id}
                  onClick={() => setFocusItemId(i.id)}
                  className={cn(
                    "cursor-pointer rounded-none border px-3 py-1.5 text-sm font-medium",
                    focusItem.id === i.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:bg-secondary",
                  )}
                >
                  {i.product_name}
                </button>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              Pedido: {formatQty(Number(focusItem.quantity))} {focusItem.unit}
              {focusItem.preferred_brand ? ` · prefere ${focusItem.preferred_brand}` : ""} ·{" "}
              {focusItem.accepts_similar ? "aceita similares" : "não aceita similares"}
            </p>
            <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {proposals
                .map((p) => ({
                  p,
                  offer: p.proposal_items.find((pi) => pi.request_item_id === focusItem.id),
                }))
                .sort(
                  (a, b) =>
                    Number(a.offer?.unit_price ?? Infinity) -
                    Number(b.offer?.unit_price ?? Infinity),
                )
                .map(({ p, offer }, index) => (
                  <li key={p.id} className="rounded-lg border bg-card p-4 text-sm">
                    <p className="font-bold">{p.companies?.name ?? "Revenda"}</p>
                    {offer ? (
                      <>
                        <p className="mt-2 font-medium">{offer.offered_product_name}</p>
                        <p className="text-muted-foreground">
                          {[offer.brand, offer.package].filter(Boolean).join(" · ") || "—"}
                        </p>
                        <p className="mt-2 flex flex-wrap gap-1.5">
                          {index === 0 ? <span className={good}>Menor preço unitário</span> : null}
                          {offer.is_similar ? <span className={warn}>Similar</span> : null}
                          {Number(offer.quantity_offered) < Number(focusItem.quantity) ? (
                            <span className={warn}>
                              Atende {formatQty(Number(offer.quantity_offered))} de{" "}
                              {formatQty(Number(focusItem.quantity))} {focusItem.unit}
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-2 text-lg font-bold">
                          {formatBRL(Number(offer.unit_price))}{" "}
                          <span className="text-sm font-normal">/ {focusItem.unit}</span>
                        </p>
                        <p className="text-muted-foreground">
                          Subtotal{" "}
                          {formatBRL(Number(offer.quantity_offered) * Number(offer.unit_price))} ·
                          validade {formatDate(p.valid_until)}
                        </p>
                      </>
                    ) : (
                      <p className="mt-2">
                        <span className={warn}>Não ofertado</span>
                      </p>
                    )}
                  </li>
                ))}
            </ul>
          </div>
        ) : null}
      </section>

      <AlertDialog
        open={confirming != null}
        onOpenChange={(open) => (open ? null : setConfirmId(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Confirmar pedido com {confirming?.companies?.name ?? "a revenda"}?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Total de{" "}
                  <strong className="text-foreground">
                    {formatBRL(summaryOf(confirming?.id ?? "")?.total ?? 0)}
                  </strong>{" "}
                  · {confirming?.payment_method}
                </p>
                <p>Confira o destino:</p>
                <p className="rounded-lg bg-secondary p-3 text-secondary-foreground">
                  {destination}
                </p>
                {confirming && summaryOf(confirming.id)?.complete === false ? (
                  <p className="rounded-lg bg-warning p-3 text-warning-foreground">
                    Atenção: esta proposta não atende toda a sua lista.
                  </p>
                ) : null}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              disabled={accept.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (confirming) accept.mutate(confirming.id);
              }}
            >
              Confirmar pedido
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
