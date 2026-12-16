import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import markAsset from "@/assets/wefarm-mark.png.asset.json";
import { Composer } from "@/components/assistant/Composer";
import { Button } from "@/components/ui/button";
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
      <div className="min-h-0 flex-1 overflow-y-auto rounded-sm border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <img src={markAsset.url} alt="" width={343} height={256} className="h-9 w-auto" />
          <div>
            <h2 className="text-lg leading-6 font-semibold">Assistente WeFarm</h2>
            <p className="text-sm text-muted-foreground">
              Escreva ou grave um áudio. Ele responde com os dados do seu ambiente.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-x-6 gap-y-4 border-t pt-4 md:grid-cols-3">
          <section>
            <h3 className="text-sm font-semibold">1. Consulta e explica</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Localiza registros, resume pendências e explica o que cada situação significa. Só usa
              o que este ambiente pode ver.
            </p>
          </section>
          <section>
            <h3 className="text-sm font-semibold">2. Prepara ações para você confirmar</h3>
            <ul className="mt-1 list-disc pl-4 text-sm text-muted-foreground">
              {PROFILE_ACTIONS[profile].map((kind) => (
                <li key={kind}>{ACTION_LABELS[kind]}</li>
              ))}
            </ul>
            <p className="mt-1 text-sm text-muted-foreground">
              Antes de qualquer mudança aparece um resumo com “Confirmar ação” e “Cancelar”.
            </p>
          </section>
          <section>
            <h3 className="text-sm font-semibold">3. O que ele não faz</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Não aceita propostas, não aprova nem recusa, não inventa preços ou produtos e não
              substitui a orientação de um agrônomo.
            </p>
          </section>
        </div>

        <section className="mt-4 border-t pt-4">
          <h3 className="text-sm font-semibold">Exemplos para começar</h3>
          <p className="text-xs text-muted-foreground">
            Toque em um exemplo para levá-lo ao campo de mensagem; você pode alterar antes de
            enviar.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {SUGGESTIONS[profile].map((text) => (
              <Button
                key={text}
                variant="outline"
                size="sm"
                className="h-auto min-h-9 py-1.5 text-left whitespace-normal"
                onClick={() => setDraft((current) => ({ text, version: current.version + 1 }))}
              >
                {text}
              </Button>
            ))}
          </div>
        </section>
      </div>
      <div className="pt-3">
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
