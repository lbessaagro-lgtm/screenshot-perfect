import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { newPasswordError } from "@/lib/account";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Nova senha — WeFarm" },
      { name: "description", content: "Defina uma nova senha para a sua conta WeFarm." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Nova senha — WeFarm" },
      { property: "og:description", content: "Defina uma nova senha para a sua conta WeFarm." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<"checking" | "ok" | "invalid">("checking");
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);

  // Only a recovery session may use this public page. Signed-in changes belong in Conta,
  // where the current password is required by the auth service.
  useEffect(() => {
    let fromRecoveryLink = window.location.hash.includes("type=recovery");
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) {
        fromRecoveryLink = true;
        setHasSession(true);
        setReady("ok");
      }
    });
    void supabase.auth.getSession().then(({ data: sessionData }) => {
      setHasSession(Boolean(sessionData.session));
      setReady(sessionData.session && fromRecoveryLink ? "ok" : "invalid");
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const validation = newPasswordError(password, confirmation);
    if (validation) {
      toast.error(validation);
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      toast.error("Não foi possível salvar a nova senha. Peça um novo link e tente de novo.");
      return;
    }
    toast.success("Senha atualizada.");
    const destination = window.sessionStorage.getItem("wefarm:destino");
    void navigate({ to: destination === "empresa" ? "/empresa" : "/produtor", replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col items-center bg-background px-4 py-10">
      <Link to="/" aria-label="WeFarm, página inicial">
        <Logo />
      </Link>
      <div className="mt-8 w-full max-w-md rounded-lg border bg-card p-6 sm:p-8">
        <h1 className="text-2xl font-semibold">Criar nova senha</h1>
        {ready === "invalid" ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-muted-foreground">
              {hasSession
                ? "Para trocar a senha desta conta conectada, confirme a senha atual na página Conta."
                : "Este link não é mais válido. Peça um novo em “Esqueci minha senha”."}
            </p>
            <Button asChild>
              <Link to={hasSession ? "/conta" : "/auth"}>
                {hasSession ? "Ir para Conta" : "Voltar para entrar"}
              </Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-password">Nova senha</Label>
              <Input
                id="new-password"
                type="password"
                minLength={8}
                required
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password-confirmation">Repita a nova senha</Label>
              <Input
                id="password-confirmation"
                type="password"
                minLength={8}
                required
                autoComplete="new-password"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={busy || ready !== "ok"}>
              Salvar senha
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
