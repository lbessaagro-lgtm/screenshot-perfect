import { describe, expect, it } from "vitest";

import {
  aggregateReceivedStock,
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
