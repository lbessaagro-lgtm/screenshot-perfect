// Producer stock: what was received in orders plus manual entries, minus registered exits.

export const STOCK_NOTE_LIMIT = 300;

export type StockMovement = {
  id: string;
  kind: string;
  product_name: string;
  unit: string;
  quantity: number | string;
  occurred_on: string;
  property_name: string | null;
  note: string | null;
  created_at: string;
};

export type StockOrder = {
  id: string;
  companies: { name: string } | null;
  order_items: Array<{ id: string; product_name: string; unit: string }>;
  order_receipts: Array<{
    id: string;
    received_at: string;
    order_receipt_items: Array<{ order_item_id: string; quantity: number | string }>;
  }>;
};

export type StockBalance = {
  key: string;
  product_name: string;
  unit: string;
  /** Confirmed as received in WeFarm orders. */
  received: number;
  /** Entries the producer typed in. */
  manual: number;
  out: number;
  balance: number;
};

export type StockEntry = {
  id: string;
  /** ISO moment for order receipts, yyyy-mm-dd for manual entries. */
  at: string;
  origin: "pedido" | "manual";
  product_name: string;
  unit: string;
  quantity: number;
  supplier: string | null;
  orderId: string | null;
  note: string | null;
};

export type StockExit = {
  id: string;
  at: string;
  product_name: string;
  unit: string;
  quantity: number;
  property_name: string | null;
  note: string | null;
};

const rounded = (value: number) => Math.round(value * 1000) / 1000;
export const stockKey = (productName: string, unit: string) => `${productName}\u0000${unit}`;

/** Builds the balance per product and the lists of entries and exits, newest first. */
export function buildStock(orders: readonly StockOrder[], movements: readonly StockMovement[]) {
  const balances = new Map<string, StockBalance>();
  const entries: StockEntry[] = [];
  const exits: StockExit[] = [];
  const line = (productName: string, unit: string) => {
    const key = stockKey(productName, unit);
    let current = balances.get(key);
    if (!current) {
      current = {
        key,
        product_name: productName,
        unit,
        received: 0,
        manual: 0,
        out: 0,
        balance: 0,
      };
      balances.set(key, current);
    }
    return current;
  };

  for (const order of orders) {
    const items = new Map(order.order_items.map((item) => [item.id, item]));
    for (const receipt of order.order_receipts) {
      for (const received of receipt.order_receipt_items) {
        const item = items.get(received.order_item_id);
        const quantity = Number(received.quantity);
        if (!item || !(quantity > 0)) continue;
        const current = line(item.product_name, item.unit);
        current.received = rounded(current.received + quantity);
        entries.push({
          id: `${receipt.id}-${item.id}`,
          at: receipt.received_at,
          origin: "pedido",
          product_name: item.product_name,
          unit: item.unit,
          quantity,
          supplier: order.companies?.name ?? null,
          orderId: order.id,
          note: null,
        });
      }
    }
  }

  for (const movement of movements) {
    const quantity = Number(movement.quantity);
    const current = line(movement.product_name, movement.unit);
    if (movement.kind === "saida") {
      current.out = rounded(current.out + quantity);
      exits.push({
        id: movement.id,
        at: movement.occurred_on,
        product_name: movement.product_name,
        unit: movement.unit,
        quantity,
        property_name: movement.property_name,
        note: movement.note,
      });
    } else {
      current.manual = rounded(current.manual + quantity);
      entries.push({
        id: movement.id,
        at: movement.occurred_on,
        origin: "manual",
        product_name: movement.product_name,
        unit: movement.unit,
        quantity,
        supplier: null,
        orderId: null,
        note: movement.note,
      });
    }
  }

  for (const current of balances.values()) {
    current.balance = rounded(current.received + current.manual - current.out);
  }
  const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
  return {
    balances: [...balances.values()].sort((a, b) =>
      a.product_name.localeCompare(b.product_name, "pt-BR"),
    ),
    entries: entries.sort(newest),
    exits: exits.sort(newest),
  };
}

/** Accepts "12,5" or "12.5"; null when it is not a positive amount. */
export function parseStockQuantity(text: string) {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(value) && value > 0 ? rounded(value) : null;
}

export type StockMovementInput = {
  kind: "entrada" | "saida";
  product: string;
  unit: string;
  quantity: string;
  date: string;
  note: string;
};

/** Same rules the database applies; `balance` is the current balance of the chosen product. */
export function stockMovementError(input: StockMovementInput, balance: number, today: string) {
  if (!input.product.trim()) return "Escolha o produto.";
  if (!input.unit.trim()) return "Informe a unidade.";
  const quantity = parseStockQuantity(input.quantity);
  if (quantity === null) return "Informe uma quantidade maior que zero.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return "Informe a data.";
  if (input.date > today) return "A data não pode ser futura.";
  if (input.note.trim().length > STOCK_NOTE_LIMIT)
    return "A observação deve ter até 300 caracteres.";
  if (input.kind === "saida" && quantity > balance)
    return "A saída é maior que o saldo em estoque.";
  return null;
}
