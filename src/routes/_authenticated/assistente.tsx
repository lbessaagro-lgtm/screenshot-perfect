import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { List, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { PageHeader } from "@/components/layout";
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
      <div className="border-b px-3 py-2">
        <h2 className="text-sm font-semibold">Conversas</h2>
        <p className="text-xs text-muted-foreground">
          Somente do ambiente {PROFILE_LABELS[profile]}.
        </p>
      </div>
      {isPending ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">Carregando…</p>
      ) : isError ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">
          Não foi possível carregar as conversas.
        </p>
      ) : threads.length === 0 ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">
          Nenhuma conversa ainda. Cada assunto fica guardado aqui para você voltar depois.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
          {threads.map((thread) => {
            const active = params.threadId === thread.id;
            return (
              <li
                key={thread.id}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] items-center",
                  active && "bg-secondary",
                )}
              >
                <Link
                  to="/assistente/$threadId"
                  params={{ threadId: thread.id }}
                  {...(onNavigate ? { onClick: onNavigate } : {})}
                  aria-current={active ? "page" : undefined}
                  className="min-w-0 px-3 py-2 hover:bg-secondary/70 focus-visible:bg-secondary focus-visible:outline-hidden"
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
                  className="mr-1 text-muted-foreground"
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
    <div className="flex h-[calc(100dvh-52px-2rem)] min-h-[520px] flex-col gap-3">
      <PageHeader
        trail={[{ label: "Meu Assistente" }]}
        title="Meu Assistente"
        eyebrow={`Ambiente ${PROFILE_LABELS[profile]}`}
        summary="consulta os seus dados e só executa uma ação depois da sua confirmação"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="lg:hidden"
              onClick={() => setListOpen(true)}
            >
              <List aria-hidden="true" />
              Conversas
            </Button>
            <Button asChild size="sm">
              <Link to="/assistente">
                <Plus aria-hidden="true" />
                Nova conversa
              </Link>
            </Button>
          </>
        }
      />
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="hidden min-h-0 flex-col rounded-sm border bg-card lg:flex">
          <ThreadList profile={profile} />
        </aside>
        <div className="flex min-h-0 min-w-0 flex-col">
          <Outlet />
        </div>
      </div>
      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent side="left" className="flex w-[300px] flex-col gap-0 p-0">
          <SheetTitle className="sr-only">Conversas com o assistente</SheetTitle>
          <SheetDescription className="sr-only">
            Escolha uma conversa anterior para continuar.
          </SheetDescription>
          <div className="flex min-h-0 flex-1 flex-col pt-8">
            <ThreadList profile={profile} onNavigate={() => setListOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
