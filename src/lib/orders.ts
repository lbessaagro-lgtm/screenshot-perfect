import type { Database } from "@/integrations/supabase/types";

export type OrderStatus = Database["public"]["Enums"]["order_status"];

export type OrderItemLike = {
  id: string;
  product_name: string;
  quantity: number | string;
  unit: string;
};

export type ReceiptItemLike = {
  order_item_id: string;
  quantity: number | string;
};

export type ReceiptLike = {
  id: string;
  order_receipt_items: ReceiptItemLike[];
};

export type OrderWithReceiptItems = {
  order_items: Array<OrderItemLike & { order_receipt_items: Array<{ quantity: number | string }> }>;
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  confirmado: "Pedido confirmado",
  em_separacao: "Em separação",
  expedido: "Expedido pela revenda",
  disponivel_retirada: "Disponível para retirada",
  entregue_parcial: "Recebimento parcial",
  entregue: "Recebimento concluído",
  cancelado: "Cancelado",
};

export type ApprovalStatus = "nao_exigida" | "pendente" | "aprovado" | "recusado";
export const APPROVAL_NOTE_LIMIT = 500;

export type QueueOrder = {
  status: OrderStatus;
  approval_status: string;
  desired_date: string | null;
  created_at: string;
};

/** An accepted order stays out of logistics until management decides on it. */
export function awaitsApproval(order: Pick<QueueOrder, "status" | "approval_status">) {
  return order.status === "confirmado" && order.approval_status === "pendente";
}

/** What the page shows as the order's situation, approval included. */
export function orderSituationLabel(order: Pick<QueueOrder, "status" | "approval_status">) {
  if (awaitsApproval(order)) return "Aguardando aprovação da gestão";
  if (order.status === "cancelado" && order.approval_status === "recusado")
    return "Recusado pela gestão";
  return ORDER_STATUS_LABELS[order.status];
}

/** Refusing needs a reason; approving may carry an optional note. Returns the error, if any. */
export function approvalDecisionError(approve: boolean, note: string) {
  const text = note.trim();
  if (text.length > APPROVAL_NOTE_LIMIT) return "A observação deve ter até 500 caracteres.";
  if (!approve && !text) return "Informe o motivo da recusa.";
  return null;
}

/**
 * Approval: pending decisions, oldest first. Logistics: released orders still to separate or
 * with a balance to send, earliest desired date first. Sent: waiting for the producer's receipt.
 */
export function splitOrderQueues<T extends QueueOrder>(orders: readonly T[]) {
  const created = (order: T) => order.created_at;
  const approval = orders
    .filter(awaitsApproval)
    .sort((a, b) => created(a).localeCompare(created(b)));
  const logistics = orders
    .filter(
      (order) =>
        !awaitsApproval(order) &&
        (order.status === "confirmado" ||
          order.status === "em_separacao" ||
          order.status === "entregue_parcial"),
    )
    .sort(
      (a, b) =>
        (a.desired_date ?? "9999").localeCompare(b.desired_date ?? "9999") ||
        created(a).localeCompare(created(b)),
    );
  const sent = orders
    .filter((order) => order.status === "expedido" || order.status === "disponivel_retirada")
    .sort((a, b) => created(a).localeCompare(created(b)));
  const closed = orders
    .filter((order) => order.status === "entregue" || order.status === "cancelado")
    .sort((a, b) => created(b).localeCompare(created(a)));
  return { approval, logistics, sent, closed };
}

export function canRegisterReceipt(status: OrderStatus) {
  return status === "expedido" || status === "disponivel_retirada" || status === "entregue_parcial";
}

export function nextCompanyStatuses(
  status: OrderStatus,
  deliveryType: Database["public"]["Enums"]["delivery_type"],
) {
  const handoff: OrderStatus = deliveryType === "retirada" ? "disponivel_retirada" : "expedido";
  if (status === "confirmado") return ["em_separacao" as OrderStatus];
  if (status === "em_separacao") return [handoff];
  if (status === "entregue_parcial") return ["em_separacao" as OrderStatus, handoff];
  return [];
}

function rounded(value: number) {
  return Math.round(value * 1000) / 1000;
}

/** Calculates received and pending quantities for every accepted item. */
export function calculateOrderProgress(items: OrderItemLike[], receipts: ReceiptLike[]) {
  const receivedByItem = new Map<string, number>();
  for (const receipt of receipts) {
    for (const item of receipt.order_receipt_items) {
      receivedByItem.set(
        item.order_item_id,
        rounded((receivedByItem.get(item.order_item_id) ?? 0) + Number(item.quantity)),
      );
    }
  }

  const lines = items.map((item) => {
    const ordered = Number(item.quantity);
    const received = receivedByItem.get(item.id) ?? 0;
    return {
      ...item,
      ordered,
      received,
      pending: rounded(Math.max(ordered - received, 0)),
    };
  });

  return {
    lines,
    complete: lines.length > 0 && lines.every((line) => line.pending === 0),
    hasPending: lines.some((line) => line.pending > 0),
  };
}

/** Stock is only increased by quantities the producer actually registered as received. */
export function aggregateReceivedStock(orders: OrderWithReceiptItems[]) {
  const totals = new Map<string, { product_name: string; unit: string; quantity: number }>();
  for (const order of orders) {
    for (const item of order.order_items) {
      const key = `${item.product_name}\u0000${item.unit}`;
      const current = totals.get(key) ?? {
        product_name: item.product_name,
        unit: item.unit,
        quantity: 0,
      };
      current.quantity = rounded(
        current.quantity +
          item.order_receipt_items.reduce((sum, received) => sum + Number(received.quantity), 0),
      );
      totals.set(key, current);
    }
  }
  return [...totals.values()]
    .filter((item) => item.quantity > 0)
    .sort((a, b) => a.product_name.localeCompare(b.product_name));
}

/**
 * Producer's view of the orders, one situation per list: still with the reseller, on the way
 * or with a balance to receive, fully received, and cancelled.
 */
export function splitProducerOrders<T extends Pick<QueueOrder, "status">>(orders: readonly T[]) {
  return {
    preparing: orders.filter(
      (order) => order.status === "confirmado" || order.status === "em_separacao",
    ),
    receiving: orders.filter((order) => canRegisterReceipt(order.status)),
    received: orders.filter((order) => order.status === "entregue"),
    cancelled: orders.filter((order) => order.status === "cancelado"),
  };
}
