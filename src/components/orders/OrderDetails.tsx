import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, CircleCheck, PackageCheck, Truck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { selectClass } from "@/components/fields";
import { StatusTag, Trail } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, formatDate, formatDateTime, formatQty } from "@/lib/format";
import {
  APPROVAL_NOTE_LIMIT,
  ORDER_STATUS_LABELS,
  approvalDecisionError,
  awaitsApproval,
  calculateOrderProgress,
  canRegisterReceipt,
  orderSituationLabel,
  nextCompanyStatuses,
  type OrderStatus,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

type Row<K extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][K]["Row"];

export type OrderDetail = Row<"orders"> & {
  companies: { id: string; name: string } | null;
  quote_requests: { producer_name: string } | null;
  order_items: Array<Row<"order_items">>;
  order_status_history: Array<Row<"order_status_history">>;
  order_receipts: Array<
    Row<"order_receipts"> & { order_receipt_items: Array<Row<"order_receipt_items">> }
  >;
};

type Progress = ReturnType<typeof calculateOrderProgress>;

const numberValue = (value: string) => Number(value.replace(",", "."));

export function OrderDetails({
  order,
  audience,
  canManage = false,
  canApprove = false,
}: {
  order: OrderDetail;
  audience: "produtor" | "empresa";
  canManage?: boolean;
  canApprove?: boolean;
}) {
  const pendingApproval = awaitsApproval(order);
  const progress = calculateOrderProgress(order.order_items, order.order_receipts);
  const history = [...order.order_status_history].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  const receipts = [...order.order_receipts].sort((a, b) =>
    b.received_at.localeCompare(a.received_at),
  );
  const companyName = order.companies?.name ?? "Revenda";
  const requestTo = audience === "produtor" ? "/produtor/cotacao/$id" : "/empresa/cotacao/$id";
  const totalReceived = progress.lines.reduce((sum, line) => sum + line.received, 0);

  return (
    <div className="space-y-4">
      <div>
        <Trail
          trail={
            audience === "produtor"
              ? [
                  { label: "Compras", to: "/produtor" },
                  { label: "Pedidos", to: "/produtor/pedidos" },
                  { label: "Pedido" },
                ]
              : [
                  { label: "Operação" },
                  { label: "Pedidos e logística", to: "/empresa/pedidos" },
                  { label: "Pedido" },
                ]
          }
        />
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              Pedido {order.id.slice(0, 8).toUpperCase()}
            </p>
            <h1 className="mt-1 text-2xl font-semibold">
              {audience === "produtor"
                ? companyName
                : order.quote_requests?.producer_name || "Pedido do produtor"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Confirmado em {formatDateTime(order.created_at)}
            </p>
          </div>
          <StatusTag>{orderSituationLabel(order)}</StatusTag>
        </div>
      </div>

      {order.status !== "cancelado" ? (
        <OrderProgress status={order.status} deliveryType={order.delivery_type} />
      ) : null}

      <section
        className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-4"
        aria-label="Resumo do pedido"
      >
        {[
          ["Total", formatBRL(Number(order.total))],
          ["Pagamento", order.payment_method],
          ["Data desejada", formatDate(order.desired_date)],
          ["Como receber", DELIVERY_LABELS[order.delivery_type]],
        ].map(([label, value]) => (
          <div key={label} className="bg-card p-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-semibold">{value}</dd>
          </div>
        ))}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border bg-card p-5">
          <h2 className="text-base font-semibold">Destino registrado no pedido</h2>
          <p className="mt-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              {DELIVERY_LABELS[order.delivery_type]}
            </span>
            {order.delivery_name ? (
              <>
                <br />
                {order.delivery_name}
              </>
            ) : null}
            {order.delivery_address ? (
              <>
                <br />
                {order.delivery_address}
              </>
            ) : null}
            {order.delivery_reference ? (
              <>
                <br />
                Referência: {order.delivery_reference}
              </>
            ) : null}
            <br />
            {order.city}/{order.state}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-5">
          <h2 className="text-base font-semibold">Condições preservadas</h2>
          <p className="mt-3 text-sm text-muted-foreground">
            Os produtos, preços, pagamento e destino abaixo são os mesmos da proposta aceita.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to={requestTo} params={{ id: order.request_id }}>
              Ver cotação e proposta
            </Link>
          </Button>
        </div>
      </section>

      {pendingApproval && audience === "empresa" && canApprove ? (
        <ApprovalForm order={order} />
      ) : null}
      {pendingApproval && !(audience === "empresa" && canApprove) ? (
        <p className="rounded-xl border bg-secondary p-4 text-sm text-secondary-foreground">
          {audience === "produtor"
            ? "A revenda está conferindo o pedido. Assim que a gestão aprovar, ele segue para a separação."
            : "Este pedido aguarda a aprovação da gestão antes de seguir para a logística."}
        </p>
      ) : null}
      {order.approval_status === "aprovado" && order.approval_decided_at ? (
        <p className="text-sm text-muted-foreground">
          Aprovado pela gestão em {formatDateTime(order.approval_decided_at)}.
        </p>
      ) : null}
      {order.approval_status === "recusado" ? (
        <p className="rounded-xl border border-destructive p-4 text-sm">
          <strong>Pedido recusado pela gestão da revenda.</strong>
          {order.approval_note ? ` Motivo: ${order.approval_note}` : ""}
        </p>
      ) : null}

      {audience === "empresa" && canManage && !pendingApproval ? (
        <CompanyStatusForm key={`${order.id}-${order.status}`} order={order} />
      ) : null}

      <section aria-labelledby="itens-pedido">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="itens-pedido" className="text-lg font-semibold">
              Produtos e saldo
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              O saldo diminui somente quando o produtor registra o recebimento.
            </p>
          </div>
          {progress.hasPending ? (
            <p className="text-sm font-semibold text-warning-foreground">
              Há produtos com saldo pendente
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-sm font-semibold text-primary">
              <CircleCheck className="size-4" /> Tudo recebido
            </p>
          )}
        </div>
        <div className="mt-4 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead>
              <tr className="border-b bg-secondary text-left">
                <th scope="col" className="p-4 font-semibold">
                  Produto aceito
                </th>
                <th scope="col" className="p-4 text-right font-semibold">
                  Pedido
                </th>
                <th scope="col" className="p-4 text-right font-semibold">
                  Recebido
                </th>
                <th scope="col" className="p-4 text-right font-semibold">
                  Saldo
                </th>
                <th scope="col" className="p-4 text-right font-semibold">
                  Preço unitário
                </th>
              </tr>
            </thead>
            <tbody>
              {progress.lines.map((line) => {
                const item = order.order_items.find((candidate) => candidate.id === line.id);
                return (
                  <tr key={line.id} className="border-b last:border-0">
                    <th scope="row" className="p-4 text-left">
                      <span className="block font-semibold">{line.product_name}</span>
                      <span className="block font-normal text-muted-foreground">
                        {[item?.brand, item?.package].filter(Boolean).join(" · ") ||
                          "Sem marca ou embalagem informada"}
                      </span>
                      {item?.is_similar ? (
                        <span className="mt-1 inline-block bg-warning px-1.5 py-0.5 text-xs text-warning-foreground">
                          Similar ao produto pedido
                        </span>
                      ) : null}
                    </th>
                    <td className="p-4 text-right">
                      {formatQty(line.ordered)} {line.unit}
                    </td>
                    <td className="p-4 text-right">
                      {formatQty(line.received)} {line.unit}
                    </td>
                    <td
                      className={cn(
                        "p-4 text-right font-semibold",
                        line.pending > 0 && "text-warning-foreground",
                      )}
                    >
                      {formatQty(line.pending)} {line.unit}
                    </td>
                    <td className="p-4 text-right">{formatBRL(Number(item?.unit_price ?? 0))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {audience === "produtor" && canRegisterReceipt(order.status) && progress.hasPending ? (
        <ReceiptForm
          key={`${order.id}-${order.status}-${totalReceived}`}
          order={order}
          progress={progress}
        />
      ) : null}

      {audience === "produtor" &&
      !pendingApproval &&
      (order.status === "confirmado" || order.status === "em_separacao") ? (
        <p className="rounded-xl border bg-secondary p-4 text-sm text-secondary-foreground">
          Quando a revenda informar o envio ou liberar a retirada, você poderá registrar aqui as
          quantidades recebidas.
        </p>
      ) : null}

      {receipts.length > 0 ? (
        <section aria-labelledby="recebimentos">
          <h2 id="recebimentos" className="flex items-center gap-2 text-lg font-semibold">
            <PackageCheck className="size-5 text-primary" aria-hidden="true" /> Recebimentos
            registrados
          </h2>
          <ul className="mt-4 space-y-3">
            {receipts.map((receipt) => (
              <li key={receipt.id} className="rounded-xl border bg-card p-5">
                <p className="font-semibold">{formatDateTime(receipt.received_at)}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {receipt.order_receipt_items.map((received) => {
                    const item = order.order_items.find(
                      (candidate) => candidate.id === received.order_item_id,
                    );
                    return (
                      <li key={received.id}>
                        {item?.product_name ?? "Produto"}:{" "}
                        <strong>
                          {formatQty(Number(received.quantity))} {item?.unit ?? ""}
                        </strong>
                      </li>
                    );
                  })}
                </ul>
                {receipt.note ? (
                  <p className="mt-2 text-sm text-muted-foreground">Observação: {receipt.note}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="historico-pedido">
        <h2 id="historico-pedido" className="text-lg font-semibold">
          Histórico do pedido
        </h2>
        <ol className="mt-4 border-l pl-5">
          {history.map((event) => (
            <li key={event.id} className="relative pb-5 last:pb-0">
              <span
                className="absolute top-1 -left-[27px] size-3 border-2 border-background bg-primary"
                aria-hidden="true"
              />
              <p className="font-semibold">{ORDER_STATUS_LABELS[event.status]}</p>
              <p className="text-sm text-muted-foreground">{formatDateTime(event.created_at)}</p>
              {event.note ? <p className="mt-1 text-sm">{event.note}</p> : null}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function OrderProgress({
  status,
  deliveryType,
}: {
  status: OrderStatus;
  deliveryType: Row<"orders">["delivery_type"];
}) {
  const handoff = deliveryType === "retirada" ? "disponivel_retirada" : "expedido";
  const steps: Array<{ status: OrderStatus; label: string }> = [
    { status: "confirmado", label: "Confirmado" },
    { status: "em_separacao", label: "Em separação" },
    { status: handoff, label: deliveryType === "retirada" ? "Pronto para retirar" : "Expedido" },
    { status: "entregue", label: "Recebido" },
  ];
  const current =
    status === "confirmado" ? 0 : status === "em_separacao" ? 1 : status === "entregue" ? 3 : 2;

  return (
    <ol className="rounded-xl grid grid-cols-4 border bg-card" aria-label="Andamento do pedido">
      {steps.map((step, index) => {
        const reached = index <= current;
        return (
          <li
            key={step.status}
            className="relative flex min-w-0 flex-col items-center gap-2 px-1 py-4 text-center sm:px-3"
          >
            {index > 0 ? (
              <span
                className={cn(
                  "absolute top-[27px] right-1/2 h-0.5 w-full",
                  index <= current ? "bg-primary" : "bg-border",
                )}
                aria-hidden="true"
              />
            ) : null}
            <span
              className={cn(
                "relative z-10 flex size-7 items-center justify-center border text-xs font-semibold",
                reached
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground",
              )}
            >
              {index < current || (status === "entregue" && index === 3) ? (
                <Check className="size-4" aria-hidden="true" />
              ) : (
                index + 1
              )}
            </span>
            <span
              className={cn(
                "relative z-10 bg-card px-1 text-[11px] font-medium sm:text-sm",
                reached ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ApprovalForm({ order }: { order: OrderDetail }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: async (approve: boolean) => {
      const { error } = await supabase.rpc("decide_order_approval", {
        p_order_id: order.id,
        p_approve: approve,
        p_note: note.trim(),
      });
      if (error) throw error;
      return approve;
    },
    onSuccess: async (approve) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["order", order.id] }),
        queryClient.invalidateQueries({ queryKey: ["company", order.company_id] }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["stock"] }),
      ]);
      toast.success(
        approve ? "Pedido aprovado e enviado para a logística." : "Pedido recusado e cancelado.",
      );
    },
    onError: (error) =>
      toast.error(
        error &&
          typeof error === "object" &&
          "message" in error &&
          typeof error.message === "string"
          ? error.message
          : "Não foi possível registrar a decisão.",
      ),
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
    <section
      className="rounded-xl border border-primary bg-accent/50 p-5"
      aria-labelledby="aprovar-pedido"
    >
      <h2 id="aprovar-pedido" className="text-lg font-semibold">
        Aprovação da gestão
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Ao aprovar, o pedido entra na fila da logística. Ao recusar, ele é cancelado e o produtor vê
        o motivo.
      </p>
      <div className="mt-4 space-y-1.5">
        <Label htmlFor="approval-note">Observação (obrigatória para recusar)</Label>
        <Textarea
          id="approval-note"
          rows={2}
          maxLength={APPROVAL_NOTE_LIMIT}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="button" disabled={decide.isPending} onClick={() => submit(true)}>
          <Check aria-hidden="true" /> Aprovar pedido
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={decide.isPending}
          onClick={() => submit(false)}
        >
          Recusar pedido
        </Button>
      </div>
    </section>
  );
}

function CompanyStatusForm({ order }: { order: OrderDetail }) {
  const queryClient = useQueryClient();
  const options = nextCompanyStatuses(order.status, order.delivery_type);
  const [status, setStatus] = useState<OrderStatus>(options[0] ?? "em_separacao");
  const [note, setNote] = useState("");

  const update = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("update_order_status", {
        p_order_id: order.id,
        p_status: status,
        p_note: note.trim(),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["order", order.id] }),
        queryClient.invalidateQueries({ queryKey: ["company", order.company_id] }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["stock"] }),
      ]);
      setNote("");
      toast.success("Andamento atualizado para o produtor.");
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar o pedido."),
  });

  if (options.length === 0) return null;
  return (
    <form
      className="rounded-xl border bg-secondary p-5"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate();
      }}
    >
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Truck className="size-5 text-primary" /> Atualizar andamento
      </h2>
      <div className="mt-4 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <div className="space-y-1.5">
          <Label htmlFor="order-next-status">Novo andamento</Label>
          <select
            id="order-next-status"
            className={selectClass}
            value={status}
            onChange={(event) => setStatus(event.target.value as OrderStatus)}
          >
            {options.map((option) => (
              <option key={option} value={option}>
                {ORDER_STATUS_LABELS[option]}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="order-status-note">Observação (opcional)</Label>
          <Input
            id="order-status-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ex.: previsão do transporte"
          />
        </div>
        <Button type="submit" disabled={update.isPending}>
          {update.isPending ? "Salvando…" : "Atualizar pedido"}
        </Button>
      </div>
    </form>
  );
}

function ReceiptForm({ order, progress }: { order: OrderDetail; progress: Progress }) {
  const queryClient = useQueryClient();
  const pending = progress.lines.filter((line) => line.pending > 0);
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(pending.map((line) => [line.id, String(line.pending)])),
  );
  const [note, setNote] = useState("");

  const receive = useMutation({
    mutationFn: async () => {
      const items = pending.flatMap((line) => {
        const quantity = numberValue(quantities[line.id] ?? "0");
        return quantity > 0 ? [{ order_item_id: line.id, quantity }] : [];
      });
      const { error } = await supabase.rpc("register_order_receipt", {
        p_order_id: order.id,
        p_items: items,
        p_note: note.trim(),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["order", order.id] }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["stock"] }),
        queryClient.invalidateQueries({ queryKey: ["requests"] }),
      ]);
      setNote("");
      toast.success("Recebimento registrado e estoque atualizado.");
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : "Não foi possível registrar o recebimento.",
      ),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const quantitiesToSave = pending.map((line) => numberValue(quantities[line.id] ?? "0"));
    if (!quantitiesToSave.some((quantity) => quantity > 0)) {
      toast.error("Informe a quantidade recebida de ao menos um produto.");
      return;
    }
    if (
      pending.some((line, index) => {
        const quantity = quantitiesToSave[index] ?? 0;
        return quantity < 0 || quantity > line.pending;
      })
    ) {
      toast.error("A quantidade recebida não pode ser maior que o saldo pendente.");
      return;
    }
    receive.mutate();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-primary bg-accent/50 p-5"
      aria-labelledby="registrar-recebimento"
    >
      <h2 id="registrar-recebimento" className="text-lg font-semibold">
        Registrar o que você recebeu
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Para uma entrega parcial, informe somente as quantidades que chegaram. O restante continuará
        como saldo.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {pending.map((line) => (
          <div key={line.id} className="space-y-1.5 bg-background p-4">
            <Label htmlFor={`received-${line.id}`}>{line.product_name}</Label>
            <p className="text-xs text-muted-foreground">
              Saldo: {formatQty(line.pending)} {line.unit}
            </p>
            <div className="flex items-center gap-2">
              <Input
                id={`received-${line.id}`}
                type="number"
                min="0"
                max={line.pending}
                step="0.001"
                value={quantities[line.id] ?? ""}
                onChange={(event) =>
                  setQuantities((all) => ({ ...all, [line.id]: event.target.value }))
                }
              />
              <span className="w-10 text-sm text-muted-foreground">{line.unit}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 space-y-1.5">
        <Label htmlFor="receipt-note">Observação (opcional)</Label>
        <Textarea
          id="receipt-note"
          rows={2}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Ex.: avarias, conferência ou entrega parcial"
        />
      </div>
      <Button type="submit" className="mt-4" disabled={receive.isPending}>
        <PackageCheck aria-hidden="true" />{" "}
        {receive.isPending ? "Registrando…" : "Confirmar recebimento"}
      </Button>
    </form>
  );
}
