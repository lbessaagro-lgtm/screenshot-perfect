import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Logo } from "@/components/brand/Logo";
import { selectClass } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";

type Destino = "produtor" | "empresa";
const DESTINO_KEY = "wefarm:destino";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { destino?: Destino } => {
    const d = s["destino"];
    return d === "produtor" || d === "empresa" ? { destino: d } : {};
  },
  head: () => ({
    meta: [
      { title: "Entrar — WeFarm" },
      {
        name: "description",
        content: "Entre ou crie sua conta na WeFarm para comprar ou vender insumos.",
      },
      { property: "og:title", content: "Entrar — WeFarm" },
      {
        property: "og:description",
        content: "Entre ou crie sua conta na WeFarm para comprar ou vender insumos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

type Mode = "entrar" | "criar" | "recuperar";

function GoogleG() {
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="18"
      height="18"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function AuthPage() {
  const { destino } = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("entrar");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [kind, setKind] = useState<"produtor" | "revenda" | "convite">(
    destino === "empresa" ? "revenda" : "produtor",
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  function goHome() {
    const stored = window.sessionStorage.getItem(DESTINO_KEY);
    // The signed-in area sends each account to the home of its own profile.
    void navigate({ to: stored === "empresa" ? "/empresa" : "/produtor", replace: true });
  }

  // Remember which entry the visitor chose, and leave this page if already signed in.
  useEffect(() => {
    if (destino) window.sessionStorage.setItem(DESTINO_KEY, destino);
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) goHome();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destino]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "entrar") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          toast.error(
            error.message.includes("Email not confirmed")
              ? "Confirme seu e-mail pelo link que enviamos antes de entrar."
              : "E-mail ou senha incorretos.",
          );
          return;
        }
        goHome();
      } else if (mode === "criar") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth`,
            data: {
              full_name: name.trim(),
              // Initial profile of the account; team profiles come only from a company's invitation.
              ...(kind === "convite" ? {} : { account_kind: kind }),
            },
          },
        });
        if (error) {
          toast.error(
            "Não foi possível criar a conta. Confira o e-mail e use uma senha com 8 caracteres ou mais.",
          );
          return;
        }
        if (data.session) goHome();
        else
          setNotice(
            "Enviamos um link de confirmação para o seu e-mail. Abra-o para ativar a conta.",
          );
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) toast.error("Não foi possível enviar o e-mail agora. Tente novamente.");
        else
          setNotice(
            "Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha.",
          );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setBusy(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: `${window.location.origin}/auth`,
    });
    if (result.error) {
      toast.error("Não foi possível entrar com o Google.");
      setBusy(false);
      return;
    }
    if (result.redirected) return;
    goHome();
  }

  const title =
    mode === "criar"
      ? "Crie sua conta"
      : mode === "recuperar"
        ? "Recuperar senha"
        : "Entre na WeFarm";
  const subtitle =
    destino === "empresa"
      ? "Para vender pela sua empresa e responder cotações."
      : "Para pedir cotações e comparar propostas.";

  return (
    <div className="min-h-screen bg-background">
      <div className="flex min-h-screen flex-col items-center px-4 py-10 lg:justify-center">
        <Link to="/" aria-label="WeFarm, página inicial">
          <Logo />
        </Link>
        <div className="mt-8 w-full max-w-md rounded-lg border bg-card p-6 sm:p-8">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>

          {notice ? (
            <p
              role="status"
              className="mt-5 rounded-md bg-accent px-4 py-3 text-sm text-accent-foreground"
            >
              {notice}
            </p>
          ) : null}

          {mode !== "recuperar" ? (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={busy}
                className="mt-6 flex h-10 w-full cursor-pointer items-center justify-center rounded-md border text-sm font-medium disabled:opacity-60"
                style={{
                  backgroundColor: "#FFFFFF",
                  borderColor: "#747775",
                  color: "#1F1F1F",
                  gap: 10,
                  padding: "0 12px",
                }}
              >
                <GoogleG />
                Continuar com o Google
              </button>
              <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                ou com e-mail
                <span className="h-px flex-1 bg-border" />
              </div>
            </>
          ) : (
            <div className="mt-6" />
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "criar" ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="account-kind">Como você vai usar a WeFarm?</Label>
                  <select
                    id="account-kind"
                    className={selectClass}
                    value={kind}
                    onChange={(e) => setKind(e.target.value as typeof kind)}
                  >
                    <option value="produtor">Comprar como produtor rural</option>
                    <option value="revenda">Cadastrar e administrar uma revenda</option>
                    <option value="convite">Entrar na equipe de uma revenda (fui convidado)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="name">Nome completo</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    autoComplete="name"
                  />
                </div>
              </>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
            </div>
            {mode !== "recuperar" ? (
              <div className="space-y-1.5">
                <Label htmlFor="password">Senha</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete={mode === "criar" ? "new-password" : "current-password"}
                />
              </div>
            ) : null}
            <Button type="submit" className="w-full" disabled={busy}>
              {mode === "criar" ? "Criar conta" : mode === "recuperar" ? "Enviar link" : "Entrar"}
            </Button>
          </form>

          <div className="mt-5 flex flex-wrap justify-between gap-2 text-sm">
            {mode === "entrar" ? (
              <>
                <button
                  type="button"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                  onClick={() => {
                    setMode("criar");
                    setNotice(null);
                  }}
                >
                  Criar uma conta
                </button>
                <button
                  type="button"
                  className="text-muted-foreground underline-offset-4 hover:underline"
                  onClick={() => {
                    setMode("recuperar");
                    setNotice(null);
                  }}
                >
                  Esqueci minha senha
                </button>
              </>
            ) : (
              <button
                type="button"
                className="font-medium text-primary underline-offset-4 hover:underline"
                onClick={() => {
                  setMode("entrar");
                  setNotice(null);
                }}
              >
                Já tenho conta
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
