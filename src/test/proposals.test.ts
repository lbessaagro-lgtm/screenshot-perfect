import { describe, expect, it } from "vitest";

import { rankOffers, summarizeOffer } from "@/lib/proposals";

const requested = [
  { id: "glifosato", quantity: 200 },
  { id: "ureia", quantity: 10 },
];

describe("proposal comparison", () => {
  it("adds freight to the products total", () => {
    const s = summarizeOffer(requested, {
      id: "a",
      freight: 350,
      items: [
        {
          request_item_id: "glifosato",
          quantity_offered: 200,
          unit_price: 32.5,
          is_similar: false,
        },
        { request_item_id: "ureia", quantity_offered: 10, unit_price: 3100, is_similar: false },
      ],
    });
    expect(s.productsTotal).toBe(37500);
    expect(s.total).toBe(37850);
    expect(s.complete).toBe(true);
  });

  it("shows that the lowest total left an item out", () => {
    const ranking = rankOffers(requested, [
      {
        id: "cheap-but-incomplete",
        freight: 0,
        items: [
          {
            request_item_id: "glifosato",
            quantity_offered: 200,
            unit_price: 30,
            is_similar: false,
          },
        ],
      },
      {
        id: "full",
        freight: 500,
        items: [
          {
            request_item_id: "glifosato",
            quantity_offered: 200,
            unit_price: 33,
            is_similar: false,
          },
          { request_item_id: "ureia", quantity_offered: 10, unit_price: 3000, is_similar: false },
        ],
      },
    ]);
    expect(ranking.lowestTotalId).toBe("cheap-but-incomplete");
    expect(ranking.lowestCompleteId).toBe("full");
    const cheap = ranking.summaries.find((s) => s.id === "cheap-but-incomplete");
    expect(cheap?.missingItemIds).toEqual(["ureia"]);
    expect(cheap?.complete).toBe(false);
  });

  it("marks partial quantities and similar products", () => {
    const s = summarizeOffer(requested, {
      id: "b",
      freight: 0,
      items: [
        { request_item_id: "glifosato", quantity_offered: 120, unit_price: 30, is_similar: true },
        { request_item_id: "ureia", quantity_offered: 10, unit_price: 3000, is_similar: false },
      ],
    });
    expect(s.partialItemIds).toEqual(["glifosato"]);
    expect(s.similarItemIds).toEqual(["glifosato"]);
    expect(s.complete).toBe(false);
  });
});

import {
  alwaysHasPriceAutonomy,
  hasPriceAutonomy,
  proposalApprovalLabel,
  proposalReleased,
} from "@/lib/proposals";

describe("autonomia de preços", () => {
  it("quem tem autonomia envia direto; quem não tem precisa de aprovação", () => {
    expect(hasPriceAutonomy([], [{ role: "representante", price_autonomy: true }])).toBe(true);
    expect(hasPriceAutonomy([], [{ role: "representante", price_autonomy: false }])).toBe(false);
  });

  it("administrador e quem aprova propostas sempre têm autonomia", () => {
    expect(hasPriceAutonomy([], [{ role: "administrador", price_autonomy: false }])).toBe(true);
    expect(hasPriceAutonomy([], [{ role: "gestor", price_autonomy: false }])).toBe(true);
    expect(alwaysHasPriceAutonomy([], "representante")).toBe(false);
    const semAprovacao = [{ role: "gestor", permission: "aprovacoes", allowed: false }];
    expect(hasPriceAutonomy(semAprovacao, [{ role: "gestor", price_autonomy: false }])).toBe(false);
  });

  it("o produtor só vê proposta sem exigência de aprovação ou já aprovada", () => {
    expect(proposalReleased("nao_exigida")).toBe(true);
    expect(proposalReleased("aprovada")).toBe(true);
    expect(proposalReleased("pendente")).toBe(false);
    expect(proposalReleased("recusada")).toBe(false);
    expect(proposalApprovalLabel("pendente")).toBe("Proposta aguardando aprovação");
    expect(proposalApprovalLabel("recusada")).toBe("Proposta recusada pela gestão");
  });
});
