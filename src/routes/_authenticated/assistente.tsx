import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { History, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Robot } from "@/components/assistant/Robot";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { assistantThreadsQuery, deleteThread } from "@/lib/assistant-client";
import { formatDateTime } from "@/lib/format";
import { PROFILE_LABELS, type Profile } from "@/lib/profiles";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace";

export const Route = createFileRoute("/_authenticated/assistente")({
  head: () => ({
    meta: [
      { title: "Meu Assistente — WeFarm" },
      {
        name: "description",
        content:
          "Converse por texto ou áudio com o assistente da WeFarm: consultas do seu ambiente e ações sempre com confirmação.",
      },
      { property: "og:title", content: "Meu Assistente — WeFarm" },
      {
        property: "og:description",
        content: "Consultas e ações da WeFarm por conversa, com confirmação antes de executar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AssistantLayout,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ThreadList({ profile, onNavigate }: { profile: Profile; onNavigate?: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const params = useParams({ strict: false });
  const { data: threads, isPending, isError } = useQuery(assistantThreadsQuery(profile));
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  const remove = useMutation({
    mutationFn: deleteThread,
    onSuccess: async (_, id) => {
      setRemoving(null);
      await queryClient.invalidateQueries({ queryKey: ["assistant", "threads"] });
      queryClient.removeQueries({ queryKey: ["assistant", "thread", id] });
      toast.success("Conversa apagada.");
      if (params.threadId === id) void navigate({ to: "/assistente" });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Não foi possível apagar a conversa."),
  });

  return (
    <nav aria-label="Conversas anteriores" className="flex min-h-0 flex-1 flex-col">
      <div className="px-5 pt-5 pb-3">
        <h2 className="text-base font-semibold">Conversas</h2>
        <p className="text-xs text-muted-foreground">Ambiente {PROFILE_LABELS[profile]}</p>
      </div>
      {isPending ? (
        <p className="px-5 py-3 text-sm text-muted-foreground">Carregando…</p>
      ) : isError ? (
        <p className="px-5 py-3 text-sm text-muted-foreground">
          Não foi possível carregar as conversas.
        </p>
      ) : threads.length === 0 ? (
        <p className="px-5 py-3 text-sm text-muted-foreground">
          Nenhuma conversa ainda. Elas ficam guardadas aqui.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
          {threads.map((thread) => {
            const active = params.threadId === thread.id;
            return (
              <li
                key={thread.id}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] items-center rounded-2xl transition-colors hover:bg-secondary/70",
                  active && "bg-secondary",
                )}
              >
                <Link
                  to="/assistente/$threadId"
                  params={{ threadId: thread.id }}
                  {...(onNavigate ? { onClick: onNavigate } : {})}
                  aria-current={active ? "page" : undefined}
                  className="min-w-0 rounded-2xl px-3 py-2 focus-visible:bg-secondary focus-visible:outline-hidden"
                >
                  <span className={cn("block truncate text-sm", active && "font-semibold")}>
                    {thread.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDateTime(thread.updated_at)}
                  </span>
                </Link>
                <Button
                  variant="ghost"
                  size="icon"
                  className="mr-1 rounded-full text-muted-foreground"
                  aria-label={`Apagar a conversa “${thread.title}”`}
                  onClick={() => setRemoving({ id: thread.id, title: thread.title })}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar esta conversa?</AlertDialogTitle>
            <AlertDialogDescription>
              “{removing?.title}” sai do seu histórico. O que já foi executado a partir dela
              (cotações, registros, visitas) continua valendo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (removing) remove.mutate(removing.id);
              }}
            >
              Apagar conversa
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </nav>
  );
}

function AssistantLayout() {
  const { profile } = useWorkspace();
  const [listOpen, setListOpen] = useState(false);
  if (!profile) return null;
  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem-2rem)] min-h-[520px] w-full max-w-3xl flex-col">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 pb-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Robot className="size-9" />
          <div className="min-w-0">
            <h1 className="truncate text-base leading-5 font-semibold">Meu Assistente</h1>
            <p className="truncate text-xs text-muted-foreground">{PROFILE_LABELS[profile]}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            onClick={() => setListOpen(true)}
          >
            <History aria-hidden="true" />
            <span className="max-sm:sr-only">Conversas</span>
          </Button>
          <Button
            asChild
            size="sm"
            className="rounded-full bg-assistant text-assistant-foreground hover:bg-assistant/90"
          >
            <Link to="/assistente">
              <Plus aria-hidden="true" />
              Nova<span className="max-sm:sr-only"> conversa</span>
            </Link>
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Outlet />
      </div>
      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent side="right" className="flex w-[320px] flex-col gap-0 p-0">
          <SheetTitle className="sr-only">Conversas com o assistente</SheetTitle>
          <SheetDescription className="sr-only">
            Escolha uma conversa anterior para continuar.
          </SheetDescription>
          <div className="flex min-h-0 flex-1 flex-col pt-4">
            <ThreadList profile={profile} onNavigate={() => setListOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
