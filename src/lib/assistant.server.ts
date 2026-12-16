// Runs one turn of the assistant: checks who is asking, lets the model consult the allowed tools
// and streams the answer. Nothing here writes business data; actions only become summaries.
import {
  GatewayError,
  PaymentRequiredError,
  RateLimitError,
  streamResponse,
} from "@lovable.dev/ai-gateway";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/integrations/supabase/types";

/** Shape the database column accepts for a list of parts. */
export type StoredParts = NonNullable<Json>;
import {
  ACTION_LABELS,
  PROFILE_ACTIONS,
  parseParts,
  partsToModelText,
  supersedePending,
  hasPendingAction,
  type ActionPart,
  type MessagePart,
  type StreamEvent,
  type ToolPart,
} from "@/lib/assistant";
import {
  ToolFailure,
  toolsFor,
  type AssistantContext,
  type AssistantTool,
} from "@/lib/assistant-tools.server";
import { PROFILES, PROFILE_LABELS, PROFILE_ROLE, profilesFor, type Profile } from "@/lib/profiles";

type Db = SupabaseClient<Database>;

const MODEL = "openai/gpt-6-astra";
const MAX_ROUNDS = 8;
const HISTORY_MESSAGES = 30;
const TOOL_OUTPUT_PREVIEW = 3000;

/** The signed-in person behind a request, with a database client that acts as them. */
export async function personFromRequest(request: Request) {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!url || !key || token.split(".").length !== 3) return null;
  const db: Db = createClient<Database>(url, key, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
      // Publishable keys are opaque: they travel as apikey, never as a bearer token.
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (error || !userId) return null;
  return { db, userId };
}

export type TurnInput = {
  threadId: string;
  text: string;
  offsetMinutes: number;
  today: string;
  nowLocal: string;
};

export type TurnSetup =
  | { ok: false; status: number; message: string }
  | { ok: true; ctx: AssistantContext; history: StoredMessage[]; name: string };

type StoredMessage = { id: string; role: string; parts: MessagePart[] };

/** Confirms the conversation belongs to the person and that its environment is still theirs. */
export async function prepareTurn(db: Db, userId: string, input: TurnInput): Promise<TurnSetup> {
  const today = new Date().toISOString().slice(0, 10);
  const [thread, kind, memberships, profile, messages] = await Promise.all([
    db.from("assistant_threads").select("id, profile").eq("id", input.threadId).maybeSingle(),
    db.from("account_profiles").select("kind").eq("user_id", userId).maybeSingle(),
    db
      .from("company_members")
      .select("company_id, role, companies(name)")
      .eq("user_id", userId)
      .lte("starts_on", today)
      .or(`ends_on.is.null,ends_on.gte.${today}`),
    db.from("profiles").select("full_name").eq("id", userId).maybeSingle(),
    db
      .from("assistant_messages")
      .select("id, role, parts")
      .eq("thread_id", input.threadId)
      .order("created_at", { ascending: false })
      .limit(HISTORY_MESSAGES),
  ]);
  if (thread.error || kind.error || memberships.error || messages.error) {
    console.error("[assistente] preparo", thread.error ?? kind.error ?? memberships.error);
    return { ok: false, status: 500, message: "Não foi possível abrir a conversa agora." };
  }
  if (!thread.data) return { ok: false, status: 404, message: "Conversa não encontrada." };
  const threadProfile = thread.data.profile;
  const active = PROFILES.find((item) => item === threadProfile);
  const allowed = profilesFor(kind.data?.kind ?? null, memberships.data);
  if (!active || !allowed.includes(active))
    return {
      ok: false,
      status: 403,
      message: "Esta conversa pertence a um ambiente que você não acessa mais.",
    };
  const companies =
    active === "produtor"
      ? []
      : memberships.data
          .filter((membership) => membership.role === PROFILE_ROLE[active])
          .map((membership) => ({
            id: membership.company_id,
            name: membership.companies?.name ?? "",
          }));
  return {
    ok: true,
    name: profile.data?.full_name ?? "",
    history: messages.data
      .map((row) => ({ id: row.id, role: row.role, parts: parseParts(row.parts) }))
      .reverse(),
    ctx: {
      db,
      userId,
      profile: active,
      companies,
      offsetMinutes: input.offsetMinutes,
      today: input.today,
    },
  };
}

const SCREENS: Record<Profile, string> = {
  produtor:
    "Painel de compras, Nova cotação, Minhas cotações, Meus pedidos, Estoque, Propriedades e Configurações pessoais",
  rtv: "Painel comercial, Minha carteira, Visitas de campo e Configurações pessoais",
  gerente:
    "Visão geral, Carteira de clientes, Agenda e visitas, Pedidos da revenda, Catálogo comercial, Gestão da equipe e Configurações",
  revenda:
    "Painel da revenda, Clientes, Pedidos e logística, Catálogo comercial, Equipe e Configurações da empresa",
  logistica: "Pedidos e logística e Configurações pessoais",
};

function instructions(ctx: AssistantContext, name: string, nowLocal: string) {
  const actions = PROFILE_ACTIONS[ctx.profile].map((kind) => ACTION_LABELS[kind].toLowerCase());
  return [
    "Você é o Assistente da WeFarm, plataforma brasileira que liga produtores rurais a revendas de insumos e suas equipes. Responda sempre em português do Brasil, de forma direta, organizada e didática, sem enrolação.",
    `Pessoa: ${name || "não informado"}. Ambiente ativo: ${PROFILE_LABELS[ctx.profile]}.${
      ctx.companies.length
        ? ` Empresa(s) deste ambiente: ${ctx.companies.map((c) => `${c.name} (id ${c.id})`).join("; ")}.`
        : ""
    } Data e hora locais da pessoa: ${nowLocal}.`,
    `Telas deste ambiente: ${SCREENS[ctx.profile]}. Ao orientar, cite a tela pelo nome.`,
    "Regras que você nunca quebra:",
    "1. Só afirme dados que vieram das ferramentas nesta conversa. Nunca invente produtos, preços, quantidades, prazos, saldos, revendas ou disponibilidade. Se faltar um dado, pergunte.",
    "2. Você só enxerga o que este ambiente permite. Não comente dados de outros ambientes, de outras empresas ou de concorrentes. Uma revenda nunca vê propostas de outras revendas.",
    `3. Ações que você pode preparar neste ambiente: ${actions.join(", ")}. Para isso use a ferramenta "preparar_*" correspondente: ela só mostra um resumo com os botões "Confirmar ação" e "Cancelar". A execução acontece apenas quando a pessoa aperta "Confirmar ação". Dizer "sim" ou "pode fazer" na conversa não executa nada: se a pessoa responder assim, peça que use o botão do resumo.`,
    '4. Nunca diga que uma ação foi feita, enviada ou registrada, a menos que o histórico mostre a situação "Executada". Depois de preparar um resumo, apenas peça a conferência em uma frase.',
    "5. Prepare um resumo por vez e só quando todos os dados necessários tiverem sido informados pela pessoa ou confirmados nas ferramentas. Se a pessoa pedir mudança, prepare um novo resumo completo.",
    "6. Você não aceita propostas, não aprova nem recusa propostas ou pedidos e não altera equipe, permissões, catálogo ou configurações. Explique em qual tela a pessoa faz isso.",
    "7. Ao comparar propostas, use somente os totais e marcações calculados pelo sistema. Explique diferenças de preço total, frete, prazo, pagamento, itens faltantes, parciais e similares, e diga qual tem menor total e qual cobre tudo, mas deixe a escolha com o produtor.",
    "8. Não dê recomendação agronômica (dose, mistura, indicação de produto para praga ou cultura). Oriente a procurar um profissional habilitado.",
    '9. Antes de uma cotação, identifique os produtos no catálogo e as revendas que atendem a região; mostre as opções e deixe a pessoa escolher. Datas relativas como "sexta-feira" devem ser convertidas com base na data local informada acima.',
    "No histórico, linhas entre colchetes são registros do sistema sobre consultas que você fez e resumos apresentados; confie nelas, mas consulte de novo antes de afirmar números atuais. Nunca escreva linhas entre colchetes nas suas respostas.",
    "Formato: frases curtas; use listas ou tabela simples quando houver vários registros; valores em reais (R$ 1.234,56) e datas em dd/mm/aaaa. Não mostre identificadores internos (ids) para a pessoa.",
  ].join("\n");
}

type FunctionCall = { call_id: string; name: string; arguments: string };
type Emit = (event: StreamEvent) => void;

/** Produces the assistant's message for one turn, emitting progress as it goes. */
export async function runTurn(
  ctx: AssistantContext,
  name: string,
  history: StoredMessage[],
  input: TurnInput,
  emit: Emit,
): Promise<MessagePart[]> {
  const tools = toolsFor(ctx.profile);
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const parts: MessagePart[] = [];
  type InputItem =
    | { role: "user" | "assistant"; content: string }
    | { type: "function_call"; call_id: string; name: string; arguments: string }
    | { type: "function_call_output"; call_id: string; output: string };
  const items: InputItem[] = [
    ...history.flatMap((message): InputItem[] => {
      const content = partsToModelText(message.parts);
      return content
        ? [{ role: message.role === "assistant" ? "assistant" : "user", content }]
        : [];
    }),
    { role: "user", content: input.text },
  ];

  const appendText = (delta: string) => {
    const last = parts.at(-1);
    if (last?.type === "text") last.text += delta;
    else parts.push({ type: "text", text: delta });
    emit({ type: "text", delta });
  };

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const stream = await streamResponse({
      model: MODEL,
      instructions: instructions(ctx, name, input.nowLocal),
      input: items,
      reasoning: { effort: "low" },
      tools: tools.map((tool) => ({
        type: "function" as const,
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
        strict: false,
      })),
    });
    const calls: FunctionCall[] = [];
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") appendText(event.delta);
      else if (event.type === "response.output_item.done" && event.item.type === "function_call")
        calls.push({
          call_id: event.item.call_id,
          name: event.item.name,
          arguments: event.item.arguments,
        });
    }
    if (!calls.length) return parts;

    for (const call of calls) {
      items.push({ type: "function_call", ...call });
      const output = await runTool(ctx, byName.get(call.name), call, parts, emit);
      items.push({ type: "function_call_output", call_id: call.call_id, output });
    }
  }
  appendText(
    "\n\nNão consegui concluir essa consulta em poucas etapas. Tente pedir uma coisa de cada vez.",
  );
  return parts;
}

async function runTool(
  ctx: AssistantContext,
  tool: AssistantTool | undefined,
  call: FunctionCall,
  parts: MessagePart[],
  emit: Emit,
) {
  let args: unknown = {};
  try {
    args = JSON.parse(call.arguments || "{}");
  } catch {
    args = {};
  }
  const part: ToolPart = {
    type: "tool",
    id: call.call_id,
    name: call.name,
    title: tool?.title ?? "Consulta",
    state: "running",
    input: args && typeof args === "object" ? (args as Record<string, unknown>) : {},
  };
  parts.push(part);
  emit({ type: "tool", part: { ...part } });

  let output: string;
  try {
    if (!tool) throw new ToolFailure("Essa consulta não existe neste ambiente.");
    if (tool.action && parts.some((item) => item.type === "action"))
      throw new ToolFailure("Já há um resumo aguardando confirmação nesta resposta. Um por vez.");
    const result = await tool.execute(ctx, args);
    output = JSON.stringify(result.output);
    part.state = "done";
    if (result.action) {
      const action: ActionPart = {
        type: "action",
        id: crypto.randomUUID(),
        status: "pendente",
        ...result.action,
      };
      parts.push(action);
      emit({ type: "action", part: action });
    }
  } catch (error) {
    if (!(error instanceof ToolFailure)) console.error("[assistente] ferramenta", call.name, error);
    output = JSON.stringify({
      erro:
        error instanceof ToolFailure
          ? error.message
          : "A consulta falhou. Diga à pessoa que não foi possível consultar agora.",
    });
    part.state = "error";
  }
  part.output =
    output.length > TOOL_OUTPUT_PREVIEW ? `${output.slice(0, TOOL_OUTPUT_PREVIEW)}…` : output;
  emit({ type: "tool", part: { ...part } });
  return output;
}

/** Saves the assistant's message; a new summary retires the ones still waiting before it. */
export async function saveAssistantMessage(
  ctx: AssistantContext,
  threadId: string,
  history: StoredMessage[],
  parts: MessagePart[],
) {
  if (parts.some((part) => part.type === "action")) {
    for (const message of history.filter((item) => hasPendingAction(item.parts))) {
      const { error } = await ctx.db
        .from("assistant_messages")
        .update({ parts: supersedePending(message.parts) as unknown as StoredParts })
        .eq("id", message.id);
      if (error) console.error("[assistente] resumo anterior", error.message);
    }
  }
  const saved = await ctx.db
    .from("assistant_messages")
    .insert({ thread_id: threadId, role: "assistant", parts: parts as unknown as StoredParts })
    .select("id")
    .single();
  if (saved.error) {
    console.error("[assistente] salvar resposta", saved.error.message);
    return null;
  }
  const touched = await ctx.db
    .from("assistant_threads")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", threadId);
  if (touched.error) console.error("[assistente] conversa", touched.error.message);
  return saved.data.id;
}

/** A failure in words the person can act on; details stay in the server log. */
export function failureMessage(error: unknown) {
  if (error instanceof PaymentRequiredError)
    return "Os créditos de IA deste espaço acabaram. Adicione créditos para voltar a usar o assistente.";
  if (error instanceof RateLimitError)
    return "O assistente recebeu muitos pedidos agora. Aguarde um instante e envie de novo.";
  if (error instanceof GatewayError) {
    console.error("[assistente] IA", error.code, error.httpStatus, error.ids, error.message);
    return "O assistente não conseguiu responder agora. Sua mensagem foi mantida; tente de novo em instantes.";
  }
  console.error("[assistente]", error);
  return "Algo deu errado ao responder. Tente de novo em instantes.";
}
