import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { selectClass } from "@/components/fields";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, formatDate, formatQty, hoursLeft } from "@/lib/format";
import { anyRoleAllows } from "@/lib/hierarchy";
import { APPROVAL_NOTE_LIMIT, approvalDecisionError } from "@/lib/orders";
import {
  companyPermissionsQuery,
  currentUserId,
  myCompaniesQuery,
  requestDetailQuery,
} from "@/lib/queries";
import { canRespondAssignedQuote } from "@/lib/territories";
import { teamErrorMessage } from "@/lib/team";

export const Route = createFileRoute("/_authenticated/empresa/cotacao/$id")({
  head: () => ({
    meta: [
      { title: "Responder cotação — WeFarm" },
      {
        name: "description",
        content:
          "Informe produtos, quantidades, preços e condições comerciais para a cotação recebida.",
      },
      { property: "og:title", content: "Responder cotação — WeFarm" },
      {
        property: "og:description",
        content: "Envie ou atualize a proposta comercial da sua revenda.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(requestDetailQuery(params.id)),
      context.queryClient.ensureQueryData(myCompaniesQuery),
    ]);
    return { userId: await currentUserId() };
  },
  component: RespondPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Line = {
  offered: boolean;
  offered_product_name: string;
  brand: string;
  package: string;
  quantity_offered: string;
  unit_price: string;
  is_similar: boolean;
};

const num = (v: string) => Number(v.replace(",", "."));

function RespondPage() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const { data: request } = useSuspenseQuery(requestDetailQuery(id));
  const { data: memberships } = useSuspenseQuery(myCompaniesQuery);
  const { userId } = Route.useLoaderData();
  // RLS shows a company only its own supplier row and its own proposal.
  const companyId = request.quote_request_suppliers[0]?.company_id;
  const assignedId = request.quote_request_suppliers[0]?.assigned_rtv_id ?? null;
  const roles = memberships
    .filter((membership) => membership.companies?.id === companyId)
    .map((membership) => membership.role);
  const canRespond = canRespondAssignedQuote(roles, userId, assignedId);
  const permissions = useQuery({
    ...companyPermissionsQuery(companyId ?? ""),
    enabled: Boolean(companyId),
  });
  const canApprove = anyRoleAllows(permissions.data ?? [], roles, "aprovacoes");
  const existing = request.proposals.find((p) => p.company_id === companyId);
  const items = [...request.quote_request_items].sort((a, b) => a.position - b.position);

  const [lines, setLines] = useState<Record<string, Line>>(() =>
    Object.fromEntries(
      items.map((item) => {
        const prev = existing?.proposal_items.find((pi) => pi.request_item_id === item.id);
        return [
          item.id,
          {
            offered: existing ? Boolean(prev) : true,
            offered_product_name: prev?.offered_product_name ?? item.product_name,
            brand: prev?.brand ?? "",
            package: prev?.package ?? "",
            quantity_offered: String(prev?.quantity_offered ?? item.quantity),
            unit_price: prev ? String(prev.unit_price) : "",
            is_similar: prev?.is_similar ?? false,
          } satisfies Line,
        ];
      }),
    ),
  );
  const [freight, setFreight] = useState(existing ? String(existing.freight) : "0");
  const [paymentMethod, setPaymentMethod] = useState(
    existing?.payment_method ?? request.payment_methods[0] ?? "",
  );
  const [paymentTerms, setPaymentTerms] = useState(existing?.payment_terms ?? "");
  const [deliveryDays, setDeliveryDays] = useState(
    existing?.delivery_days != null ? String(existing.delivery_days) : "",
  );
  const [validUntil, setValidUntil] = useState(existing?.valid_until ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");

  const left = hoursLeft(request.expires_at);
  const editable =
    canRespond &&
    request.status === "aberta" &&
    left > 0 &&
    (!existing || existing.status === "enviada");
  const today = new Date().toLocaleDateString("en-CA");
  const setLine = (itemId: string, patch: Partial<Line>) =>
    setLines((all) => {
      const current = all[itemId];
      return current ? { ...all, [itemId]: { ...current, ...patch } } : all;
    });

  const offeredLines = items.flatMap((item) => {
    const line = lines[item.id];
    return line?.offered ? [{ item, line }] : [];
  });
  const total =
    offeredLines.reduce(
      (sum, { line }) => sum + (num(line.quantity_offered) || 0) * (num(line.unit_price) || 0),
      0,
    ) + (num(freight) || 0);

  const submit = useMutation({
    mutationFn: async () => {
      const { data: proposalId, error } = await supabase.rpc("submit_proposal", {
        p: {
          request_id: request.id,
          company_id: companyId ?? "",
          freight: num(freight) || 0,
          payment_method: paymentMethod,
          payment_terms: paymentTerms,
          delivery_days: deliveryDays,
          valid_until: validUntil,
          notes,
          items: offeredLines.map(({ item, line }) => ({
            request_item_id: item.id,
            offered_product_name: line.offered_product_name,
            brand: line.brand,
            package: line.package,
            quantity_offered: num(line.quantity_offered),
            unit_price: num(line.unit_price),
            is_similar: line.is_similar,
          })),
        },
      });
      if (error) throw error;
      const saved = await supabase
        .from("proposals")
        .select("approval_status")
        .eq("id", proposalId)
        .maybeSingle();
      return saved.data?.approval_status === "pendente";
    },
    onSuccess: async (pending) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["request", id] }),
        queryClient.invalidateQueries({ queryKey: ["company"] }),
      ]);
      toast.success(
        pending ? "Proposta enviada para a aprovação da gestão." : "Proposta enviada ao produtor.",
      );
    },
    onError: (e) => toast.error(teamErrorMessage(e, "Não foi possível enviar a proposta.")),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (offeredLines.length === 0) {
      toast.error("Marque ao menos um produto que você consegue fornecer.");
      return;
    }
    if (
      offeredLines.some(
        ({ line }) =>
          !line.offered_product_name.trim() ||
          !(num(line.quantity_offered) > 0) ||
          !(num(line.unit_price) > 0),
      )
    ) {
      toast.error("Informe produto, quantidade e preço de cada item ofertado.");
      return;
    }
    if (!validUntil) {
      toast.error("Informe a validade da proposta.");
      return;
    }
    submit.mutate();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          to="/empresa"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Voltar às cotações
        </Link>
        <h1 className="mt-3 text-3xl font-bold">
          Cotação de {request.producer_name || "produtor"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {request.city}/{request.state} ·{" "}
          {request.status !== "aberta"
            ? "encerrada"
            : left > 0
              ? `restam ${left} h para responder`
              : "prazo encerrado"}
        </p>
      </div>

      <section className="rounded-lg border bg-card p-5 text-sm">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Destino</dt>
            <dd>
              {DELIVERY_LABELS[request.delivery_type]}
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
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Data desejada</dt>
            <dd>{formatDate(request.desired_date)}</dd>
            <dt className="mt-3 text-muted-foreground">Pagamento aceito pelo produtor</dt>
            <dd>{request.payment_methods.join(", ")}</dd>
          </div>
        </dl>
      </section>

      {existing?.status === "enviada" && existing.approval_status === "pendente" ? (
        canApprove ? (
          <ProposalApproval proposalId={existing.id} requestId={id} />
        ) : (
          <p className="border bg-secondary p-4 text-sm text-secondary-foreground">
            Esta proposta aguarda a aprovação da gestão. O produtor só vai vê-la depois de aprovada.
          </p>
        )
      ) : null}
      {existing?.status === "enviada" && existing.approval_status === "recusada" ? (
        <p className="border border-destructive p-4 text-sm">
          <strong>Proposta recusada pela gestão.</strong>
          {existing.approval_note ? ` Motivo: ${existing.approval_note}` : ""} Ajuste os valores e
          envie novamente; o produtor ainda não viu esta proposta.
        </p>
      ) : null}
      {existing?.status === "enviada" && existing.approval_status === "aprovada" ? (
        <p className="text-sm text-muted-foreground">
          Proposta aprovada pela gestão e visível para o produtor.
        </p>
      ) : null}

      {existing && existing.status !== "enviada" ? (
        <div className="rounded-lg bg-accent p-4 text-sm font-medium text-accent-foreground">
          <p>
            {existing.status === "aceita"
              ? "O produtor aceitou a sua proposta."
              : "O produtor escolheu outra proposta."}
          </p>
          {existing.status === "aceita" && request.orders[0] ? (
            <Button asChild size="sm" className="mt-3">
              <Link to="/empresa/pedido/$id" params={{ id: request.orders[0].id }}>
                Gerenciar pedido
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-6">
        <fieldset disabled={!editable} className="space-y-4">
          <legend className="text-xl font-bold">Sua proposta</legend>
          {items.map((item) => {
            const line = lines[item.id];
            if (!line) return null;
            return (
              <div
                key={item.id}
                className="rounded-lg border bg-card p-5"
                data-testid="proposal-line"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{item.product_name}</p>
                    <p className="text-sm text-muted-foreground">
                      Pedido: {formatQty(Number(item.quantity))} {item.unit}
                      {item.preferred_brand ? ` · prefere ${item.preferred_brand}` : ""} ·{" "}
                      {item.accepts_similar ? "aceita similares" : "não aceita similares"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      id={`offer-${item.id}`}
                      checked={line.offered}
                      onCheckedChange={(v) => setLine(item.id, { offered: v })}
                    />
                    <Label htmlFor={`offer-${item.id}`}>Consigo fornecer</Label>
                  </div>
                </div>
                {line.offered ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor={`name-${item.id}`}>Produto ofertado</Label>
                      <Input
                        id={`name-${item.id}`}
                        value={line.offered_product_name}
                        onChange={(e) => setLine(item.id, { offered_product_name: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`brand-${item.id}`}>Marca</Label>
                      <Input
                        id={`brand-${item.id}`}
                        value={line.brand}
                        onChange={(e) => setLine(item.id, { brand: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`pack-${item.id}`}>Embalagem</Label>
                      <Input
                        id={`pack-${item.id}`}
                        value={line.package}
                        onChange={(e) => setLine(item.id, { package: e.target.value })}
                        placeholder="Ex.: galão 20 L"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`qty-${item.id}`}>Quantidade atendida ({item.unit})</Label>
                      <Input
                        id={`qty-${item.id}`}
                        inputMode="decimal"
                        value={line.quantity_offered}
                        onChange={(e) => setLine(item.id, { quantity_offered: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`price-${item.id}`}>Preço por {item.unit} (R$)</Label>
                      <Input
                        id={`price-${item.id}`}
                        inputMode="decimal"
                        value={line.unit_price}
                        onChange={(e) => setLine(item.id, { unit_price: e.target.value })}
                      />
                    </div>
                    {item.accepts_similar ? (
                      <div className="flex items-center gap-2 sm:col-span-2">
                        <Switch
                          id={`similar-${item.id}`}
                          checked={line.is_similar}
                          onCheckedChange={(v) => setLine(item.id, { is_similar: v })}
                        />
                        <Label htmlFor={`similar-${item.id}`}>É um produto similar ao pedido</Label>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}

          <div className="grid gap-3 rounded-lg border bg-card p-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="freight">Frete (R$)</Label>
              <Input
                id="freight"
                inputMode="decimal"
                value={freight}
                onChange={(e) => setFreight(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="payment-method">Forma de pagamento</Label>
              <select
                id="payment-method"
                className={selectClass}
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                {request.payment_methods.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="payment-terms">Condições de pagamento (opcional)</Label>
              <Input
                id="payment-terms"
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                placeholder="Ex.: 30/60 dias"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="delivery-days">Prazo de entrega (dias)</Label>
              <Input
                id="delivery-days"
                inputMode="numeric"
                value={deliveryDays}
                onChange={(e) => setDeliveryDays(e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="valid-until">Validade da proposta</Label>
              <Input
                id="valid-until"
                type="date"
                min={today}
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="notes">Observações (opcional)</Label>
              <Textarea
                id="notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary p-5">
          <p className="text-sm">
            Total da proposta: <strong className="text-lg">{formatBRL(total)}</strong>
          </p>
          {editable ? (
            <Button type="submit" disabled={submit.isPending}>
              {existing ? "Atualizar proposta" : "Enviar proposta"}
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  );
}

function ProposalApproval({ proposalId, requestId }: { proposalId: string; requestId: string }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: async (approve: boolean) => {
      const { error } = await supabase.rpc("decide_proposal_approval", {
        p_proposal_id: proposalId,
        p_approve: approve,
        p_note: note.trim(),
      });
      if (error) throw error;
      return approve;
    },
    onSuccess: async (approve) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["request", requestId] }),
        queryClient.invalidateQueries({ queryKey: ["company"] }),
      ]);
      setNote("");
      toast.success(
        approve ? "Proposta aprovada e enviada ao produtor." : "Proposta devolvida para ajuste.",
      );
    },
    onError: (error) =>
      toast.error(teamErrorMessage(error, "Não foi possível registrar a decisão.")),
  });
  function submit(approve: boolean) {
    const problem = approvalDecisionError(approve, note);
    if (problem) {
      toast.error(problem);
      return;
    }
    decide.mutate(approve);
  }
  return (
    <section className="border border-primary bg-accent/50 p-5" aria-labelledby="aprovar-proposta">
      <h2 id="aprovar-proposta" className="text-lg font-bold">
        Aprovação da gestão
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Confira os preços e as condições abaixo. O produtor só vê esta proposta depois de aprovada;
        ao recusar, ela volta para o responsável ajustar.
      </p>
      <div className="mt-4 space-y-1.5">
        <Label htmlFor="proposal-approval-note">Observação (obrigatória para recusar)</Label>
        <Textarea
          id="proposal-approval-note"
          rows={2}
          maxLength={APPROVAL_NOTE_LIMIT}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="button" disabled={decide.isPending} onClick={() => submit(true)}>
          Aprovar proposta
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={decide.isPending}
          onClick={() => submit(false)}
        >
          Recusar proposta
        </Button>
      </div>
    </section>
  );
}
