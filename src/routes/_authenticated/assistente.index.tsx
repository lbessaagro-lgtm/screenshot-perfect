import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { Composer } from "@/components/assistant/Composer";
import { Robot } from "@/components/assistant/Robot";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ACTION_LABELS, PROFILE_ACTIONS } from "@/lib/assistant";
import { createThread } from "@/lib/assistant-client";
import type { Profile } from "@/lib/profiles";
import { useWorkspace } from "@/lib/workspace";

export const Route = createFileRoute("/_authenticated/assistente/")({
  component: NewConversation,
});

const SUGGESTIONS: Record<Profile, string[]> = {
  produtor: [
    "Quais cotações estão aguardando a minha escolha?",
    "Compare as propostas da minha última cotação.",
    "Quanto tenho de cada produto no estoque?",
    "Quero pedir uma nova cotação.",
  ],
  rtv: [
    "Quais cotações estão comigo para responder?",
    "Quais visitas tenho agendadas?",
    "Mostre os clientes da minha carteira.",
  ],
  gerente: [
    "Quais cotações ainda estão sem resposta?",
    "Quais pedidos estão na fila da logística?",
    "Quais visitas estão com relatório pendente?",
  ],
  revenda: [
    "Quais cotações recebemos e ainda não respondemos?",
    "Quais pedidos estão em andamento?",
    "Mostre os clientes da carteira.",
  ],
  logistica: ["Quais pedidos estão para separar?", "Quais pedidos já foram enviados?"],
};

function NewConversation() {
  const { profile } = useWorkspace();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [opening, setOpening] = useState(false);
  const [draft, setDraft] = useState({ text: "", version: 0 });
  if (!profile) return null;

  async function start(text: string) {
    if (!profile) return;
    setOpening(true);
    try {
      const threadId = await createThread(profile, text);
      void queryClient.invalidateQueries({ queryKey: ["assistant", "threads"] });
      await navigate({ to: "/assistente/$threadId", params: { threadId } });
    } catch (error) {
      setOpening(false);
      setDraft((current) => ({ text, version: current.version + 1 }));
      toast.error(error instanceof Error ? error.message : "Não foi possível abrir a conversa.");
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-2 py-6 text-center">
        <Robot floating className="size-20 shadow-lg" />
        <h2 className="mt-5 text-2xl leading-8 font-semibold">Olá! Como posso ajudar?</h2>
        <p className="mt-1.5 max-w-md text-[15px] leading-6 text-muted-foreground">
          Escreva ou fale comigo. Eu consulto os seus dados e só faço algo depois que você
          confirmar.
        </p>
        <div className="mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
          {SUGGESTIONS[profile].map((text) => (
            <button
              key={text}
              type="button"
              className="rounded-full border bg-card px-4 py-2 text-sm transition-colors hover:border-assistant hover:text-assistant focus-visible:border-assistant focus-visible:outline-hidden"
              onClick={() => setDraft((current) => ({ text, version: current.version + 1 }))}
            >
              {text}
            </button>
          ))}
        </div>
        <Dialog>
          <DialogTrigger className="mt-5 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
            O que eu posso fazer?
          </DialogTrigger>
          <DialogContent className="rounded-3xl sm:max-w-md">
            <DialogHeader>
              <DialogTitle>O que eu posso fazer</DialogTitle>
              <DialogDescription>
                Sempre dentro do que o seu ambiente permite ver.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 text-sm">
              <section>
                <h3 className="font-semibold">Consultar e explicar</h3>
                <p className="mt-0.5 text-muted-foreground">
                  Encontro registros, resumo pendências e explico cada situação.
                </p>
              </section>
              <section>
                <h3 className="font-semibold">Preparar ações para você confirmar</h3>
                <ul className="mt-0.5 list-disc pl-4 text-muted-foreground">
                  {PROFILE_ACTIONS[profile].map((kind) => (
                    <li key={kind}>{ACTION_LABELS[kind]}</li>
                  ))}
                </ul>
              </section>
              <section>
                <h3 className="font-semibold">O que eu não faço</h3>
                <p className="mt-0.5 text-muted-foreground">
                  Não aceito propostas, não aprovo nem recuso, não invento preços ou produtos e não
                  substituo um agrônomo.
                </p>
              </section>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <div className="pt-2">
        <Composer
          key={draft.version}
          status={opening ? "submitted" : "ready"}
          initialText={draft.text}
          onSend={(text) => void start(text)}
        />
      </div>
    </div>
  );
}
