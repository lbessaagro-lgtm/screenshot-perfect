// Browser side of the assistant: conversations, the streamed answer and what runs on confirmation.
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import {
  ACTION_PAYLOADS,
  decideAction,
  parseParts,
  threadTitle,
  type ActionLink,
  type ActionPart,
  type ActionStatus,
  type ChatMessage,
  type StreamEvent,
} from "@/lib/assistant";
import type { Profile } from "@/lib/profiles";
import { currentUserId } from "@/lib/queries";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Conversations of one environment, newest first; other environments keep their own list. */
export const assistantThreadsQuery = (profile: Profile) =>
  queryOptions({
    queryKey: ["assistant", "threads", profile],
    queryFn: async () => {
      const userId = await currentUserId();
      const { data, error } = await supabase
        .from("assistant_threads")
        .select("id, title, profile, updated_at")
        .eq("user_id", userId)
        .eq("profile", profile)
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });

export const assistantThreadQuery = (threadId: string) =>
  queryOptions({
    queryKey: ["assistant", "thread", threadId],
    queryFn: async () => {
      if (!UUID.test(threadId)) throw notFound();
      const [thread, messages] = await Promise.all([
        supabase
          .from("assistant_threads")
          .select("id, title, profile")
          .eq("id", threadId)
          .maybeSingle(),
        supabase
          .from("assistant_messages")
          .select("id, role, parts")
          .eq("thread_id", threadId)
          .order("created_at")
          .limit(500),
      ]);
      if (thread.error) throw thread.error;
      if (messages.error) throw messages.error;
      if (!thread.data) throw notFound();
      return {
        thread: thread.data,
        messages: messages.data.map((row): ChatMessage => ({
          id: row.id,
          role: row.role === "assistant" ? "assistant" : "user",
          parts: parseParts(row.parts),
        })),
      };
    },
  });

/** First message of a conversation, handed from the "new conversation" page to the thread page. */
const firstMessages = new Map<string, string>();
export function takeFirstMessage(threadId: string) {
  const text = firstMessages.get(threadId);
  firstMessages.delete(threadId);
  return text ?? null;
}

export async function createThread(profile: Profile, text: string) {
  const { data, error } = await supabase
    .from("assistant_threads")
    .insert({ profile, title: threadTitle(text) })
    .select("id")
    .single();
  if (error) throw new Error("Não foi possível abrir a conversa. Tente de novo.");
  firstMessages.set(data.id, text);
  return data.id;
}

export async function deleteThread(threadId: string) {
  const { error } = await supabase.from("assistant_threads").delete().eq("id", threadId);
  if (error) throw new Error("Não foi possível apagar a conversa.");
}

const pad = (value: number) => String(value).padStart(2, "0");
function localClock(now = new Date()) {
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return {
    offsetMinutes: now.getTimezoneOffset(),
    today,
    nowLocal: `${now.toLocaleDateString("pt-BR", { weekday: "long" })}, ${today} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

/** Sends one message and reports each piece of the answer as it arrives. */
export async function askAssistant(
  threadId: string,
  text: string,
  onEvent: (event: StreamEvent) => void,
  signal: AbortSignal,
) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sessão encerrada. Entre novamente.");
  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ threadId, text, ...localClock() }),
    signal,
  });
  if (!response.ok || !response.body) {
    const failure = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(failure?.message ?? "O assistente não respondeu. Tente de novo.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        onEvent(JSON.parse(line) as StreamEvent);
      } catch {
        // A broken line is skipped; the saved answer is reloaded at the end anyway.
      }
    }
    if (done) break;
  }
}

function message(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const text = String((error as { message: unknown }).message);
    if (text) return text;
  }
  return fallback;
}

type Outcome = { result: string; link?: ActionLink };

/**
 * Runs exactly what the summary showed, through the same database functions the screens use,
 * so every permission and business rule is checked again for the person confirming.
 */
async function execute(part: ActionPart, queryClient: QueryClient): Promise<Outcome> {
  const refresh = (...keys: unknown[][]) =>
    Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  switch (part.kind) {
    case "cotacao": {
      const { p } = ACTION_PAYLOADS.cotacao.parse(part.payload);
      const { data, error } = await supabase.rpc("create_quote_request", { p: p as Json });
      if (error) throw error;
      await refresh(["requests"]);
      return { result: "Cotação enviada às revendas.", link: { screen: "cotacao", id: data } };
    }
    case "recebimento": {
      const payload = ACTION_PAYLOADS.recebimento.parse(part.payload);
      const { error } = await supabase.rpc("register_order_receipt", {
        p_order_id: payload.order_id,
        p_items: payload.items,
        p_note: payload.note,
      });
      if (error) throw error;
      await refresh(["order", payload.order_id], ["orders"], ["stock"], ["requests"]);
      return {
        result: "Recebimento registrado e estoque atualizado.",
        link: { screen: "pedido", id: payload.order_id },
      };
    }
    case "estoque": {
      const payload = ACTION_PAYLOADS.estoque.parse(part.payload);
      const { error } = await supabase.rpc("register_stock_movement", {
        p_kind: payload.kind,
        p_product_name: payload.product_name,
        p_unit: payload.unit,
        p_quantity: payload.quantity,
        p_occurred_on: payload.occurred_on,
        // The database accepts no property; the generated type marks it as required text.
        p_property_id: payload.property_id as unknown as string,
        p_note: payload.note,
      });
      if (error) throw error;
      await refresh(["stock"]);
      return {
        result: payload.kind === "saida" ? "Saída registrada." : "Entrada registrada.",
        link: { screen: "estoque" },
      };
    }
    case "proposta": {
      const { p } = ACTION_PAYLOADS.proposta.parse(part.payload);
      const { data, error } = await supabase.rpc("submit_proposal", { p: p as Json });
      if (error) throw error;
      const saved = await supabase
        .from("proposals")
        .select("approval_status, request_id")
        .eq("id", data)
        .maybeSingle();
      await refresh(["company"], ["request"]);
      const requestId = saved.data?.request_id ?? String(p["request_id"] ?? "");
      return {
        result:
          saved.data?.approval_status === "pendente"
            ? "Proposta salva e enviada para aprovação da gestão."
            : "Proposta enviada ao produtor.",
        link: { screen: "cotacao_recebida", id: requestId },
      };
    }
    case "andamento_pedido": {
      const payload = ACTION_PAYLOADS.andamento_pedido.parse(part.payload);
      const { error } = await supabase.rpc("update_order_status", {
        p_order_id: payload.order_id,
        p_status: payload.status,
        p_note: payload.note,
      });
      if (error) throw error;
      await refresh(["order", payload.order_id], ["company"]);
      return {
        result: "Andamento do pedido atualizado.",
        link: { screen: "pedido_revenda", id: payload.order_id },
      };
    }
    case "nota_cliente": {
      const payload = ACTION_PAYLOADS.nota_cliente.parse(part.payload);
      const { error } = await supabase.rpc("update_company_client_notes", {
        p_client_id: payload.client_id,
        p_notes: payload.notes,
      });
      if (error) throw error;
      await refresh(["company", payload.company_id, "clients"]);
      return { result: "Observações do cliente salvas.", link: { screen: "clientes" } };
    }
    case "visita": {
      const payload = ACTION_PAYLOADS.visita.parse(part.payload);
      const { data, error } = await supabase.rpc("schedule_field_visit", {
        p_client_id: payload.client_id,
        p_scheduled_for: new Date(payload.scheduled_local).toISOString(),
        p_purpose: payload.purpose,
        ...(payload.rtv_id ? { p_rtv_id: payload.rtv_id } : {}),
      });
      if (error) throw error;
      await refresh(["company", payload.company_id, "visits"]);
      return { result: "Visita agendada.", link: { screen: "visita", id: data } };
    }
    case "alteracao_visita": {
      const payload = ACTION_PAYLOADS.alteracao_visita.parse(part.payload);
      const { error } = await supabase.rpc("update_field_visit", {
        p_visit_id: payload.visit_id,
        p_scheduled_for: new Date(payload.scheduled_local).toISOString(),
        p_purpose: payload.purpose,
        ...(payload.rtv_id ? { p_rtv_id: payload.rtv_id } : {}),
      });
      if (error) throw error;
      await refresh(["company", payload.company_id, "visits"], ["visit", payload.visit_id]);
      return { result: "Visita alterada.", link: { screen: "visita", id: payload.visit_id } };
    }
  }
}

async function storedAction(messageId: string, actionId: string) {
  const { data, error } = await supabase
    .from("assistant_messages")
    .select("parts")
    .eq("id", messageId)
    .maybeSingle();
  if (error || !data)
    throw new Error("Não foi possível conferir este resumo. Recarregue a página.");
  const parts = parseParts(data.parts);
  const part = parts.find((item) => item.type === "action" && item.id === actionId);
  if (!part || part.type !== "action" || part.status !== "pendente")
    throw new Error("Este resumo não está mais disponível para confirmação.");
  return { parts, part };
}

async function record(
  messageId: string,
  actionId: string,
  status: Exclude<ActionStatus, "pendente">,
  outcome: Outcome,
) {
  const { parts } = await storedAction(messageId, actionId);
  const { error } = await supabase
    .from("assistant_messages")
    .update({
      parts: decideAction(
        parts,
        actionId,
        status,
        outcome.result,
        outcome.link,
      ) as unknown as NonNullable<Json>,
    })
    .eq("id", messageId);
  if (error) throw new Error("A ação foi concluída, mas o histórico não pôde ser atualizado.");
}

/** Confirmation: runs the stored summary once, then writes down what happened. */
export async function confirmAction(messageId: string, actionId: string, queryClient: QueryClient) {
  // The stored copy is what runs, never what happens to be on screen.
  const { part } = await storedAction(messageId, actionId);
  let outcome: Outcome;
  let status: "executada" | "falhou" = "executada";
  try {
    outcome = await execute(part, queryClient);
  } catch (error) {
    status = "falhou";
    outcome = { result: message(error, "Não foi possível concluir a ação.") };
  }
  await record(messageId, actionId, status, outcome);
  return { status, result: outcome.result };
}

export async function cancelAction(messageId: string, actionId: string) {
  await record(messageId, actionId, "cancelada", {
    result: "Cancelada por você. Nada foi alterado.",
  });
}
