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
