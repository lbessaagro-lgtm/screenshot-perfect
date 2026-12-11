// Comparison rules for proposals answering the same quote request.

import { roleAllows, type PermissionRow } from "@/lib/hierarchy";

export type RequestedItem = { id: string; quantity: number };

export type OfferedItem = {
  request_item_id: string;
  quantity_offered: number;
  unit_price: number;
  is_similar: boolean;
};

export type Offer = { id: string; freight: number; items: OfferedItem[] };

export type OfferSummary = {
  id: string;
  productsTotal: number;
  total: number;
  /** Requested items this offer left out entirely. */
  missingItemIds: string[];
  /** Requested items answered with less than the requested quantity. */
  partialItemIds: string[];
  /** Requested items answered with a similar product. */
  similarItemIds: string[];
  /** True only when every requested item is offered in full. */
  complete: boolean;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function summarizeOffer(requested: RequestedItem[], offer: Offer): OfferSummary {
  const byItem = new Map(offer.items.map((i) => [i.request_item_id, i]));
  const missingItemIds: string[] = [];
  const partialItemIds: string[] = [];
  const similarItemIds: string[] = [];
  let productsTotal = 0;

  for (const item of requested) {
    const offered = byItem.get(item.id);
    if (!offered) {
      missingItemIds.push(item.id);
      continue;
    }
    productsTotal += offered.quantity_offered * offered.unit_price;
    if (offered.quantity_offered < item.quantity) partialItemIds.push(item.id);
    if (offered.is_similar) similarItemIds.push(item.id);
  }

  productsTotal = round2(productsTotal);
  return {
    id: offer.id,
    productsTotal,
    total: round2(productsTotal + offer.freight),
    missingItemIds,
    partialItemIds,
    similarItemIds,
    complete: missingItemIds.length === 0 && partialItemIds.length === 0,
  };
}

export type Ranking = {
  summaries: OfferSummary[];
  /** Cheapest offer overall, even if it leaves items out. */
  lowestTotalId: string | null;
  /** Cheapest offer that covers the whole list in full. */
  lowestCompleteId: string | null;
};

export function rankOffers(requested: RequestedItem[], offers: Offer[]): Ranking {
  const summaries = offers.map((o) => summarizeOffer(requested, o));
  const cheapest = (list: OfferSummary[]) =>
    list.reduce<OfferSummary | null>((best, s) => (!best || s.total < best.total ? s : best), null);
  return {
    summaries,
    lowestTotalId: cheapest(summaries)?.id ?? null,
    lowestCompleteId: cheapest(summaries.filter((s) => s.complete))?.id ?? null,
  };
}

// ---- Price autonomy and management approval ----

export type AutonomyLink = { role: string; price_autonomy: boolean };

/** Whoever approves proposals never needs approval; the others follow the choice made for them. */
export function alwaysHasPriceAutonomy(permissions: readonly PermissionRow[], role: string) {
  return roleAllows(permissions, role, "aprovacoes");
}

/** A person sends prices straight to the producer when any of their links has autonomy. */
export function hasPriceAutonomy(
  permissions: readonly PermissionRow[],
  links: readonly AutonomyLink[],
) {
  return links.some(
    (link) => link.price_autonomy || alwaysHasPriceAutonomy(permissions, link.role),
  );
}

/** The producer sees a proposal only when it needed no approval or management approved it. */
export function proposalReleased(approvalStatus: string) {
  return approvalStatus === "nao_exigida" || approvalStatus === "aprovada";
}

export function proposalApprovalLabel(approvalStatus: string) {
  if (approvalStatus === "pendente") return "Proposta aguardando aprovação";
  if (approvalStatus === "recusada") return "Proposta recusada pela gestão";
  return "Proposta enviada";
}
