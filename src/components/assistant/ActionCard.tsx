import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { StatusTag } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { ACTION_STATUS_LABELS, type ActionLink, type ActionPart } from "@/lib/assistant";
import { cancelAction, confirmAction } from "@/lib/assistant-client";

const linkClass = "text-sm font-medium underline underline-offset-2";

function RecordLink({ link }: { link: ActionLink }) {
  switch (link.screen) {
    case "cotacao":
      return (
        <Link to="/produtor/cotacao/$id" params={{ id: link.id }} className={linkClass}>
          Abrir a cotação
        </Link>
      );
    case "pedido":
      return (
        <Link to="/produtor/pedido/$id" params={{ id: link.id }} className={linkClass}>
          Abrir o pedido
        </Link>
      );
    case "cotacao_recebida":
      return (
        <Link to="/empresa/cotacao/$id" params={{ id: link.id }} className={linkClass}>
          Abrir a cotação
        </Link>
      );
    case "pedido_revenda":
      return (
        <Link to="/empresa/pedido/$id" params={{ id: link.id }} className={linkClass}>
          Abrir o pedido
        </Link>
      );
    case "visita":
      return (
        <Link to="/empresa/visita/$id" params={{ id: link.id }} className={linkClass}>
          Abrir a visita
        </Link>
      );
    case "estoque":
      return (
        <Link to="/produtor/estoque" className={linkClass}>
          Abrir o estoque
        </Link>
      );
    case "clientes":
      return (
        <Link to="/empresa/clientes" className={linkClass}>
          Abrir a carteira
        </Link>
      );
  }
}

/**
 * Summary of one action. It is the only place where the assistant's work turns into a change:
 * nothing runs until "Confirmar ação" is pressed here.
 */
export function ActionCard({
  part,
  messageId,
  threadId,
  locked,
}: {
  part: ActionPart;
  /** Null while the answer is still arriving and not yet saved. */
  messageId: string | null;
  threadId: string;
  locked: boolean;
}) {
  const queryClient = useQueryClient();
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: ["assistant", "thread", threadId] });
  const confirm = useMutation({
    mutationFn: async () => {
      if (!messageId) throw new Error("Aguarde o fim da resposta.");
      return confirmAction(messageId, part.id, queryClient);
    },
    onSuccess: async (outcome) => {
      await reload();
      if (outcome.status === "executada") toast.success(outcome.result);
      else toast.error(outcome.result);
    },
    onError: async (error) => {
      await reload();
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir a ação.");
    },
  });
  const cancel = useMutation({
    mutationFn: async () => {
      if (!messageId) throw new Error("Aguarde o fim da resposta.");
      await cancelAction(messageId, part.id);
    },
    onSettled: reload,
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Não foi possível cancelar."),
  });
  const working = confirm.isPending || cancel.isPending;
  const pending = part.status === "pendente";

  return (
    <section
      aria-label={`Resumo da ação: ${part.title}`}
      className="w-full max-w-xl overflow-hidden rounded-3xl border bg-card shadow-sm"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pt-4 pb-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-assistant">Confira antes de confirmar</p>
          <h3 className="text-base leading-6 font-semibold">{part.title}</h3>
        </div>
        <StatusTag
          tone={
            part.status === "executada"
              ? "positive"
              : part.status === "pendente"
                ? "warning"
                : part.status === "falhou"
                  ? "negative"
                  : "neutral"
          }
        >
          {ACTION_STATUS_LABELS[part.status]}
        </StatusTag>
      </header>
      <dl className="px-5 text-sm">
        {part.lines.map((line, index) => (
          <div
            key={`${line.label}-${index}`}
            className="grid gap-x-3 py-1 sm:grid-cols-[150px_minmax(0,1fr)]"
          >
            <dt className="text-muted-foreground">{line.label}</dt>
            <dd className="min-w-0 break-words">{line.value}</dd>
          </div>
        ))}
      </dl>
      <footer className="px-5 pt-3 pb-4">
        {pending ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="rounded-full bg-assistant px-4 text-assistant-foreground hover:bg-assistant/90"
              disabled={locked || working || !messageId}
              onClick={() => confirm.mutate()}
            >
              {confirm.isPending ? "Executando…" : "Confirmar ação"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="rounded-full px-4"
              disabled={locked || working || !messageId}
              onClick={() => cancel.mutate()}
            >
              Cancelar
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <p className="text-sm">{part.result ?? ACTION_STATUS_LABELS[part.status]}</p>
            {part.status === "executada" && part.link ? <RecordLink link={part.link} /> : null}
          </div>
        )}
      </footer>
    </section>
  );
}
