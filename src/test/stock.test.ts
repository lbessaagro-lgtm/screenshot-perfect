import { describe, expect, it } from "vitest";

import { buildStock, parseStockQuantity, stockMovementError } from "@/lib/stock";

const order = {
  id: "o1",
  companies: { name: "Revenda A" },
  order_items: [{ id: "i1", product_name: "Herbicida X", unit: "L" }],
  order_receipts: [
    {
      id: "r1",
      received_at: "2026-12-10T12:00:00Z",
      order_receipt_items: [{ order_item_id: "i1", quantity: 150 }],
    },
  ],
};
const move = (kind: string, quantity: number, product = "Herbicida X") => ({
  id: `${kind}-${quantity}`,
  kind,
  product_name: product,
  unit: "L",
  quantity,
  occurred_on: "2026-12-12",
  property_name: null,
  note: null,
  created_at: "2026-12-12T10:00:00Z",
});
const input = {
  kind: "saida" as const,
  product: "Herbicida X",
  unit: "L",
  quantity: "40",
  date: "2026-12-12",
  note: "",
};

describe("controle de estoque do produtor", () => {
  it("saldo = recebido em pedidos + entradas manuais − saídas", () => {
    const { balances } = buildStock([order], [move("entrada", 20), move("saida", 40)]);
    expect(balances).toEqual([
      expect.objectContaining({ received: 150, manual: 20, out: 40, balance: 130 }),
    ]);
  });
  it("produto que zerou continua na lista com saldo zero", () => {
    const { balances } = buildStock([order], [move("saida", 150)]);
    expect(balances[0]?.balance).toBe(0);
  });
  it("separa entradas (pedido e manual) das saídas", () => {
    const stock = buildStock([order], [move("entrada", 20), move("saida", 40)]);
    expect(stock.entries.map((entry) => entry.origin)).toEqual(["manual", "pedido"]);
    expect(stock.entries[1]?.supplier).toBe("Revenda A");
    expect(stock.exits).toHaveLength(1);
  });
  it("a saída não pode ser maior que o saldo", () => {
    expect(stockMovementError({ ...input, quantity: "130,5" }, 130, "2026-12-15")).toBe(
      "A saída é maior que o saldo em estoque.",
    );
    expect(stockMovementError({ ...input, quantity: "130" }, 130, "2026-12-15")).toBeNull();
  });
  it("a entrada manual não depende do saldo", () => {
    expect(stockMovementError({ ...input, kind: "entrada" }, 0, "2026-12-15")).toBeNull();
  });
  it("recusa quantidade zero e data futura", () => {
    expect(stockMovementError({ ...input, quantity: "0" }, 130, "2026-12-15")).toBe(
      "Informe uma quantidade maior que zero.",
    );
    expect(stockMovementError({ ...input, date: "2026-12-16" }, 130, "2026-12-15")).toBe(
      "A data não pode ser futura.",
    );
    expect(parseStockQuantity("12,5")).toBe(12.5);
    expect(parseStockQuantity("abc")).toBeNull();
  });
});
