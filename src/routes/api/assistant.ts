import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import type { StoredParts } from "@/lib/assistant.server";
import { MESSAGE_LIMIT, type StreamEvent } from "@/lib/assistant";
import {
  failureMessage,
  personFromRequest,
  prepareTurn,
  runTurn,
  saveAssistantMessage,
} from "@/lib/assistant.server";

const body = z.object({
  threadId: z.string().uuid(),
  text: z.string().trim().min(1).max(MESSAGE_LIMIT),
  offsetMinutes: z.number().int().min(-900).max(900),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  nowLocal: z.string().max(40),
});

const json = (status: number, message: string) =>
  Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

// Called only by the Assistente screen. The caller is identified by its own session token and
// every read runs under that person's access rules.
export const Route = createFileRoute("/api/assistant")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const person = await personFromRequest(request);
        if (!person) return json(401, "Sessão encerrada. Entre novamente.");
        const parsed = body.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return json(400, "Mensagem inválida.");
        const input = parsed.data;

        const setup = await prepareTurn(person.db, person.userId, input);
        if (!setup.ok) return json(setup.status, setup.message);

        const stored = await person.db.from("assistant_messages").insert({
          thread_id: input.threadId,
          role: "user",
          parts: [{ type: "text", text: input.text }] as unknown as StoredParts,
        });
        if (stored.error) {
          console.error("[assistente] salvar mensagem", stored.error.message);
          return json(500, "Não foi possível guardar a sua mensagem. Tente de novo.");
        }

        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const emit = (event: StreamEvent) => {
              try {
                controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
              } catch {
                // The person closed the page; the answer is still saved below.
              }
            };
            try {
              const parts = await runTurn(setup.ctx, setup.name, setup.history, input, emit);
              const id = await saveAssistantMessage(
                setup.ctx,
                input.threadId,
                setup.history,
                parts,
              );
              if (id) emit({ type: "saved", id });
              else
                emit({
                  type: "error",
                  message: "A resposta não pôde ser guardada no histórico.",
                });
            } catch (error) {
              emit({ type: "error", message: failureMessage(error) });
            }
            try {
              controller.close();
            } catch {
              // Already closed by the browser.
            }
          },
        });
        return new Response(stream, {
          headers: {
            "Content-Type": "application/x-ndjson; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
