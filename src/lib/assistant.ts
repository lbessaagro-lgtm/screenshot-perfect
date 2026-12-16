// What the assistant may do and the shape of a conversation. Shared by the server and the screen.
import { z } from "zod";

import type { Profile } from "@/lib/profiles";

export const ACTION_KINDS = [
  "cotacao",
  "recebimento",
  "estoque",
  "proposta",
  "andamento_pedido",
  "nota_cliente",
  "visita",
  "alteracao_visita",
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

export const ACTION_LABELS: Record<ActionKind, string> = {
  cotacao: "Enviar cotação",
  recebimento: "Registrar recebimento",
  estoque: "Registrar movimentação de estoque",
  proposta: "Enviar proposta",
  andamento_pedido: "Atualizar andamento do pedido",
  nota_cliente: "Salvar observações do cliente",
  visita: "Agendar visita",
  alteracao_visita: "Alterar visita",
};

/**
 * Actions each environment may ask the assistant to carry out, always after confirmation.
 * Accepting proposals and deciding approvals are not here on purpose: they stay on their screens.
 */
export const PROFILE_ACTIONS: Record<Profile, readonly ActionKind[]> = {
  produtor: ["cotacao", "recebimento", "estoque"],
  rtv: ["proposta", "nota_cliente", "visita", "alteracao_visita"],
  gerente: ["proposta", "andamento_pedido", "nota_cliente", "visita", "alteracao_visita"],
  revenda: ["proposta", "andamento_pedido", "nota_cliente"],
  logistica: ["andamento_pedido"],
};

export function canPropose(profile: Profile, kind: ActionKind) {
  return PROFILE_ACTIONS[profile].includes(kind);
}

export type ActionStatus = "pendente" | "executada" | "cancelada" | "falhou";
export const ACTION_STATUS_LABELS: Record<ActionStatus, string> = {
  pendente: "Aguardando sua confirmação",
  executada: "Executada",
  cancelada: "Cancelada",
  falhou: "Não executada",
};

export type ActionLink =
  | { screen: "cotacao" | "pedido" | "cotacao_recebida" | "pedido_revenda" | "visita"; id: string }
  | { screen: "estoque" | "clientes" };

export type TextPart = { type: "text"; text: string };
export type ToolPart = {
  type: "tool";
  id: string;
  name: string;
  title: string;
  state: "running" | "done" | "error";
  input: Record<string, unknown>;
  output?: string;
};
export type ActionPart = {
  type: "action";
  id: string;
  kind: ActionKind;
  title: string;
  lines: Array<{ label: string; value: string }>;
  payload: Record<string, unknown>;
  status: ActionStatus;
  /** What happened after confirming or cancelling. */
  result?: string;
  link?: ActionLink;
};
export type MessagePart = TextPart | ToolPart | ActionPart;
export type ChatMessage = { id: string; role: "user" | "assistant"; parts: MessagePart[] };

/** Lines the server sends while the assistant answers. */
export type StreamEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; part: ToolPart }
  | { type: "action"; part: ActionPart }
  | { type: "saved"; id: string }
  | { type: "error"; message: string };

const linkSchema = z.union([
  z.object({
    screen: z.enum(["cotacao", "pedido", "cotacao_recebida", "pedido_revenda", "visita"]),
    id: z.string(),
  }),
  z.object({ screen: z.enum(["estoque", "clientes"]) }),
]);
const partSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("tool"),
    id: z.string(),
    name: z.string(),
    title: z.string(),
    state: z.enum(["running", "done", "error"]),
    input: z.record(z.string(), z.unknown()),
    output: z.string().optional(),
  }),
  z.object({
    type: z.literal("action"),
    id: z.string(),
    kind: z.enum(ACTION_KINDS),
    title: z.string(),
    lines: z.array(z.object({ label: z.string(), value: z.string() })),
    payload: z.record(z.string(), z.unknown()),
    status: z.enum(["pendente", "executada", "cancelada", "falhou"]),
    result: z.string().optional(),
    link: linkSchema.optional(),
  }),
]);

/** Reads stored parts back, dropping anything that is not a known part. */
export function parseParts(value: unknown): MessagePart[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = partSchema.safeParse(item);
    return parsed.success ? [parsed.data as MessagePart] : [];
  });
}

/** Marks one summary as confirmed, cancelled or failed; a decided summary never changes again. */
export function decideAction(
  parts: readonly MessagePart[],
  actionId: string,
  status: Exclude<ActionStatus, "pendente">,
  result: string,
  link?: ActionLink,
): MessagePart[] {
  return parts.map((part) =>
    part.type === "action" && part.id === actionId && part.status === "pendente"
      ? { ...part, status, result, ...(link ? { link } : {}) }
      : part,
  );
}

/** A new summary replaces the ones still waiting, so only what is on screen can be confirmed. */
export function supersedePending(parts: readonly MessagePart[]): MessagePart[] {
  return parts.map((part) =>
    part.type === "action" && part.status === "pendente"
      ? { ...part, status: "cancelada", result: "Substituída por um novo resumo." }
      : part,
  );
}

export function hasPendingAction(parts: readonly MessagePart[]) {
  return parts.some((part) => part.type === "action" && part.status === "pendente");
}

/** What the model is told about an earlier message: its text and the fate of each summary. */
export function partsToModelText(parts: readonly MessagePart[]) {
  return parts
    .flatMap((part) => {
      if (part.type === "text") return part.text.trim() ? [part.text.trim()] : [];
      if (part.type === "tool")
        return [
          `[Consulta feita no sistema: ${part.title}${part.state === "error" ? " — não concluída" : ""}]`,
        ];
      const detail = part.lines.map((line) => `${line.label}: ${line.value}`).join("; ");
      const outcome = part.result ? ` Resultado: ${part.result}` : "";
      return [
        `[Resumo de ação apresentado — ${part.title} (${detail}). Situação: ${ACTION_STATUS_LABELS[part.status]}.${outcome}]`,
      ];
    })
    .join("\n\n");
}

export const MESSAGE_LIMIT = 4000;
export const THREAD_TITLE_LIMIT = 60;

export function threadTitle(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "Nova conversa";
  return clean.length > THREAD_TITLE_LIMIT ? `${clean.slice(0, THREAD_TITLE_LIMIT - 1)}…` : clean;
}

// ---- Payloads carried by a summary, exactly what runs after confirmation ----

const uuid = z.string().uuid();
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

export const ACTION_PAYLOADS = {
  cotacao: z.object({ p: z.record(z.string(), z.unknown()) }),
  recebimento: z.object({
    order_id: uuid,
    items: z.array(z.object({ order_item_id: uuid, quantity: z.number().positive() })).min(1),
    note: z.string(),
  }),
  estoque: z.object({
    kind: z.enum(["entrada", "saida"]),
    product_name: z.string().min(1),
    unit: z.string().min(1),
    quantity: z.number().positive(),
    occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    property_id: uuid.nullable(),
    note: z.string(),
  }),
  proposta: z.object({ p: z.record(z.string(), z.unknown()) }),
  andamento_pedido: z.object({
    order_id: uuid,
    status: z.enum(["em_separacao", "expedido", "disponivel_retirada"]),
    note: z.string(),
  }),
  nota_cliente: z.object({ company_id: uuid, client_id: uuid, notes: z.string() }),
  visita: z.object({
    company_id: uuid,
    client_id: uuid,
    scheduled_local: localDateTime,
    purpose: z.string(),
    rtv_id: uuid.nullable(),
  }),
  alteracao_visita: z.object({
    company_id: uuid,
    visit_id: uuid,
    scheduled_local: localDateTime,
    purpose: z.string(),
    rtv_id: uuid.nullable(),
  }),
} satisfies Record<ActionKind, z.ZodType>;

export type ActionPayload<K extends ActionKind> = z.infer<(typeof ACTION_PAYLOADS)[K]>;

/** "2026-12-20T14:30" as "20/12/2026 às 14:30", with no time-zone conversion. */
export function formatLocalDateTime(value: string) {
  const [date = "", time = ""] = value.split("T");
  const [y = "", m = "", d = ""] = date.split("-");
  return `${d}/${m}/${y} às ${time.slice(0, 5)}`;
}
