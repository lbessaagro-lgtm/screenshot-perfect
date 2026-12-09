import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Check, MapPin, PackageSearch, Scale, Store, Truck, Wallet } from "lucide-react";
import { useEffect, useState } from "react";

import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "WeFarm — peça uma cotação, compare todas as propostas" },
      {
        name: "description",
        content:
          "A WeFarm conecta produtores rurais e revendas de insumos: descreva sua compra uma vez, receba propostas das empresas da região e compare antes de fechar.",
      },
      { property: "og:title", content: "WeFarm — peça uma cotação, compare todas as propostas" },
      {
        property: "og:description",
        content:
          "Descreva sua compra de insumos uma vez, receba propostas das revendas da região e compare antes de fechar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const STEPS = [
  { icon: MapPin, title: "Região", text: "Informe o município e o estado onde quer comprar." },
  { icon: PackageSearch, title: "Produtos", text: "Monte uma lista única, com quantidade e se aceita similares." },
  { icon: Wallet, title: "Condições", text: "Escolha o prazo de resposta e as formas de pagamento." },
  { icon: Truck, title: "Entrega ou retirada", text: "Receba na fazenda, em um endereço ou retire na revenda." },
  { icon: Store, title: "Fornecedores", text: "Selecione as empresas que atendem a região e envie." },
];

function ComparisonPreview() {
  const rows = [
    { item: "dna Cana Nutri · 400 L", a: "R$ 38,90", b: "R$ 36,40" },
    { item: "dna G4 · 200 L", a: "R$ 52,00", b: "Não ofertado" },
    { item: "dna Aderence Reduce · 40 L", a: "R$ 61,50", b: "R$ 64,00" },
  ];
  return (
    <div className="rounded-3xl border bg-card p-5 shadow-soft" aria-label="Exemplo ilustrativo de comparação">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">Comparar propostas</p>
        <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">Exemplo</span>
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm">
        <span />
        <span className="text-xs font-semibold text-muted-foreground">Revenda A</span>
        <span className="text-xs font-semibold text-muted-foreground">Revenda B</span>
        {rows.map((r) => (
          <div key={r.item} className="contents">
            <span className="min-w-0 truncate">{r.item}</span>
            <span className="font-medium">{r.a}</span>
            <span className={r.b === "Não ofertado" ? "w-fit rounded-md bg-warning px-1.5 text-xs leading-6 font-medium text-warning-foreground" : "font-medium"}>
              {r.b}
            </span>
          </div>
        ))}
        <span className="border-t pt-2.5 font-semibold">Total com frete</span>
        <span className="border-t pt-2.5 font-bold">R$ 28.720,00</span>
        <span className="border-t pt-2.5 font-bold">R$ 17.120,00</span>
      </div>
      <p className="mt-4 rounded-xl bg-warning px-3 py-2 text-xs font-medium text-warning-foreground">
        A Revenda B tem o menor total, mas deixou um produto de fora.
      </p>
    </div>
  );
}

function Index() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSignedIn(Boolean(data.session)));
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
        <Logo />
        {signedIn ? (
          <Button asChild size="sm">
            <Link to="/produtor">Abrir meu painel</Link>
          </Button>
        ) : (
          <Button asChild size="sm" variant="outline">
            <Link to="/auth">Entrar</Link>
          </Button>
        )}
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-8 pb-16 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
          <div>
            <p className="inline-flex rounded-full bg-accent px-3 py-1 text-xs font-semibold tracking-wide text-accent-foreground uppercase">
              Compras e gestão comercial do agro
            </p>
            <h1 className="mt-5 text-4xl leading-[1.05] font-extrabold text-balance sm:text-5xl lg:text-6xl">
              Peça uma vez. Compare todas as propostas.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Descreva os insumos de que precisa, receba respostas das revendas que atendem a sua região e veja
              lado a lado preço, frete, prazo e pagamento antes de fechar.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="h-12 px-6 text-base">
                <Link to="/auth" search={{ destino: "produtor" }}>
                  Quero comprar como produtor
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 px-6 text-base">
                <Link to="/auth" search={{ destino: "empresa" }}>
                  Quero vender pela minha empresa
                </Link>
              </Button>
            </div>
          </div>
          <ComparisonPreview />
        </section>

        <section className="bg-forest-gradient text-primary-foreground">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <h2 className="text-3xl font-bold">A cotação em cinco passos</h2>
            <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-2xl border border-primary-foreground/15 bg-primary-foreground/5 p-5">
                  <div className="flex items-center gap-3">
                    <span className="flex size-8 items-center justify-center rounded-full bg-lime text-sm font-bold text-lime-foreground">
                      {i + 1}
                    </span>
                    <s.icon className="size-5 text-lime" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
                  <p className="mt-1 text-sm text-primary-foreground/80">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-6 px-4 py-16 md:grid-cols-2">
          <div className="rounded-3xl border bg-card p-7">
            <Scale className="size-7 text-primary" aria-hidden="true" />
            <h2 className="mt-4 text-2xl font-bold">Para o produtor</h2>
            <ul className="mt-4 space-y-2.5 text-muted-foreground">
              {[
                "O município já basta para começar; cadastrar fazenda é opcional.",
                "Similares e respostas parciais ficam evidentes na comparação.",
                "Ao aceitar, você confere o destino e confirma o pedido.",
              ].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <Button asChild className="mt-6">
              <Link to="/auth" search={{ destino: "produtor" }}>Solicitar cotação</Link>
            </Button>
          </div>
          <div className="rounded-3xl border bg-card p-7">
            <Store className="size-7 text-primary" aria-hidden="true" />
            <h2 className="mt-4 text-2xl font-bold">Para a revenda</h2>
            <ul className="mt-4 space-y-2.5 text-muted-foreground">
              {[
                "As solicitações da sua região chegam direto à sua equipe.",
                "Responda com produto, quantidade, preço e condições.",
                "Cada empresa vê apenas a própria proposta.",
              ].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <Button asChild variant="outline" className="mt-6">
              <Link to="/auth" search={{ destino: "empresa" }}>Cadastrar minha empresa</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground">
          <Logo />
          <p>WeFarm — compras e gestão comercial do agronegócio</p>
        </div>
      </footer>
    </div>
  );
}
