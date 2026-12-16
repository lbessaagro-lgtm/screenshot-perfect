// Tools the assistant may call. Every read and every check runs as the signed-in person, so the
// database's own access rules decide what can be seen. Tools named "preparar_*" never write:
// they validate and return a summary that the person confirms on screen.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/integrations/supabase/types";
import {
  ACTION_LABELS,
  canPropose,
  formatLocalDateTime,
  type ActionKind,
  type ActionPart,
  type ActionPayload,
} from "@/lib/assistant";
import { CLIENT_NOTES_LIMIT } from "@/lib/clients";
import { DELIVERY_LABELS, PAYMENT_METHODS, UFS, UNITS } from "@/lib/constants";
import { formatBRL, formatDate, formatQty, hoursLeft, sameCity } from "@/lib/format";
import {
  ORDER_STATUS_LABELS,
  awaitsApproval,
  calculateOrderProgress,
  canRegisterReceipt,
  nextCompanyStatuses,
  orderSituationLabel,
} from "@/lib/orders";
import type { Profile } from "@/lib/profiles";
import {
  companyQuoteStage,
  proposalApprovalLabel,
  proposalReleased,
  rankOffers,
  requestStage,
} from "@/lib/proposals";
import { STOCK_NOTE_LIMIT, buildStock, stockMovementError } from "@/lib/stock";
import { VISIT_STATUS_LABELS, visitState } from "@/lib/visits";

type Db = SupabaseClient<Database>;

export type AssistantContext = {
  db: Db;
  userId: string;
  profile: Profile;
  /** Companies of the active environment only. */
  companies: Array<{ id: string; name: string }>;
  /** Minutes to add to local time to reach UTC, as the browser reports it. */
  offsetMinutes: number;
  /** The person's local date, yyyy-mm-dd. */
  today: string;
};

export type ActionProposal = Omit<ActionPart, "type" | "id" | "status">;
type ToolResult = { output: unknown; action?: ActionProposal };

export type AssistantTool = {
  name: string;
  title: string;
  description: string;
  parameters: Record<string, unknown>;
  profiles: readonly Profile[];
  action?: ActionKind;
  execute: (ctx: AssistantContext, raw: unknown) => Promise<ToolResult>;
};

export class ToolFailure extends Error {}
function fail(message: string): never {
  throw new ToolFailure(message);
}

type Result<T> = { data: T; error: { message: string } | null };
function rows<T>(result: Result<T>): NonNullable<T> {
  if (result.error || result.data === null || result.data === undefined) {
    console.error("[assistente] consulta", result.error?.message);
    return fail("Não foi possível consultar os dados agora.");
  }
  return result.data;
}
function maybe<T>(result: Result<T>): T {
  if (result.error) {
    console.error("[assistente] consulta", result.error.message);
    return fail("Não foi possível consultar os dados agora.");
  }
  return result.data;
}

function tool<S extends z.ZodType>(def: {
  name: string;
  title: string;
  description: string;
  profiles: readonly Profile[];
  action?: ActionKind;
  schema: S;
  run: (ctx: AssistantContext, args: z.infer<S>) => Promise<ToolResult>;
}): AssistantTool {
  const { $schema: _ignored, ...parameters } = z.toJSONSchema(def.schema) as Record<
    string,
    unknown
  >;
  return {
    name: def.name,
    title: def.title,
    description: def.description,
    parameters,
    profiles: def.profiles,
    ...(def.action ? { action: def.action } : {}),
    execute: async (ctx, raw) => {
      const parsed = def.schema.safeParse(raw);
      if (!parsed.success)
        return fail(
          `Dados incompletos ou inválidos: ${parsed.error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ")}`,
        );
      return def.run(ctx, parsed.data);
    },
  };
}

const COMMERCIAL = ["rtv", "gerente", "revenda"] as const;
const ORDER_TEAM = ["gerente", "revenda", "logistica"] as const;
const LIST_LIMIT = 40;

const id = z.string().uuid();
const company = id
  .optional()
  .describe("Empresa do ambiente atual; só é preciso quando há mais de uma.");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const localMoment = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .describe("Data e hora locais da pessoa, no formato AAAA-MM-DDTHH:MM.");
const none = z.object({});

function companyOf(ctx: AssistantContext, companyId?: string) {
  if (companyId)
    return (
      ctx.companies.find((item) => item.id === companyId) ??
      fail("Essa empresa não faz parte do ambiente atual.")
    );
  const [first] = ctx.companies;
  if (!first) return fail("Nenhuma empresa está vinculada a este ambiente.");
  if (ctx.companies.length > 1)
    return fail(
      `Há mais de uma empresa neste ambiente. Pergunte de qual se trata: ${ctx.companies
        .map((item) => `${item.name} (${item.id})`)
        .join(", ")}.`,
    );
  return first;
}
const companyIds = (ctx: AssistantContext) => ctx.companies.map((item) => item.id);

/** A stored moment shown in the person's own clock. */
function localText(iso: string, ctx: AssistantContext) {
  const shifted = new Date(new Date(iso).getTime() - ctx.offsetMinutes * 60_000);
  return formatLocalDateTime(shifted.toISOString().slice(0, 16));
}
function localToDate(local: string, ctx: AssistantContext) {
  return new Date(new Date(`${local}:00Z`).getTime() + ctx.offsetMinutes * 60_000);
}
const clean = (term: string) => term.replace(/[,()%*\\]/g, " ").trim();
const qty = (value: number, unit: string) => `${formatQty(value)} ${unit}`;

const REQUEST_STAGE = {
  recebendo: "Aberta, recebendo respostas",
  decidir: "Aguardando sua análise",
  aceita: "Aceita",
  encerrada: "Encerrada",
} as const;
const COMPANY_STAGE = {
  responder: "A responder",
  aprovacao: "Em aprovação da gestão",
  enviadas: "Proposta enviada",
  aceitas: "Aceita pelo produtor",
  encerradas: "Encerrada",
} as const;

// ---------------------------------------------------------------- shared reads

async function loadOrder(ctx: AssistantContext, orderId: string) {
  let query = ctx.db
    .from("orders")
    .select(
      "*, companies(name), quote_requests(producer_name), order_items(*), order_receipts(id, received_at, order_receipt_items(order_item_id, quantity))",
    )
    .eq("id", orderId);
  query =
    ctx.profile === "produtor"
      ? query.eq("producer_id", ctx.userId)
      : query.in("company_id", companyIds(ctx));
  return maybe(await query.maybeSingle()) ?? fail("Pedido não encontrado neste ambiente.");
}

async function loadStock(ctx: AssistantContext) {
  const [orders, movements] = await Promise.all([
    ctx.db
      .from("orders")
      .select(
        "id, companies(name), order_items(id, product_name, unit), order_receipts(id, received_at, order_receipt_items(order_item_id, quantity))",
      )
      .eq("producer_id", ctx.userId),
    ctx.db
      .from("stock_movements")
      .select("*")
      .eq("owner_id", ctx.userId)
      .order("occurred_on", { ascending: false }),
  ]);
  return buildStock(rows(orders), rows(movements));
}

async function loadClients(ctx: AssistantContext, companyId: string) {
  return rows(await ctx.db.rpc("company_clients_list", { p_company_id: companyId }));
}

// ---------------------------------------------------------------- tools

const TOOLS: AssistantTool[] = [
  // ----- produtor: consultas
  tool({
    name: "listar_cotacoes",
    title: "Consultando suas cotações",
    description:
      "Lista as cotações do produtor com situação, prazo restante, itens, revendas e número de propostas recebidas.",
    profiles: ["produtor"],
    schema: none,
    run: async (ctx) => {
      const data = rows(
        await ctx.db
          .from("quote_requests")
          .select(
            "id, city, state, status, expires_at, created_at, quote_request_items(product_name, quantity, unit), quote_request_suppliers(companies(name)), proposals(id, status)",
          )
          .eq("producer_id", ctx.userId)
          .order("created_at", { ascending: false })
          .limit(LIST_LIMIT),
      );
      return {
        output: data.map((request) => {
          const left = hoursLeft(request.expires_at);
          const acceptable = request.proposals.filter((p) => p.status === "enviada").length;
          return {
            cotacao_id: request.id,
            criada_em: localText(request.created_at, ctx),
            regiao: `${request.city}/${request.state}`,
            situacao:
              REQUEST_STAGE[requestStage({ status: request.status, hoursLeft: left, acceptable })],
            horas_restantes_para_respostas: left,
            itens: request.quote_request_items.map(
              (item) => `${qty(Number(item.quantity), item.unit)} de ${item.product_name}`,
            ),
            revendas: request.quote_request_suppliers.map((s) => s.companies?.name ?? ""),
            propostas_recebidas: request.proposals.length,
          };
        }),
      };
    },
  }),
  tool({
    name: "detalhar_cotacao",
    title: "Comparando as propostas da cotação",
    description:
      "Mostra uma cotação do produtor com todas as propostas liberadas e a comparação calculada pelo sistema: total, frete, itens faltantes, parciais e similares, menor total e menor total completo.",
    profiles: ["produtor"],
    schema: z.object({ cotacao_id: id }),
    run: async (ctx, args) => {
      const request =
        maybe(
          await ctx.db
            .from("quote_requests")
            .select(
              "*, quote_request_items(*), proposals(*, companies(name), proposal_items(*)), orders(id)",
            )
            .eq("id", args.cotacao_id)
            .eq("producer_id", ctx.userId)
            .maybeSingle(),
        ) ?? fail("Cotação não encontrada.");
      const items = [...request.quote_request_items].sort((a, b) => a.position - b.position);
      const name = (itemId: string) => items.find((item) => item.id === itemId)?.product_name ?? "";
      const proposals = request.proposals.filter((p) => proposalReleased(p.approval_status));
      const ranking = rankOffers(
        items.map((item) => ({ id: item.id, quantity: Number(item.quantity) })),
        proposals.map((p) => ({
          id: p.id,
          freight: Number(p.freight),
          items: p.proposal_items.map((pi) => ({
            request_item_id: pi.request_item_id,
            quantity_offered: Number(pi.quantity_offered),
            unit_price: Number(pi.unit_price),
            is_similar: pi.is_similar,
          })),
        })),
      );
      const companyName = (proposalId: string | null) =>
        proposals.find((p) => p.id === proposalId)?.companies?.name ?? null;
      const left = hoursLeft(request.expires_at);
      return {
        output: {
          cotacao_id: request.id,
          regiao: `${request.city}/${request.state}`,
          situacao:
            REQUEST_STAGE[
              requestStage({
                status: request.status,
                hoursLeft: left,
                acceptable: proposals.filter((p) => p.status === "enviada").length,
              })
            ],
          horas_restantes_para_respostas: left,
          entrega: DELIVERY_LABELS[request.delivery_type],
          data_desejada: formatDate(request.desired_date),
          pagamentos_aceitos: request.payment_methods,
          pedido_gerado_id: request.orders[0]?.id ?? null,
          itens_pedidos: items.map((item) => ({
            produto: item.product_name,
            quantidade: qty(Number(item.quantity), item.unit),
            aceita_similar: item.accepts_similar,
          })),
          propostas: proposals.map((p) => {
            const summary = ranking.summaries.find((s) => s.id === p.id);
            return {
              revenda: p.companies?.name ?? "",
              situacao: p.status,
              total_com_frete: summary?.total ?? null,
              total_produtos: summary?.productsTotal ?? null,
              frete: Number(p.freight),
              pagamento: p.payment_method,
              condicoes: p.payment_terms,
              prazo_entrega_dias: p.delivery_days,
              validade: formatDate(p.valid_until),
              observacoes: p.notes,
              cobre_tudo: summary?.complete ?? false,
              itens_faltantes: (summary?.missingItemIds ?? []).map(name),
              itens_parciais: (summary?.partialItemIds ?? []).map(name),
              itens_similares: (summary?.similarItemIds ?? []).map(name),
              itens: p.proposal_items.map((pi) => ({
                pedido: name(pi.request_item_id),
                ofertado: pi.offered_product_name,
                marca: pi.brand,
                quantidade: Number(pi.quantity_offered),
                preco_unitario: Number(pi.unit_price),
                similar: pi.is_similar,
              })),
            };
          }),
          menor_total: companyName(ranking.lowestTotalId),
          menor_total_cobrindo_tudo: companyName(ranking.lowestCompleteId),
          onde_escolher:
            "A escolha da proposta é feita pelo produtor na tela da cotação, em Cotações.",
        },
      };
    },
  }),
  tool({
    name: "listar_pedidos",
    title: "Consultando seus pedidos",
    description:
      "Lista os pedidos do produtor com situação, revenda, total e saldo a receber por item.",
    profiles: ["produtor"],
    schema: none,
    run: async (ctx) => {
      const data = rows(
        await ctx.db
          .from("orders")
          .select(
            "id, status, approval_status, total, created_at, companies(name), order_items(id, product_name, quantity, unit), order_receipts(id, order_receipt_items(order_item_id, quantity))",
          )
          .eq("producer_id", ctx.userId)
          .order("created_at", { ascending: false })
          .limit(LIST_LIMIT),
      );
      return {
        output: data.map((order) => ({
          pedido_id: order.id,
          revenda: order.companies?.name ?? "",
          situacao: orderSituationLabel(order),
          pode_registrar_recebimento: canRegisterReceipt(order.status),
          total: Number(order.total),
          criado_em: localText(order.created_at, ctx),
          itens: calculateOrderProgress(order.order_items, order.order_receipts).lines.map(
            (line) => ({
              item_id: line.id,
              produto: line.product_name,
              unidade: line.unit,
              pedido: line.ordered,
              recebido: line.received,
              a_receber: line.pending,
            }),
          ),
        })),
      };
    },
  }),
  tool({
    name: "consultar_estoque",
    title: "Consultando o estoque",
    description:
      "Saldo atual do estoque do produtor por produto e unidade (recebido em pedidos + entradas manuais − saídas). Pode incluir as últimas entradas e saídas.",
    profiles: ["produtor"],
    schema: z.object({ incluir_movimentos: z.boolean().optional() }),
    run: async (ctx, args) => {
      const stock = await loadStock(ctx);
      return {
        output: {
          saldos: stock.balances.map((line) => ({
            produto: line.product_name,
            unidade: line.unit,
            saldo: line.balance,
            recebido_em_pedidos: line.received,
            entradas_manuais: line.manual,
            saidas: line.out,
          })),
          ...(args.incluir_movimentos
            ? {
                ultimas_entradas: stock.entries.slice(0, 15).map((entry) => ({
                  data: formatDate(entry.at),
                  produto: entry.product_name,
                  quantidade: qty(entry.quantity, entry.unit),
                  origem: entry.origin === "pedido" ? `Pedido (${entry.supplier ?? ""})` : "Manual",
                })),
                ultimas_saidas: stock.exits.slice(0, 15).map((exit) => ({
                  data: formatDate(exit.at),
                  produto: exit.product_name,
                  quantidade: qty(exit.quantity, exit.unit),
                  propriedade: exit.property_name,
                  observacao: exit.note,
                })),
              }
            : {}),
        },
      };
    },
  }),
  tool({
    name: "listar_propriedades",
    title: "Consultando suas propriedades",
    description: "Propriedades cadastradas pelo produtor, com município e endereço.",
    profiles: ["produtor"],
    schema: none,
    run: async (ctx) => {
      const data = rows(
        await ctx.db
          .from("properties")
          .select("id, name, city, state, address, reference")
          .eq("owner_id", ctx.userId)
          .order("name"),
      );
      return {
        output: data.map((p) => ({
          propriedade_id: p.id,
          nome: p.name,
          municipio: p.city,
          uf: p.state,
          endereco: p.address,
          referencia: p.reference,
        })),
      };
    },
  }),
  tool({
    name: "buscar_produtos_catalogo",
    title: "Buscando no catálogo de produtos",
    description:
      "Busca produtos do catálogo de referência por nome ou princípio ativo. Use antes de preparar uma cotação para identificar o produto certo.",
    profiles: ["produtor"],
    schema: z.object({ termo: z.string().min(2).max(60) }),
    run: async (ctx, args) => {
      const term = clean(args.termo);
      if (term.length < 2) return fail("Informe ao menos duas letras do produto.");
      const data = rows(
        await ctx.db
          .from("catalog_products")
          .select("id, name, manufacturer, active_ingredient, category, default_unit")
          .or(`name.ilike.%${term}%,active_ingredient.ilike.%${term}%`)
          .order("name")
          .limit(15),
      );
      return {
        output: data.map((p) => ({
          produto_catalogo_id: p.id,
          nome: p.name,
          fabricante: p.manufacturer,
          principio_ativo: p.active_ingredient,
          categoria: p.category,
          unidade_padrao: p.default_unit,
        })),
      };
    },
  }),
  tool({
    name: "buscar_revendas",
    title: "Buscando revendas da região",
    description:
      "Revendas que atendem um município e estado, para escolher a quem enviar a cotação.",
    profiles: ["produtor"],
    schema: z.object({ municipio: z.string().min(2).max(80), uf: z.enum(UFS) }),
    run: async (ctx, args) => {
      const data = rows(
        await ctx.db
          .from("company_service_areas")
          .select("company_id, city, companies(id, name, city, state)")
          .eq("state", args.uf),
      );
      const found = new Map<string, { revenda_id: string; nome: string; sede: string }>();
      for (const area of data) {
        if (!area.companies || (area.city && !sameCity(area.city, args.municipio))) continue;
        found.set(area.company_id, {
          revenda_id: area.company_id,
          nome: area.companies.name,
          sede: `${area.companies.city}/${area.companies.state}`,
        });
      }
      return { output: [...found.values()] };
    },
  }),

  // ----- pedidos (produtor e revenda)
  tool({
    name: "detalhar_pedido",
    title: "Consultando o pedido",
    description:
      "Detalhes de um pedido: itens com quantidade pedida, recebida e pendente, situação, entrega e próximas etapas permitidas.",
    profiles: ["produtor", ...ORDER_TEAM],
    schema: z.object({ pedido_id: id }),
    run: async (ctx, args) => {
      const order = await loadOrder(ctx, args.pedido_id);
      const progress = calculateOrderProgress(order.order_items, order.order_receipts);
      return {
        output: {
          pedido_id: order.id,
          revenda: order.companies?.name ?? "",
          produtor: order.quote_requests?.producer_name ?? "",
          situacao: orderSituationLabel(order),
          total: Number(order.total),
          pagamento: order.payment_method,
          entrega: DELIVERY_LABELS[order.delivery_type],
          destino: [order.delivery_name, order.delivery_address].filter(Boolean).join(" — "),
          data_desejada: formatDate(order.desired_date),
          itens: progress.lines.map((line) => ({
            item_id: line.id,
            produto: line.product_name,
            unidade: line.unit,
            pedido: line.ordered,
            recebido: line.received,
            pendente: line.pending,
          })),
          ...(ctx.profile === "produtor"
            ? { pode_registrar_recebimento: canRegisterReceipt(order.status) }
            : {
                aguardando_aprovacao_da_gestao: awaitsApproval(order),
                proximas_etapas: awaitsApproval(order)
                  ? []
                  : nextCompanyStatuses(order.status, order.delivery_type).map((status) => ({
                      etapa: status,
                      nome: ORDER_STATUS_LABELS[status],
                    })),
              }),
        },
      };
    },
  }),

  // ----- revenda: consultas
  tool({
    name: "listar_cotacoes_recebidas",
    title: "Consultando as cotações recebidas",
    description:
      "Cotações que a empresa recebeu e que esta pessoa pode ver, com a situação de cada uma (a responder, em aprovação, enviada, aceita, encerrada).",
    profiles: COMMERCIAL,
    schema: z.object({ empresa_id: company }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const [inbox, proposals] = await Promise.all([
        ctx.db
          .from("quote_request_suppliers")
          .select(
            "request_id, assigned_rtv_id, created_at, quote_requests(id, producer_name, city, state, status, expires_at, quote_request_items(id))",
          )
          .eq("company_id", own.id)
          .order("created_at", { ascending: false })
          .limit(LIST_LIMIT),
        ctx.db
          .from("proposals")
          .select("request_id, status, approval_status")
          .eq("company_id", own.id),
      ]);
      const sent = rows(proposals);
      return {
        output: rows(inbox).flatMap((row) => {
          const request = row.quote_requests;
          if (!request) return [];
          const left = hoursLeft(request.expires_at);
          return [
            {
              cotacao_id: request.id,
              produtor: request.producer_name,
              regiao: `${request.city}/${request.state}`,
              situacao:
                COMPANY_STAGE[
                  companyQuoteStage({
                    requestStatus: request.status,
                    hoursLeft: left,
                    proposal: sent.find((p) => p.request_id === request.id) ?? null,
                  })
                ],
              horas_restantes: left,
              itens: request.quote_request_items.length,
              atribuida_a_voce: row.assigned_rtv_id === ctx.userId,
            },
          ];
        }),
      };
    },
  }),
  tool({
    name: "detalhar_cotacao_recebida",
    title: "Consultando a cotação recebida",
    description:
      "Detalhes de uma cotação recebida pela empresa: itens pedidos (com identificadores), condições do produtor e a proposta da própria empresa, se houver. Nunca inclui propostas de outras revendas.",
    profiles: COMMERCIAL,
    schema: z.object({ cotacao_id: id, empresa_id: company }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const { request, proposal } = await loadReceivedQuote(ctx, args.cotacao_id, own.id);
      const left = hoursLeft(request.expires_at);
      return {
        output: {
          cotacao_id: request.id,
          produtor: request.producer_name,
          regiao: `${request.city}/${request.state}`,
          situacao:
            COMPANY_STAGE[
              companyQuoteStage({ requestStatus: request.status, hoursLeft: left, proposal })
            ],
          horas_restantes: left,
          pagamentos_aceitos: request.payment_methods,
          entrega: DELIVERY_LABELS[request.delivery_type],
          destino: [request.delivery_name, request.delivery_address].filter(Boolean).join(" — "),
          data_desejada: formatDate(request.desired_date),
          itens_pedidos: [...request.quote_request_items]
            .sort((a, b) => a.position - b.position)
            .map((item) => ({
              item_cotacao_id: item.id,
              produto: item.product_name,
              quantidade: Number(item.quantity),
              unidade: item.unit,
              marca_preferida: item.preferred_brand,
              aceita_similar: item.accepts_similar,
            })),
          proposta_da_empresa: proposal
            ? {
                situacao: proposal.status,
                aprovacao: proposalApprovalLabel(proposal.approval_status),
                frete: Number(proposal.freight),
                pagamento: proposal.payment_method,
                condicoes: proposal.payment_terms,
                prazo_entrega_dias: proposal.delivery_days,
                validade: formatDate(proposal.valid_until),
                observacoes: proposal.notes,
                itens: proposal.proposal_items.map((pi) => ({
                  item_cotacao_id: pi.request_item_id,
                  ofertado: pi.offered_product_name,
                  marca: pi.brand,
                  embalagem: pi.package,
                  quantidade: Number(pi.quantity_offered),
                  preco_unitario: Number(pi.unit_price),
                  similar: pi.is_similar,
                })),
              }
            : null,
        },
      };
    },
  }),
  tool({
    name: "buscar_catalogo_da_empresa",
    title: "Buscando no catálogo da empresa",
    description:
      "Produtos do catálogo comercial da própria empresa, com marca, embalagem, preço e disponibilidade. Use para montar propostas sem inventar preços.",
    profiles: COMMERCIAL,
    schema: z.object({ termo: z.string().min(2).max(60), empresa_id: company }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const term = clean(args.termo);
      if (term.length < 2) return fail("Informe ao menos duas letras do produto.");
      const data = rows(
        await ctx.db
          .from("company_products")
          .select("name, brand, package, unit, unit_price, available")
          .eq("company_id", own.id)
          .ilike("name", `%${term}%`)
          .order("name")
          .limit(15),
      );
      return {
        output: data.map((p) => ({
          produto: p.name,
          marca: p.brand,
          embalagem: p.package,
          unidade: p.unit,
          preco_unitario: Number(p.unit_price),
          disponivel: p.available,
        })),
      };
    },
  }),
  tool({
    name: "listar_pedidos_da_empresa",
    title: "Consultando os pedidos da empresa",
    description: "Pedidos da empresa com produtor, situação, data desejada e itens.",
    profiles: ORDER_TEAM,
    schema: z.object({ empresa_id: company }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const data = rows(
        await ctx.db
          .from("orders")
          .select(
            "id, status, approval_status, total, desired_date, delivery_type, created_at, quote_requests(producer_name), order_items(product_name, quantity, unit)",
          )
          .eq("company_id", own.id)
          .order("created_at", { ascending: false })
          .limit(LIST_LIMIT),
      );
      return {
        output: data.map((order) => ({
          pedido_id: order.id,
          produtor: order.quote_requests?.producer_name ?? "",
          situacao: orderSituationLabel(order),
          entrega: DELIVERY_LABELS[order.delivery_type],
          data_desejada: formatDate(order.desired_date),
          total: Number(order.total),
          itens: order.order_items.map(
            (item) => `${qty(Number(item.quantity), item.unit)} de ${item.product_name}`,
          ),
        })),
      };
    },
  }),
  tool({
    name: "listar_clientes",
    title: "Consultando a carteira de clientes",
    description:
      "Clientes da carteira que esta pessoa pode ver, com município, última cotação, RTV responsável e observações atuais.",
    profiles: COMMERCIAL,
    schema: z.object({ empresa_id: company }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const clients = await loadClients(ctx, own.id);
      return {
        output: clients.slice(0, 100).map((client) => ({
          cliente_id: client.client_id,
          produtor: client.producer_name,
          regiao: [client.city, client.state].filter(Boolean).join("/"),
          ultima_cotacao: client.last_request_at ? localText(client.last_request_at, ctx) : null,
          rtv_responsavel_id: client.assigned_rtv_id,
          sob_sua_responsabilidade: client.assigned_rtv_id === ctx.userId,
          observacoes: client.notes,
        })),
      };
    },
  }),
  tool({
    name: "listar_visitas",
    title: "Consultando as visitas de campo",
    description:
      "Visitas de campo que esta pessoa pode ver: agendadas, com relatório pendente, realizadas e canceladas.",
    profiles: ["rtv", "gerente"],
    schema: z.object({ empresa_id: company }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const data = rows(
        await ctx.db
          .from("field_visits")
          .select(
            "id, producer_name, city, state, rtv_id, rtv_name, scheduled_for, status, purpose",
          )
          .eq("company_id", own.id)
          .order("scheduled_for", { ascending: false })
          .limit(60),
      );
      return {
        output: data.map((visit) => ({
          visita_id: visit.id,
          produtor: visit.producer_name,
          regiao: [visit.city, visit.state].filter(Boolean).join("/"),
          quando: localText(visit.scheduled_for, ctx),
          situacao: VISIT_STATUS_LABELS[visitState(visit)] ?? visit.status,
          objetivo: visit.purpose,
          rtv: visit.rtv_name,
          sua: visit.rtv_id === ctx.userId,
        })),
      };
    },
  }),
  tool({
    name: "listar_equipe_comercial",
    title: "Consultando a equipe comercial",
    description: "RTVs e gestores da empresa, para indicar o responsável por uma visita.",
    profiles: ["gerente"],
    schema: z.object({ empresa_id: company }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const data = rows(
        await ctx.db
          .from("company_members")
          .select("user_id, display_name, role")
          .eq("company_id", own.id)
          .in("role", ["representante", "gestor", "administrador"]),
      );
      return {
        output: data.map((m) => ({ rtv_id: m.user_id, nome: m.display_name, perfil: m.role })),
      };
    },
  }),

  // ----- ações: sempre um resumo para confirmação, nunca a execução
  tool({
    name: "preparar_cotacao",
    title: "Preparando o resumo da cotação",
    action: "cotacao",
    description:
      "Monta o resumo de uma nova cotação para a pessoa confirmar. Só chame quando região, itens com quantidade e unidade, prazo de resposta, formas de pagamento, entrega, data desejada e revendas estiverem definidos pela pessoa. Não envia nada.",
    profiles: ["produtor"],
    schema: z.object({
      municipio: z.string().min(2).max(80),
      uf: z.enum(UFS),
      prazo_resposta_horas: z.union([z.literal(24), z.literal(48), z.literal(72)]),
      formas_pagamento: z.array(z.enum(PAYMENT_METHODS)).min(1),
      tipo_entrega: z.enum(["propriedade", "endereco", "retirada", "deposito"]),
      propriedade_id: id.optional().describe("Obrigatório quando a entrega é em propriedade."),
      endereco: z.string().max(200).optional().describe("Obrigatório para entrega em endereço."),
      referencia: z.string().max(200).optional(),
      deposito: z.string().max(120).optional().describe("Nome do depósito ou filial."),
      data_desejada: day.describe("Data desejada de entrega ou retirada, AAAA-MM-DD."),
      revendas_ids: z.array(id).min(1),
      itens: z
        .array(
          z.object({
            produto_catalogo_id: id.optional(),
            nome_produto: z.string().min(1).max(120),
            quantidade: z.number().positive(),
            unidade: z.enum(UNITS),
            marca_preferida: z.string().max(80).optional(),
            aceita_similar: z.boolean().optional(),
          }),
        )
        .min(1)
        .max(30),
    }),
    run: async (ctx, args) => {
      if (args.data_desejada < ctx.today) return fail("A data desejada não pode estar no passado.");
      const supplierIds = [...new Set(args.revendas_ids)];
      const areas = rows(
        await ctx.db
          .from("company_service_areas")
          .select("company_id, city, companies(name)")
          .eq("state", args.uf)
          .in("company_id", supplierIds),
      );
      const suppliers = supplierIds.map((supplierId) => {
        const area = areas.find(
          (a) => a.company_id === supplierId && (!a.city || sameCity(a.city, args.municipio)),
        );
        return (
          area?.companies?.name ??
          fail(
            "Uma das revendas escolhidas não atende essa região. Busque as revendas da região de novo.",
          )
        );
      });

      let destination: Record<string, string> = {};
      let deliveryText: string = DELIVERY_LABELS[args.tipo_entrega];
      if (args.tipo_entrega === "propriedade") {
        if (!args.propriedade_id) return fail("Pergunte em qual propriedade será a entrega.");
        const property =
          maybe(
            await ctx.db
              .from("properties")
              .select("id, name, city, state, address, reference")
              .eq("id", args.propriedade_id)
              .eq("owner_id", ctx.userId)
              .maybeSingle(),
          ) ?? fail("Propriedade não encontrada.");
        destination = {
          property_id: property.id,
          delivery_name: property.name,
          delivery_address: [property.address, `${property.city}/${property.state}`]
            .filter(Boolean)
            .join(" — "),
          delivery_reference: property.reference ?? "",
        };
        deliveryText = `Entrega em ${property.name} (${property.city}/${property.state})`;
      } else if (args.tipo_entrega === "endereco") {
        const address = args.endereco?.trim();
        if (!address) return fail("Pergunte o endereço da entrega.");
        destination = {
          delivery_address: address,
          delivery_reference: args.referencia?.trim() ?? "",
        };
        deliveryText = `Entrega em ${address}`;
      } else if (args.tipo_entrega === "deposito") {
        const depot = args.deposito?.trim();
        if (!depot) return fail("Pergunte o nome do depósito ou filial.");
        destination = { delivery_name: depot };
        deliveryText = `Entrega no depósito ${depot}`;
      }

      const catalogIds = args.itens.flatMap((item) =>
        item.produto_catalogo_id ? [item.produto_catalogo_id] : [],
      );
      const catalog = catalogIds.length
        ? rows(await ctx.db.from("catalog_products").select("id, name").in("id", catalogIds))
        : [];
      const items = args.itens.map((item) => {
        const reference = item.produto_catalogo_id
          ? (catalog.find((p) => p.id === item.produto_catalogo_id) ??
            fail(`Produto do catálogo não encontrado: ${item.nome_produto}.`))
          : null;
        return {
          catalog_product_id: reference?.id ?? "",
          product_name: reference?.name ?? item.nome_produto.trim(),
          quantity: item.quantidade,
          unit: item.unidade,
          preferred_brand: item.marca_preferida?.trim() ?? "",
          accepts_similar: item.aceita_similar ?? true,
        };
      });

      const payload: ActionPayload<"cotacao"> = {
        p: {
          city: args.municipio.trim(),
          state: args.uf,
          response_hours: args.prazo_resposta_horas,
          payment_methods: args.formas_pagamento,
          delivery_type: args.tipo_entrega,
          desired_date: args.data_desejada,
          supplier_ids: supplierIds,
          items,
          ...destination,
        },
      };
      return proposal("cotacao", payload, [
        { label: "Região", value: `${args.municipio.trim()}/${args.uf}` },
        ...items.map((item, index) => ({
          label: `Produto ${index + 1}`,
          value: `${qty(item.quantity, item.unit)} de ${item.product_name}${
            item.catalog_product_id ? "" : " (fora do catálogo de referência)"
          }${item.preferred_brand ? `, marca ${item.preferred_brand}` : ""}${
            item.accepts_similar ? ", aceita similar" : ", sem similar"
          }`,
        })),
        { label: "Prazo de resposta", value: `${args.prazo_resposta_horas} horas` },
        { label: "Pagamento", value: args.formas_pagamento.join(", ") },
        { label: "Entrega", value: deliveryText },
        { label: "Data desejada", value: formatDate(args.data_desejada) },
        { label: "Revendas", value: suppliers.join(", ") },
      ]);
    },
  }),
  tool({
    name: "preparar_recebimento",
    title: "Preparando o resumo do recebimento",
    action: "recebimento",
    description:
      "Monta o resumo do recebimento de itens de um pedido para a pessoa confirmar. Use os item_id de detalhar_pedido. Não registra nada.",
    profiles: ["produtor"],
    schema: z.object({
      pedido_id: id,
      itens: z.array(z.object({ item_id: id, quantidade: z.number().positive() })).min(1),
      observacao: z.string().max(500).optional(),
    }),
    run: async (ctx, args) => {
      const order = await loadOrder(ctx, args.pedido_id);
      if (!canRegisterReceipt(order.status))
        return fail(
          `Esse pedido está em "${orderSituationLabel(order)}" e ainda não pode ter recebimento registrado.`,
        );
      const progress = calculateOrderProgress(order.order_items, order.order_receipts);
      const received = args.itens.map((item) => {
        const line =
          progress.lines.find((l) => l.id === item.item_id) ?? fail("Item fora desse pedido.");
        if (item.quantidade > line.pending)
          return fail(
            `A quantidade de ${line.product_name} é maior que o saldo a receber (${qty(line.pending, line.unit)}).`,
          );
        return { line, quantity: item.quantidade };
      });
      const payload: ActionPayload<"recebimento"> = {
        order_id: order.id,
        items: received.map((r) => ({ order_item_id: r.line.id, quantity: r.quantity })),
        note: args.observacao?.trim() ?? "",
      };
      return proposal("recebimento", payload, [
        {
          label: "Pedido",
          value: `${order.companies?.name ?? ""} — ${formatBRL(Number(order.total))}`,
        },
        ...received.map((r) => ({
          label: r.line.product_name,
          value: `Receber ${qty(r.quantity, r.line.unit)} (ficam ${qty(
            Math.round((r.line.pending - r.quantity) * 1000) / 1000,
            r.line.unit,
          )} a receber)`,
        })),
        ...(payload.note ? [{ label: "Observação", value: payload.note }] : []),
        { label: "Efeito", value: "As quantidades recebidas entram no estoque." },
      ]);
    },
  }),
  tool({
    name: "preparar_movimento_estoque",
    title: "Preparando o resumo do estoque",
    action: "estoque",
    description:
      "Monta o resumo de uma entrada manual ou de uma saída do estoque para a pessoa confirmar. Para saída, o produto precisa existir no saldo (consulte o estoque antes). Não altera o estoque.",
    profiles: ["produtor"],
    schema: z.object({
      tipo: z.enum(["entrada", "saida"]),
      produto: z.string().min(1).max(120),
      unidade: z.enum(UNITS),
      quantidade: z.number().positive(),
      data: day.optional().describe("Data do movimento, AAAA-MM-DD. Sem informar, vale hoje."),
      propriedade_id: id
        .optional()
        .describe("Propriedade onde o produto foi usado (só em saídas)."),
      observacao: z.string().max(STOCK_NOTE_LIMIT).optional(),
    }),
    run: async (ctx, args) => {
      const stock = await loadStock(ctx);
      const wanted = args.produto.trim().toLocaleLowerCase("pt-BR");
      const line = stock.balances.find(
        (b) => b.product_name.toLocaleLowerCase("pt-BR") === wanted && b.unit === args.unidade,
      );
      if (args.tipo === "saida" && !line)
        return fail(
          `Não há "${args.produto}" em ${args.unidade} no estoque. Consulte o estoque e confirme o produto e a unidade.`,
        );
      const product = line?.product_name ?? args.produto.trim();
      const date = args.data ?? ctx.today;
      const problem = stockMovementError(
        {
          kind: args.tipo,
          product,
          unit: args.unidade,
          quantity: String(args.quantidade),
          date,
          note: args.observacao ?? "",
        },
        line?.balance ?? 0,
        ctx.today,
      );
      if (problem)
        return fail(
          args.tipo === "saida" && line
            ? `${problem} Saldo atual: ${qty(line.balance, line.unit)}.`
            : problem,
        );
      let propertyName: string | null = null;
      if (args.tipo === "saida" && args.propriedade_id) {
        const property =
          maybe(
            await ctx.db
              .from("properties")
              .select("id, name")
              .eq("id", args.propriedade_id)
              .eq("owner_id", ctx.userId)
              .maybeSingle(),
          ) ?? fail("Propriedade não encontrada.");
        propertyName = property.name;
      }
      const payload: ActionPayload<"estoque"> = {
        kind: args.tipo,
        product_name: product,
        unit: args.unidade,
        quantity: args.quantidade,
        occurred_on: date,
        property_id: propertyName ? (args.propriedade_id ?? null) : null,
        note: args.observacao?.trim() ?? "",
      };
      const after = (line?.balance ?? 0) + (args.tipo === "saida" ? -1 : 1) * args.quantidade;
      return proposal(
        "estoque",
        payload,
        [
          { label: "Movimento", value: args.tipo === "saida" ? "Saída" : "Entrada manual" },
          { label: "Produto", value: product },
          { label: "Quantidade", value: qty(args.quantidade, args.unidade) },
          { label: "Data", value: formatDate(date) },
          ...(propertyName ? [{ label: "Propriedade", value: propertyName }] : []),
          ...(payload.note ? [{ label: "Observação", value: payload.note }] : []),
          {
            label: "Saldo depois",
            value: qty(Math.round(after * 1000) / 1000, args.unidade),
          },
        ],
        args.tipo === "saida" ? "Registrar saída do estoque" : "Registrar entrada no estoque",
      );
    },
  }),
  tool({
    name: "preparar_proposta",
    title: "Preparando o resumo da proposta",
    action: "proposta",
    description:
      "Monta o resumo de uma proposta para uma cotação recebida, para a pessoa confirmar. Use os item_cotacao_id de detalhar_cotacao_recebida. Preços e quantidades devem vir da pessoa ou do catálogo da empresa, nunca inventados. Não envia nada.",
    profiles: COMMERCIAL,
    schema: z.object({
      cotacao_id: id,
      empresa_id: company,
      frete: z.number().min(0),
      forma_pagamento: z.string().min(1).max(60),
      condicoes_pagamento: z.string().max(300).optional(),
      prazo_entrega_dias: z.number().int().min(0).max(365).optional(),
      validade: day.optional().describe("Validade da proposta, AAAA-MM-DD."),
      observacoes: z.string().max(1000).optional(),
      itens: z
        .array(
          z.object({
            item_cotacao_id: id,
            produto_ofertado: z.string().min(1).max(120),
            marca: z.string().max(80).optional(),
            embalagem: z.string().max(80).optional(),
            quantidade: z.number().positive(),
            preco_unitario: z.number().positive(),
            similar: z.boolean().optional(),
          }),
        )
        .min(1),
    }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const { request, proposal: existing } = await loadReceivedQuote(ctx, args.cotacao_id, own.id);
      if (request.status !== "aberta" || hoursLeft(request.expires_at) <= 0)
        return fail("O prazo para responder essa cotação terminou.");
      if (existing && existing.status !== "enviada")
        return fail("Essa proposta não pode mais ser alterada.");
      const allowed = maybe(
        await ctx.db.rpc("can_respond_company_quote", {
          p_company: own.id,
          p_request: request.id,
        }),
      );
      if (!allowed) return fail("Essa cotação está atribuída a outra pessoa da equipe.");
      const payment =
        request.payment_methods.find(
          (method) => method.toLowerCase() === args.forma_pagamento.trim().toLowerCase(),
        ) ??
        fail(
          `O produtor aceita apenas: ${request.payment_methods.join(", ")}. Pergunte qual usar.`,
        );
      if (args.validade && args.validade < ctx.today)
        return fail("A validade da proposta não pode estar no passado.");
      const seen = new Set<string>();
      const items = args.itens.map((item) => {
        const requested =
          request.quote_request_items.find((ri) => ri.id === item.item_cotacao_id) ??
          fail("Um dos itens não pertence a essa cotação.");
        if (seen.has(requested.id)) return fail(`${requested.product_name} aparece duas vezes.`);
        seen.add(requested.id);
        return { requested, item };
      });
      const needsApproval = maybe(
        await ctx.db.rpc("proposal_needs_approval", { p_company: own.id, p_user: ctx.userId }),
      );
      const total =
        Math.round(
          (items.reduce((sum, { item }) => sum + item.quantidade * item.preco_unitario, 0) +
            args.frete) *
            100,
        ) / 100;
      const missing = request.quote_request_items.filter((ri) => !seen.has(ri.id));
      const payload: ActionPayload<"proposta"> = {
        p: {
          request_id: request.id,
          company_id: own.id,
          freight: args.frete,
          payment_method: payment,
          payment_terms: args.condicoes_pagamento?.trim() ?? "",
          delivery_days:
            args.prazo_entrega_dias === undefined ? "" : String(args.prazo_entrega_dias),
          valid_until: args.validade ?? "",
          notes: args.observacoes?.trim() ?? "",
          items: items.map(({ requested, item }) => ({
            request_item_id: requested.id,
            offered_product_name: item.produto_ofertado.trim(),
            brand: item.marca?.trim() ?? "",
            package: item.embalagem?.trim() ?? "",
            quantity_offered: item.quantidade,
            unit_price: item.preco_unitario,
            is_similar: item.similar ?? false,
          })),
        },
      };
      return proposal(
        "proposta",
        payload,
        [
          {
            label: "Cotação",
            value: `${request.producer_name} — ${request.city}/${request.state}`,
          },
          ...items.map(({ requested, item }) => ({
            label: requested.product_name,
            value: `${qty(item.quantidade, requested.unit)} de ${item.produto_ofertado.trim()}${
              item.similar ? " (similar)" : ""
            } a ${formatBRL(item.preco_unitario)} por ${requested.unit}${
              item.quantidade < Number(requested.quantity)
                ? ` — parcial, pedido ${qty(Number(requested.quantity), requested.unit)}`
                : ""
            }`,
          })),
          ...(missing.length
            ? [{ label: "Sem oferta", value: missing.map((ri) => ri.product_name).join(", ") }]
            : []),
          { label: "Frete", value: formatBRL(args.frete) },
          { label: "Total", value: formatBRL(total) },
          {
            label: "Pagamento",
            value: [payment, args.condicoes_pagamento?.trim()].filter(Boolean).join(" — "),
          },
          ...(args.prazo_entrega_dias !== undefined
            ? [{ label: "Prazo de entrega", value: `${args.prazo_entrega_dias} dias` }]
            : []),
          ...(args.validade ? [{ label: "Validade", value: formatDate(args.validade) }] : []),
          ...(args.observacoes?.trim()
            ? [{ label: "Observações", value: args.observacoes.trim() }]
            : []),
          {
            label: "Envio",
            value: needsApproval
              ? "Vai para aprovação da gestão antes de chegar ao produtor."
              : "Chega direto ao produtor.",
          },
        ],
        existing ? "Atualizar proposta enviada" : undefined,
      );
    },
  }),
  tool({
    name: "preparar_andamento_pedido",
    title: "Preparando o resumo do andamento",
    action: "andamento_pedido",
    description:
      "Monta o resumo da mudança de etapa de um pedido para a pessoa confirmar. A etapa deve estar entre as proximas_etapas de detalhar_pedido. Não altera o pedido.",
    profiles: ORDER_TEAM,
    schema: z.object({
      pedido_id: id,
      nova_etapa: z.enum(["em_separacao", "expedido", "disponivel_retirada"]),
      observacao: z.string().max(500).optional(),
    }),
    run: async (ctx, args) => {
      const order = await loadOrder(ctx, args.pedido_id);
      if (awaitsApproval(order))
        return fail("Esse pedido aguarda aprovação da gestão e ainda não pode avançar.");
      const next = nextCompanyStatuses(order.status, order.delivery_type);
      if (!next.includes(args.nova_etapa))
        return fail(
          next.length
            ? `A partir de "${ORDER_STATUS_LABELS[order.status]}", as etapas possíveis são: ${next
                .map((status) => ORDER_STATUS_LABELS[status])
                .join(", ")}.`
            : `Esse pedido está em "${orderSituationLabel(order)}" e não tem etapa a avançar pela revenda.`,
        );
      const payload: ActionPayload<"andamento_pedido"> = {
        order_id: order.id,
        status: args.nova_etapa,
        note: args.observacao?.trim() ?? "",
      };
      return proposal("andamento_pedido", payload, [
        {
          label: "Pedido",
          value: `${order.quote_requests?.producer_name ?? ""} — ${formatBRL(Number(order.total))}`,
        },
        { label: "Etapa atual", value: ORDER_STATUS_LABELS[order.status] },
        { label: "Nova etapa", value: ORDER_STATUS_LABELS[args.nova_etapa] },
        ...(payload.note ? [{ label: "Observação", value: payload.note }] : []),
      ]);
    },
  }),
  tool({
    name: "preparar_nota_cliente",
    title: "Preparando o resumo das observações",
    action: "nota_cliente",
    description:
      "Monta o resumo das observações de um cliente da carteira para a pessoa confirmar. O texto informado substitui as observações atuais: para acrescentar, envie o texto atual seguido do novo. Não salva nada.",
    profiles: COMMERCIAL,
    schema: z.object({
      cliente_id: id,
      observacoes: z.string().max(CLIENT_NOTES_LIMIT),
      empresa_id: company,
    }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const client =
        (await loadClients(ctx, own.id)).find((c) => c.client_id === args.cliente_id) ??
        fail("Cliente não encontrado na carteira que você pode ver.");
      const payload: ActionPayload<"nota_cliente"> = {
        company_id: own.id,
        client_id: client.client_id,
        notes: args.observacoes.trim(),
      };
      return proposal("nota_cliente", payload, [
        { label: "Cliente", value: client.producer_name },
        { label: "Observações atuais", value: client.notes?.trim() || "Nenhuma" },
        { label: "Observações depois", value: payload.notes || "Nenhuma (apaga o texto atual)" },
      ]);
    },
  }),
  tool({
    name: "preparar_visita",
    title: "Preparando o resumo da visita",
    action: "visita",
    description:
      "Monta o resumo de uma nova visita de campo a um cliente da carteira para a pessoa confirmar. Não agenda nada.",
    profiles: ["rtv", "gerente"],
    schema: z.object({
      cliente_id: id,
      data_hora: localMoment,
      objetivo: z.string().max(300).optional(),
      rtv_id: id
        .optional()
        .describe("Só a gestão indica outro responsável; sem informar, é a própria pessoa."),
      empresa_id: company,
    }),
    run: async (ctx, args) => {
      const own = companyOf(ctx, args.empresa_id);
      const client =
        (await loadClients(ctx, own.id)).find((c) => c.client_id === args.cliente_id) ??
        fail("Cliente não encontrado na carteira que você pode ver.");
      checkVisitMoment(args.data_hora, ctx);
      const rtv = await visitResponsible(ctx, own.id, args.rtv_id);
      const payload: ActionPayload<"visita"> = {
        company_id: own.id,
        client_id: client.client_id,
        scheduled_local: args.data_hora,
        purpose: args.objetivo?.trim() ?? "",
        rtv_id: rtv.id,
      };
      return proposal("visita", payload, [
        { label: "Cliente", value: client.producer_name },
        { label: "Quando", value: formatLocalDateTime(args.data_hora) },
        { label: "Responsável", value: rtv.name },
        ...(payload.purpose ? [{ label: "Objetivo", value: payload.purpose }] : []),
      ]);
    },
  }),
  tool({
    name: "preparar_alteracao_visita",
    title: "Preparando o resumo da alteração",
    action: "alteracao_visita",
    description:
      "Monta o resumo da mudança de data, objetivo ou responsável de uma visita ainda agendada, para a pessoa confirmar. Não altera a visita.",
    profiles: ["rtv", "gerente"],
    schema: z.object({
      visita_id: id,
      data_hora: localMoment,
      objetivo: z
        .string()
        .max(300)
        .optional()
        .describe("Sem informar, o objetivo atual é mantido."),
      rtv_id: id.optional(),
    }),
    run: async (ctx, args) => {
      const visit =
        maybe(
          await ctx.db
            .from("field_visits")
            .select(
              "id, company_id, producer_name, rtv_id, rtv_name, scheduled_for, status, purpose",
            )
            .eq("id", args.visita_id)
            .in("company_id", companyIds(ctx))
            .maybeSingle(),
        ) ?? fail("Visita não encontrada neste ambiente.");
      if (visit.status !== "agendada")
        return fail("Só visitas ainda agendadas podem ser alteradas.");
      checkVisitMoment(args.data_hora, ctx);
      const rtv = args.rtv_id
        ? await visitResponsible(ctx, visit.company_id, args.rtv_id)
        : { id: null, name: visit.rtv_name };
      const payload: ActionPayload<"alteracao_visita"> = {
        company_id: visit.company_id,
        visit_id: visit.id,
        scheduled_local: args.data_hora,
        purpose: args.objetivo?.trim() ?? visit.purpose,
        rtv_id: rtv.id,
      };
      return proposal("alteracao_visita", payload, [
        { label: "Cliente", value: visit.producer_name },
        { label: "Data atual", value: localText(visit.scheduled_for, ctx) },
        { label: "Nova data", value: formatLocalDateTime(args.data_hora) },
        { label: "Responsável", value: rtv.name },
        ...(payload.purpose ? [{ label: "Objetivo", value: payload.purpose }] : []),
      ]);
    },
  }),
];

function proposal<K extends ActionKind>(
  kind: K,
  payload: ActionPayload<K>,
  lines: ActionProposal["lines"],
  title?: string,
): ToolResult {
  return {
    output: {
      resumo_apresentado: true,
      instrucao:
        "O resumo apareceu na tela com os botões Confirmar ação e Cancelar. Nada foi executado. Diga em uma frase curta que a pessoa deve conferir e confirmar; não repita o resumo e não diga que foi feito.",
    },
    action: {
      kind,
      title: title ?? ACTION_LABELS[kind],
      lines,
      payload: payload as Record<string, unknown>,
    },
  };
}

async function loadReceivedQuote(ctx: AssistantContext, requestId: string, companyId: string) {
  const link = maybe(
    await ctx.db
      .from("quote_request_suppliers")
      .select("request_id")
      .eq("request_id", requestId)
      .eq("company_id", companyId)
      .maybeSingle(),
  );
  if (!link) return fail("Cotação não encontrada entre as que você pode ver.");
  const request =
    maybe(
      await ctx.db
        .from("quote_requests")
        .select("*, quote_request_items(*), proposals(*, proposal_items(*))")
        .eq("id", requestId)
        .maybeSingle(),
    ) ?? fail("Cotação não encontrada entre as que você pode ver.");
  // Only the company's own proposal, whatever else this account could read as a producer.
  const proposal = request.proposals.find((p) => p.company_id === companyId) ?? null;
  return { request, proposal };
}

function checkVisitMoment(local: string, ctx: AssistantContext) {
  const when = localToDate(local, ctx).getTime();
  if (Number.isNaN(when)) return fail("Informe uma data válida para a visita.");
  if (Math.abs(when - Date.now()) > 365 * 24 * 60 * 60 * 1000)
    return fail("Informe uma data de visita dentro de um ano.");
  return when;
}

async function visitResponsible(ctx: AssistantContext, companyId: string, rtvId?: string) {
  if (!rtvId || rtvId === ctx.userId) return { id: null, name: "Você" };
  if (ctx.profile !== "gerente") return fail("Só a gestão indica outro responsável pela visita.");
  const member =
    maybe(
      await ctx.db
        .from("company_members")
        .select("user_id, display_name")
        .eq("company_id", companyId)
        .eq("user_id", rtvId)
        .limit(1)
        .maybeSingle(),
    ) ?? fail("Essa pessoa não faz parte da equipe da empresa.");
  return { id: member.user_id, name: member.display_name };
}

/** Tools of one environment; a "preparar_*" tool is offered only where its action is allowed. */
export function toolsFor(profile: Profile) {
  return TOOLS.filter(
    (item) => item.profiles.includes(profile) && (!item.action || canPropose(profile, item.action)),
  );
}
