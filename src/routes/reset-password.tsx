import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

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
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  // The emailed link opens this page with a recovery session; without one the form cannot work.
  useEffect(() => {
    const fromLink = window.location.hash.includes("type=recovery");
    void supabase.auth.getSession().then(({ data }) => {
      setReady(data.session || fromLink ? "ok" : "invalid");
    });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      toast.error("Não foi possível salvar a nova senha. Peça um novo link e tente de novo.");
      return;
    }
    toast.success("Senha atualizada.");
    void navigate({ to: "/produtor", replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col items-center bg-secondary/50 px-4 py-10">
      <Logo />
      <div className="mt-8 w-full max-w-md rounded-2xl border bg-card p-6 shadow-soft sm:p-8">
        <h1 className="text-2xl font-bold">Criar nova senha</h1>
        {ready === "invalid" ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Este link não é mais válido. Peça um novo em “Esqueci minha senha”.
          </p>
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
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={busy || ready !== "ok"}>
              Salvar senha
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
