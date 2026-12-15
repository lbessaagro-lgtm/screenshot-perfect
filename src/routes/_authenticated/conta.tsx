import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { PendingInvitations } from "@/components/company/PendingInvitations";
import { RouteError } from "@/components/RouteStates";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { passwordChangeError } from "@/lib/account";
import { PROFILE_LABELS } from "@/lib/profiles";
import { pendingInvitationsQuery } from "@/lib/queries";
import { useWorkspace } from "@/lib/workspace";

export const Route = createFileRoute("/_authenticated/conta")({
  head: () => ({
    meta: [
      { title: "Conta — WeFarm" },
      { name: "description", content: "Atualize a senha da sua conta WeFarm com segurança." },
      { property: "og:title", content: "Conta — WeFarm" },
      {
        property: "og:description",
        content: "Atualize a senha da sua conta WeFarm com segurança.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(pendingInvitationsQuery),
  component: AccountPage,
  errorComponent: RouteError,
});

function AccountPage() {
  const { user } = Route.useRouteContext();
  const { profiles } = useWorkspace();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const validation = passwordChangeError(currentPassword, password, confirmation);
    if (validation) {
      toast.error(validation);
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({
      password,
      current_password: currentPassword,
    });
    setBusy(false);
    if (error) {
      toast.error(
        error.message.toLowerCase().includes("current password")
          ? "A senha atual não está correta."
          : "Não foi possível atualizar a senha. Tente novamente.",
      );
      return;
    }
    setCurrentPassword("");
    setPassword("");
    setConfirmation("");
    toast.success("Senha atualizada.");
  }

  return (
    <section className="max-w-3xl space-y-3">
      <PageHeader
        trail={[{ label: "Conta" }, { label: "Configurações pessoais" }]}
        title="Configurações pessoais"
      />
      <PendingInvitations />
      <dl className="grid gap-x-6 gap-y-2 rounded-sm border bg-card p-4 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
        <dt className="text-muted-foreground">E-mail de acesso</dt>
        <dd className="break-all">{user.email}</dd>
        <dt className="text-muted-foreground">
          {profiles.length === 1 ? "Perfil" : "Perfis autorizados"}
        </dt>
        <dd>
          {profiles.length
            ? profiles.map((profile) => PROFILE_LABELS[profile]).join(", ")
            : "Nenhum perfil definido"}
        </dd>
      </dl>
      <form onSubmit={handleSubmit} className="space-y-4 rounded-sm border bg-card p-4">
        <div>
          <h2 className="text-lg font-semibold">Senha</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Para trocar a senha, confirme primeiro a senha que você usa hoje.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="current-password">Senha atual</Label>
          <Input
            id="current-password"
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="account-new-password">Nova senha</Label>
          <Input
            id="account-new-password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">Use pelo menos 8 caracteres.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="account-password-confirmation">Repita a nova senha</Label>
          <Input
            id="account-password-confirmation"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={busy}>
          Salvar nova senha
        </Button>
      </form>
    </section>
  );
}
