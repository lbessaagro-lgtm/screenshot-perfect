import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { PendingInvitations } from "@/components/company/PendingInvitations";
import { RouteError } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { pendingInvitationsQuery } from "@/lib/queries";
import { teamErrorMessage } from "@/lib/team";

export const Route = createFileRoute("/_authenticated/boas-vindas")({
  head: () => ({
    meta: [
      { title: "Escolha seu perfil — WeFarm" },
      { name: "description", content: "Defina como você vai usar a WeFarm." },
      { property: "og:title", content: "Escolha seu perfil — WeFarm" },
      { property: "og:description", content: "Defina como você vai usar a WeFarm." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(pendingInvitationsQuery),
  component: WelcomePage,
  errorComponent: RouteError,
});

const CHOICES = [
  {
    kind: "produtor",
    title: "Sou produtor rural",
    text: "Peço cotações, comparo propostas e acompanho meus pedidos.",
  },
  {
    kind: "revenda",
    title: "Represento uma revenda",
    text: "Cadastro a empresa, respondo cotações e gerencio a equipe.",
  },
] as const;

function WelcomePage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const choose = useMutation({
    mutationFn: async (kind: (typeof CHOICES)[number]["kind"]) => {
      const { error } = await supabase.rpc("choose_account_profile", { p_kind: kind });
      if (error) throw error;
      return kind;
    },
    onSuccess: async (kind) => {
      await client.invalidateQueries({ queryKey: ["companies"] });
      void navigate({ to: kind === "produtor" ? "/produtor" : "/empresa" });
    },
    onError: (error) => toast.error(teamErrorMessage(error, "Não foi possível salvar o perfil.")),
  });
  return (
    <div className="mx-auto max-w-2xl py-6">
      <h1 className="text-2xl font-semibold">Como você vai usar a WeFarm?</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        A escolha define o ambiente desta conta e não pode ser alterada depois. Se você foi
        convidado para a equipe de uma revenda, aceite o convite abaixo.
      </p>
      <div className="mt-5">
        <PendingInvitations />
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {CHOICES.map((choice) => (
          <li key={choice.kind} className="rounded-sm border bg-card p-4">
            <h2 className="text-lg font-semibold">{choice.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{choice.text}</p>
            <Button
              className="mt-4"
              disabled={choose.isPending}
              onClick={() => choose.mutate(choice.kind)}
            >
              Continuar
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
