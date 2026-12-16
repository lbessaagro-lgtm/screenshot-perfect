import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Check, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

import heroAsset from "@/assets/campo-cana.jpg.asset.json";
import comoFuncionaIcon from "@/assets/icone-como-funciona.png.asset.json";
import produtorIcon from "@/assets/icone-produtor.png.asset.json";
import revendaIcon from "@/assets/icone-revenda.png.asset.json";
import entregaAsset from "@/assets/entrega-fazenda.jpg.asset.json";
import produtorAsset from "@/assets/produtor-campo.jpg.asset.json";
import revendaAsset from "@/assets/revenda-estoque.jpg.asset.json";
import { Logo } from "@/components/brand/Logo";
import { Reveal, depth, useCursorDepth } from "@/components/motion";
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
  { title: "Região", text: "Informe o município e o estado onde quer comprar." },
  { title: "Produtos", text: "Monte uma lista única, com quantidade e se aceita similares." },
  { title: "Condições", text: "Escolha o prazo de resposta e as formas de pagamento." },
  { title: "Entrega ou retirada", text: "Receba na fazenda, em um endereço ou retire na revenda." },
  { title: "Fornecedores", text: "Selecione as empresas que atendem a região e envie." },
];

const textLink =
  "font-medium text-primary underline decoration-primary/30 underline-offset-4 hover:decoration-primary";
const navItem =
  "shrink-0 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground";

function ComparisonPreview() {
  const rows = [
    { item: "dna Cana Nutri · 400 L", a: "R$ 38,90", b: "R$ 36,40" },
    { item: "dna G4 · 200 L", a: "R$ 52,00", b: "Não ofertado" },
    { item: "dna Aderence Reduce · 40 L", a: "R$ 61,50", b: "R$ 64,00" },
  ];
  return (
    <div
      className="overflow-hidden rounded-2xl border bg-card shadow-raised"
      aria-label="Exemplo ilustrativo de comparação"
    >
      <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <p className="font-medium">Comparar propostas</p>
        <span className="text-sm text-muted-foreground">Exemplo ilustrativo</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-3 px-5 py-4 text-sm">
        <span />
        <span className="font-medium">Revenda A</span>
        <span className="font-medium">Revenda B</span>
        {rows.map((r) => (
          <div key={r.item} className="contents">
            <span className="min-w-0 truncate text-muted-foreground">{r.item}</span>
            <span>{r.a}</span>
            <span
              className={
                r.b === "Não ofertado"
                  ? "w-fit rounded-sm bg-warning px-1.5 font-medium text-warning-foreground"
                  : undefined
              }
            >
              {r.b}
            </span>
          </div>
        ))}
        <span className="border-t pt-3 font-medium">Total com frete</span>
        <span className="border-t pt-3 text-base font-semibold tabular-nums">R$ 28.720,00</span>
        <span className="border-t pt-3 text-base font-semibold tabular-nums">R$ 17.120,00</span>
      </div>
      <p className="border-t bg-warning px-5 py-3 text-sm font-medium text-warning-foreground">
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

  const hero = useCursorDepth<HTMLElement>();

  const circles = [
    { label: "Sou produtor", img: produtorIcon.url, destino: "produtor" as const },
    { label: "Sou revenda", img: revendaIcon.url, destino: "empresa" as const },
  ];

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <Logo compact />
          <nav className="hidden gap-1 md:flex" aria-label="Seções">
            <a href="#como-funciona" className={navItem}>
              Como funciona
            </a>
            <a href="#comparacao" className={navItem}>
              Comparação
            </a>
            <a href="#revendas" className={navItem}>
              Para revendas
            </a>
          </nav>
          <div className="ml-auto">
            {signedIn ? (
              <Button asChild>
                <Link to="/produtor">Abrir painel</Link>
              </Button>
            ) : (
              <Button asChild variant="outline">
                <Link to="/auth">Entrar</Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main>
        <section ref={hero} className="relative isolate overflow-hidden">
          {/* The photo is part of the page: it fades into the white on the left and below. */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 right-0 -z-20 w-full [mask-image:linear-gradient(to_bottom,black_55%,transparent)] lg:w-[68%]"
          >
            <div className="absolute inset-0 lg:[mask-image:linear-gradient(to_right,transparent,black_42%)]">
              <img
                src={heroAsset.url}
                alt=""
                fetchPriority="high"
                width={1792}
                height={1008}
                className="absolute -inset-3 h-[calc(100%+1.5rem)] w-[calc(100%+1.5rem)] max-w-none object-cover will-change-transform"
                style={depth(-8, 1.03)}
              />
            </div>
          </div>
          <div className="absolute inset-0 -z-10 bg-background/80 lg:hidden" aria-hidden="true" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 hidden lg:block"
            style={{
              background:
                "radial-gradient(420px circle at var(--mx, 70%) var(--my, 35%), oklch(1 0 0 / 0.16), transparent 70%)",
            }}
          />
          <div className="mx-auto flex min-h-[520px] max-w-7xl items-center px-4 py-16 sm:px-6 lg:min-h-[600px]">
            <div className="max-w-xl motion-safe:animate-rise" style={depth(3)}>
              <p className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur-sm">
                <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                Cotações de insumos agrícolas
              </p>
              <h1 className="mt-5 text-4xl leading-[1.08] font-semibold tracking-[-0.03em] sm:text-[3.4rem]">
                Peça uma vez. Compare todas as propostas.
              </h1>
              <p className="mt-5 max-w-lg text-lg leading-7 text-muted-foreground">
                Descreva os insumos de que precisa, receba respostas das revendas que atendem a sua
                região e compare preço, frete, prazo e pagamento antes de fechar.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg">
                  <Link to="/auth" search={{ destino: "produtor" }}>
                    Quero comprar como produtor
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link to="/auth" search={{ destino: "empresa" }}>
                    Quero vender pela minha empresa
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <section
          className="mx-auto flex max-w-7xl flex-wrap justify-center gap-x-5 gap-y-8 px-4 py-12 sm:gap-x-12 sm:px-6"
          aria-label="Por onde começar"
        >
          {circles.map((c) => (
            <Link
              key={c.label}
              to="/auth"
              search={{ destino: c.destino }}
              className="group w-24 rounded-xl text-center sm:w-40"
            >
              <img
                src={c.img}
                alt=""
                width={768}
                height={768}
                className="mx-auto size-24 object-contain transition-transform duration-300 ease-out group-hover:-translate-y-1 sm:size-36"
              />
              <span className="mt-3 block font-medium text-shortcut-foreground group-hover:underline sm:text-base">
                {c.label}
              </span>
            </Link>
          ))}
          <a href="#como-funciona" className="group w-24 rounded-xl text-center sm:w-40">
            <img
              src={comoFuncionaIcon.url}
              alt=""
              width={768}
              height={768}
              className="mx-auto size-24 object-contain transition-transform duration-300 ease-out group-hover:-translate-y-1 sm:size-36"
            />
            <span className="mt-3 block font-medium text-shortcut-foreground group-hover:underline sm:text-base">
              Como funciona
            </span>
          </a>
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
          <Reveal>
            <h2 className="max-w-3xl text-3xl font-semibold tracking-[-0.025em] sm:text-4xl">
              Uma cotação, todas as revendas que atendem a sua região.
            </h2>
            <p className="mt-4 max-w-2xl text-lg leading-7 text-muted-foreground">
              A WeFarm conecta produtores rurais e revendas de insumos. O produtor descreve a compra
              uma única vez; as empresas da região respondem com preço, frete e condições.
            </p>
          </Reveal>
        </section>

        <section id="como-funciona" className="mx-auto max-w-7xl scroll-mt-20 px-4 sm:px-6">
          <Reveal className="rounded-3xl bg-muted px-5 py-10 sm:px-10">
            <h2 className="text-3xl font-semibold tracking-[-0.025em]">Como funciona</h2>
            <div className="mt-8 grid gap-6 md:grid-cols-3">
              <article className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-[box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-raised">
                <img
                  src={produtorAsset.url}
                  alt="Produtor consulta o celular ao lado do canavial"
                  loading="lazy"
                  width={1536}
                  height={1024}
                  className="aspect-16/9 w-full object-cover transition-transform duration-500 ease-out [mask-image:linear-gradient(to_bottom,black_70%,transparent)] group-hover:scale-[1.03]"
                />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-semibold">O produtor pede a cotação</h3>
                  <p className="mt-3 flex-1 text-muted-foreground">
                    O município já basta para começar; cadastrar fazenda é opcional. A lista de
                    produtos é única, com quantidade e indicação de similares.
                  </p>
                  <Link to="/auth" search={{ destino: "produtor" }} className={`mt-5 ${textLink}`}>
                    Solicitar cotação
                  </Link>
                </div>
              </article>
              <article className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-[box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-raised">
                <img
                  src={revendaAsset.url}
                  alt="Funcionário de revenda confere o estoque de insumos"
                  loading="lazy"
                  width={1536}
                  height={1024}
                  className="aspect-16/9 w-full object-cover transition-transform duration-500 ease-out [mask-image:linear-gradient(to_bottom,black_70%,transparent)] group-hover:scale-[1.03]"
                />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-semibold">As revendas respondem</h3>
                  <p className="mt-3 flex-1 text-muted-foreground">
                    As solicitações da região chegam direto à equipe da revenda, que responde com
                    produto, quantidade, preço e condições.
                  </p>
                  <Link to="/auth" search={{ destino: "empresa" }} className={`mt-5 ${textLink}`}>
                    Cadastrar minha empresa
                  </Link>
                </div>
              </article>
              <article className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-[box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-raised">
                <img
                  src={entregaAsset.url}
                  alt="Caminhão com insumos chega à porteira da fazenda"
                  loading="lazy"
                  width={1536}
                  height={1024}
                  className="aspect-16/9 w-full object-cover transition-transform duration-500 ease-out [mask-image:linear-gradient(to_bottom,black_70%,transparent)] group-hover:scale-[1.03]"
                />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-semibold">O produtor compara e fecha</h3>
                  <p className="mt-3 flex-1 text-muted-foreground">
                    Ao aceitar uma proposta, o produtor confere o destino e confirma o pedido, com
                    entrega na fazenda ou retirada na revenda.
                  </p>
                  <a href="#comparacao" className={`mt-5 ${textLink}`}>
                    Ver um exemplo de comparação
                  </a>
                </div>
              </article>
            </div>
          </Reveal>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <Reveal>
            <h2 className="text-3xl font-semibold tracking-[-0.025em]">
              A cotação em cinco passos
            </h2>
            <ol className="mt-8 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
              {STEPS.map((s, i) => (
                <li key={s.title} className="border-t pt-4">
                  <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-sm font-medium text-primary tabular-nums">
                    {i + 1}
                  </span>
                  <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
                  <p className="mt-2 text-muted-foreground">{s.text}</p>
                </li>
              ))}
            </ol>
          </Reveal>
        </section>

        <section id="comparacao" className="scroll-mt-20 border-y bg-muted">
          <Reveal className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-semibold tracking-[-0.025em]">
                Para o produtor: compare antes de fechar
              </h2>
              <ul className="mt-6 space-y-3 text-base">
                {[
                  "O município já basta para começar; cadastrar fazenda é opcional.",
                  "Similares e respostas parciais ficam evidentes na comparação.",
                  "Ao aceitar, você confere o destino e confirma o pedido.",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <Button asChild size="lg" className="mt-8">
                <Link to="/auth" search={{ destino: "produtor" }}>
                  Solicitar cotação
                </Link>
              </Button>
            </div>
            <ComparisonPreview />
          </Reveal>
        </section>

        <section id="revendas" className="scroll-mt-20">
          <Reveal className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2">
            <img
              src={revendaAsset.url}
              alt="Estoque de uma revenda de insumos agrícolas"
              loading="lazy"
              width={1536}
              height={1024}
              className="aspect-3/2 w-full rounded-3xl object-cover [mask-image:radial-gradient(120%_120%_at_30%_30%,black_55%,transparent)]"
            />
            <div>
              <h2 className="text-3xl font-semibold tracking-[-0.025em]">
                Para a revenda: receba pedidos da sua região
              </h2>
              <ul className="mt-6 space-y-3 text-base">
                {[
                  "As solicitações da sua região chegam direto à sua equipe.",
                  "Responda com produto, quantidade, preço e condições.",
                  "Cada empresa vê apenas a própria proposta.",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
              <Button asChild size="lg" variant="outline" className="mt-8">
                <Link to="/auth" search={{ destino: "empresa" }}>
                  Cadastrar minha empresa
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </Reveal>
        </section>
      </main>

      <footer>
        <div className="border-t">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 sm:px-6">
            <Logo />
            <nav className="flex flex-wrap gap-x-6 gap-y-2" aria-label="Rodapé">
              <Link to="/auth" search={{ destino: "produtor" }} className="hover:underline">
                Sou produtor
              </Link>
              <Link to="/auth" search={{ destino: "empresa" }} className="hover:underline">
                Sou revenda
              </Link>
              <Link to="/auth" className="hover:underline">
                Entrar
              </Link>
            </nav>
          </div>
        </div>
        <div className="bg-ink text-ink-foreground">
          <div className="mx-auto max-w-7xl px-4 py-6 text-sm sm:px-6">
            <p>WeFarm — compras e gestão comercial do agronegócio.</p>
            <p className="mt-2">
              As fotos são ilustrativas. Os preços e as revendas do exemplo de comparação são
              fictícios e servem apenas para mostrar como a tela funciona.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
