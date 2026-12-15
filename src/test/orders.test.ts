import { describe, expect, it } from "vitest";

import {
  aggregateReceivedStock,
  approvalDecisionError,
  awaitsApproval,
  orderSituationLabel,
  splitOrderQueues,
  splitProducerOrders,
  calculateOrderProgress,
  canRegisterReceipt,
  nextCompanyStatuses,
} from "@/lib/orders";

const item = { id: "cana", product_name: "dna Cana Nutri", quantity: 400, unit: "L" };

describe("order receiving", () => {
  it("keeps 250 L pending when 150 L of a 400 L item are received", () => {
    const result = calculateOrderProgress(
      [item],
      [{ id: "receipt-1", order_receipt_items: [{ order_item_id: "cana", quantity: 150 }] }],
    );
    expect(result.lines[0]).toMatchObject({ ordered: 400, received: 150, pending: 250 });
    expect(result.complete).toBe(false);
    expect(result.hasPending).toBe(true);
  });

  it("completes an item only after the remaining 250 L are received", () => {
    const result = calculateOrderProgress(
      [item],
      [
        { id: "receipt-1", order_receipt_items: [{ order_item_id: "cana", quantity: 150 }] },
        { id: "receipt-2", order_receipt_items: [{ order_item_id: "cana", quantity: 250 }] },
      ],
    );
    expect(result.lines[0]).toMatchObject({ received: 400, pending: 0 });
    expect(result.complete).toBe(true);
  });

  it("keeps the order incomplete while another product still has a balance", () => {
    const result = calculateOrderProgress(
      [item, { id: "g4", product_name: "dna G4", quantity: 200, unit: "L" }],
      [{ id: "receipt-1", order_receipt_items: [{ order_item_id: "cana", quantity: 400 }] }],
    );
    expect(result.complete).toBe(false);
    expect(result.lines[1]).toMatchObject({ received: 0, pending: 200 });
  });

  it("allows receiving only after shipping, pickup release or a partial receipt", () => {
    expect(canRegisterReceipt("confirmado")).toBe(false);
    expect(canRegisterReceipt("em_separacao")).toBe(false);
    expect(canRegisterReceipt("expedido")).toBe(true);
    expect(canRegisterReceipt("disponivel_retirada")).toBe(true);
    expect(canRegisterReceipt("entregue_parcial")).toBe(true);
    expect(canRegisterReceipt("entregue")).toBe(false);
  });

  it("uses pickup release instead of shipping for pickup orders", () => {
    expect(nextCompanyStatuses("em_separacao", "retirada")).toEqual(["disponivel_retirada"]);
    expect(nextCompanyStatuses("em_separacao", "propriedade")).toEqual(["expedido"]);
    expect(nextCompanyStatuses("entregue_parcial", "retirada")).toEqual([
      "em_separacao",
      "disponivel_retirada",
    ]);
  });
});

describe("received stock", () => {
  it("adds only actual receipts and combines orders of the same product and unit", () => {
    const stock = aggregateReceivedStock([
      {
        order_items: [
          { ...item, order_receipt_items: [{ quantity: 150 }, { quantity: 250 }] },
          {
            id: "g4",
            product_name: "dna G4",
            quantity: 200,
            unit: "L",
            order_receipt_items: [{ quantity: 20 }],
          },
        ],
      },
      {
        order_items: [{ ...item, id: "cana-2", order_receipt_items: [{ quantity: 100 }] }],
      },
    ]);
    expect(stock).toEqual([
      { product_name: "dna Cana Nutri", unit: "L", quantity: 500 },
      { product_name: "dna G4", unit: "L", quantity: 20 },
    ]);
  });

  it("does not create stock for an accepted item without a receipt", () => {
    expect(
      aggregateReceivedStock([{ order_items: [{ ...item, order_receipt_items: [] }] }]),
    ).toEqual([]);
  });
});

describe("aprovação da gestão e fila da logística", () => {
  const order = (
    id: string,
    status: Parameters<typeof canRegisterReceipt>[0],
    approval_status: string,
    desired_date: string | null = null,
    created_at = "2026-12-01T10:00:00Z",
  ) => ({ id, status, approval_status, desired_date, created_at });

  it("pedido pendente de aprovação não entra na fila da logística", () => {
    const queues = splitOrderQueues([
      order("pendente", "confirmado", "pendente"),
      order("aprovado", "confirmado", "aprovado"),
      order("livre", "confirmado", "nao_exigida"),
    ]);
    expect(queues.approval.map((item) => item.id)).toEqual(["pendente"]);
    expect(queues.logistics.map((item) => item.id).sort()).toEqual(["aprovado", "livre"]);
    expect(awaitsApproval(order("x", "confirmado", "pendente"))).toBe(true);
    expect(awaitsApproval(order("x", "confirmado", "aprovado"))).toBe(false);
  });

  it("a fila da logística segue a data desejada mais próxima; sem data fica por último", () => {
    const queues = splitOrderQueues([
      order("sem-data", "confirmado", "nao_exigida", null),
      order("dia-20", "em_separacao", "aprovado", "2026-12-20"),
      order("dia-12", "entregue_parcial", "nao_exigida", "2026-12-12"),
      order("enviado", "expedido", "aprovado", "2026-12-05"),
      order("recebido", "entregue", "aprovado", "2026-12-01"),
    ]);
    expect(queues.logistics.map((item) => item.id)).toEqual(["dia-12", "dia-20", "sem-data"]);
    expect(queues.sent.map((item) => item.id)).toEqual(["enviado"]);
    expect(queues.closed.map((item) => item.id)).toEqual(["recebido"]);
  });

  it("recusar exige motivo; aprovar aceita observação vazia de até 500 caracteres", () => {
    expect(approvalDecisionError(true, "")).toBeNull();
    expect(approvalDecisionError(false, "  ")).toBe("Informe o motivo da recusa.");
    expect(approvalDecisionError(false, "Sem limite de crédito")).toBeNull();
    expect(approvalDecisionError(true, "a".repeat(501))).not.toBeNull();
  });

  it("mostra a situação da aprovação no lugar do andamento", () => {
    expect(orderSituationLabel(order("x", "confirmado", "pendente"))).toBe(
      "Aguardando aprovação da gestão",
    );
    expect(orderSituationLabel(order("x", "cancelado", "recusado"))).toBe("Recusado pela gestão");
    expect(orderSituationLabel(order("x", "confirmado", "aprovado"))).toBe("Pedido confirmado");
  });
});

describe("pedidos do produtor por situação", () => {
  it("cada pedido aparece em uma única lista", () => {
    const split = splitProducerOrders(
      (
        [
          "confirmado",
          "em_separacao",
          "expedido",
          "entregue_parcial",
          "entregue",
          "cancelado",
        ] as const
      ).map((status) => ({ status })),
    );
    expect(split.preparing.map((o) => o.status)).toEqual(["confirmado", "em_separacao"]);
    expect(split.receiving.map((o) => o.status)).toEqual(["expedido", "entregue_parcial"]);
    expect(split.received.map((o) => o.status)).toEqual(["entregue"]);
    expect(split.cancelled.map((o) => o.status)).toEqual(["cancelado"]);
  });
});
