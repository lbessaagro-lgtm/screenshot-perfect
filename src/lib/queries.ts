import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("Sessão encerrada. Entre novamente.");
  return id;
}

export const catalogQuery = queryOptions({
  queryKey: ["catalog"],
  staleTime: 10 * 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.from("catalog_products").select("*").order("name");
    if (error) throw error;
    return data;
  },
});

export const propertiesQuery = queryOptions({
  queryKey: ["properties"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("properties")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});

export const favoritesQuery = queryOptions({
  queryKey: ["favorites"],
  queryFn: async () => {
    const { data, error } = await supabase.from("favorite_companies").select("company_id");
    if (error) throw error;
    return data.map((f) => f.company_id);
  },
});

/** Service areas (with their company) for one state; city matching happens in the caller. */
export const suppliersForStateQuery = (uf: string) =>
  queryOptions({
    queryKey: ["suppliers", uf],
    enabled: uf.length === 2,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_service_areas")
        .select(
          "company_id, city, companies(id, name, city, state, description, latitude, longitude)",
        )
        .eq("state", uf);
      if (error) throw error;
      return data;
    },
  });

async function fetchMyRequests() {
  const uid = await currentUserId();
  const { data, error } = await supabase
    .from("quote_requests")
    .select(
      "id, city, state, status, expires_at, created_at, quote_request_items(id, product_name), quote_request_suppliers(company_id, companies(name)), proposals(id, company_id, status, valid_until)",
    )
    .eq("producer_id", uid)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
export type MyRequest = Awaited<ReturnType<typeof fetchMyRequests>>[number];
export const myRequestsQuery = queryOptions({
  queryKey: ["requests", "mine"],
  queryFn: fetchMyRequests,
});

async function fetchMyOrders() {
  const uid = await currentUserId();
  const { data, error } = await supabase
    .from("orders")
    .select("*, companies(name), order_items(*, order_receipt_items(quantity))")
    .eq("producer_id", uid)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
export type MyOrder = Awaited<ReturnType<typeof fetchMyOrders>>[number];
export const myOrdersQuery = queryOptions({ queryKey: ["orders", "mine"], queryFn: fetchMyOrders });

/** Everything the stock screen needs: receipts of the producer's orders and the typed movements. */
export const myStockQuery = queryOptions({
  queryKey: ["stock", "mine"],
  queryFn: async () => {
    const uid = await currentUserId();
    const [orders, movements] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id, companies(name), order_items(id, product_name, unit), order_receipts(id, received_at, order_receipt_items(order_item_id, quantity))",
        )
        .eq("producer_id", uid),
      supabase
        .from("stock_movements")
        .select("*")
        .eq("owner_id", uid)
        .order("occurred_on", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);
    if (orders.error) throw orders.error;
    if (movements.error) throw movements.error;
    return { orders: orders.data, movements: movements.data };
  },
});

export const orderDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ["order", id],
    queryFn: async () => {
      if (!UUID.test(id)) throw notFound();
      const { data, error } = await supabase
        .from("orders")
        .select(
          "*, companies(id, name), quote_requests(producer_name), order_items(*), order_status_history(*), order_receipts(*, order_receipt_items(*))",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return data;
    },
  });

/** One request with everything the viewer may see: RLS trims proposals for companies. */
export const requestDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ["request", id],
    queryFn: async () => {
      if (!UUID.test(id)) throw notFound();
      const { data, error } = await supabase
        .from("quote_requests")
        .select(
          "*, quote_request_items(*), quote_request_suppliers(company_id, assigned_rtv_id, companies(id, name, city, state)), proposals(*, companies(id, name), proposal_items(*)), orders(*)",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return data;
    },
  });

export const myCompaniesQuery = queryOptions({
  queryKey: ["companies", "mine"],
  queryFn: async () => {
    const uid = await currentUserId();
    const today = new Date().toISOString().slice(0, 10);
    const { data, error } = await supabase
      .from("company_members")
      .select("role, title, companies(*)")
      .eq("user_id", uid)
      .lte("starts_on", today)
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .order("created_at");
    if (error) throw error;
    return data;
  },
});

export const pendingInvitationsQuery = queryOptions({
  queryKey: ["team", "my-invitations"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("my_company_invitations");
    if (error) throw error;
    return data;
  },
});

export const companyTeamQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "team"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_members")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

export const companyLevelsQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "levels"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_levels")
        .select("*")
        .eq("company_id", companyId)
        .order("position")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

export const companyPermissionsQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "permissions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_role_permissions")
        .select("role, permission, allowed")
        .eq("company_id", companyId);
      if (error) throw error;
      return data;
    },
  });

export const companyClientsQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "clients"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("company_clients_list", {
        p_company_id: companyId,
      });
      if (error) throw error;
      return data;
    },
  });

export const companyClientCandidatesQuery = (companyId: string, enabled: boolean) =>
  queryOptions({
    queryKey: ["company", companyId, "client-candidates"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("company_client_candidates", {
        p_company_id: companyId,
      });
      if (error) throw error;
      return data;
    },
  });

export const companyVisitsQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "visits"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("field_visits")
        .select("*, field_visit_checklist(done), field_visit_photos(id)")
        .eq("company_id", companyId)
        .order("scheduled_for", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data;
    },
  });

export const companyVisitChecklistQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "visit-checklist"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_visit_checklist_items")
        .select("*")
        .eq("company_id", companyId)
        .order("position")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

export const visitDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ["visit", id],
    queryFn: async () => {
      if (!UUID.test(id)) throw notFound();
      const { data, error } = await supabase
        .from("field_visits")
        .select("*, companies(name), field_visit_checklist(*), field_visit_photos(*)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return data;
    },
  });

export const visitPhotoUrlsQuery = (paths: string[]) =>
  queryOptions({
    queryKey: ["visit-photo-urls", paths],
    enabled: paths.length > 0,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("visit-photos")
        .createSignedUrls(paths, 3600);
      if (error) throw error;
      return Object.fromEntries(
        data.flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [])),
      ) as Record<string, string>;
    },
  });

export const companyInvitationsQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "invitations"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_invitations")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

export const companyCatalogQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "catalog"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_products")
        .select("*")
        .eq("company_id", companyId)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

export const companyAreasQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "areas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("company_service_areas")
        .select("*")
        .eq("company_id", companyId)
        .order("state")
        .order("city");
      if (error) throw error;
      return data;
    },
  });

export const companyOrdersQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "orders"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*, quote_requests(producer_name), order_items(id, product_name, quantity, unit)")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return data;
    },
  });

export const companyInboxQuery = (companyId: string) =>
  queryOptions({
    queryKey: ["company", companyId, "inbox"],
    queryFn: async () => {
      const [inbox, proposals, orders] = await Promise.all([
        supabase
          .from("quote_request_suppliers")
          .select(
            "request_id, assigned_rtv_id, created_at, quote_requests(id, producer_name, city, state, status, expires_at, delivery_type, quote_request_items(id))",
          )
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),
        supabase
          .from("proposals")
          .select("id, request_id, status, approval_status")
          .eq("company_id", companyId),
        supabase
          .from("orders")
          .select("*")
          .eq("company_id", companyId)
          .order("created_at", { ascending: false }),
      ]);
      if (inbox.error) throw inbox.error;
      if (proposals.error) throw proposals.error;
      if (orders.error) throw orders.error;
      return { inbox: inbox.data, proposals: proposals.data, orders: orders.data };
    },
  });
