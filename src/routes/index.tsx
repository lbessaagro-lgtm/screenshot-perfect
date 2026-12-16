import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import landscapeAsset from "@/assets/lavoura-continua.jpg.asset.json";
import heroAsset from "@/assets/campo-cana.jpg.asset.json";
import horizonteAsset from "@/assets/horizonte-lavoura.jpg.asset.json";
import comoFuncionaIcon from "@/assets/icone-como-funciona.png.asset.json";
import produtorIcon from "@/assets/icone-produtor.png.asset.json";
import revendaIcon from "@/assets/icone-revenda.png.asset.json";
import entregaAsset from "@/assets/entrega-fazenda.jpg.asset.json";
import ceuAsset from "@/assets/lavoura-ceu.jpg.asset.json";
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

const arrowLink =
  "group/link mt-5 inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline hover:underline-offset-4";
const navItem =
  "shrink-0 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-foreground";
const sectionTitle = "text-3xl leading-tight font-semibold tracking-[-0.025em] sm:text-[2.5rem]";
const arrow = "size-4 transition-transform duration-200 ease-out group-hover/link:translate-x-0.5";

const PRINCIPLES = [
  {
    title: "Uma lista única",
    text: "A compra é descrita uma vez e segue para todas as revendas escolhidas.",
  },
  {
    title: "Somente quem atende a região",
    text: "A cotação chega às empresas que entregam no município ou no estado informado.",
  },
  {
    title: "Propostas lado a lado",
    text: "Preço, frete, prazo e pagamento ficam na mesma tela antes da decisão.",
  },
];

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
      <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
      {children}
    </p>
  );
}

function CheckList({ items }: { items: string[] }) {
  return (
    <ul className="mt-8 border-b">
      {items.map((item) => (
        <li key={item} className="flex gap-3 border-t py-3.5 text-[15px] leading-6">
          <Check className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function GlassBubble({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useCursorDepth<HTMLDivElement>();
  return (
    <div ref={ref} className={`group/bubble ${className}`}>
      <div
        data-testid="landscape-bubble"
        className="rounded-[2rem] border border-background/65 bg-background/40 p-6 shadow-soft backdrop-blur-xl transition-transform duration-300 ease-out motion-safe:group-hover/bubble:scale-[1.008] sm:p-8"
        style={depth(4)}
      >
        {children}
      </div>
    </div>
  );
}

function ComparisonPreview() {
  const rows = [
    { item: "dna Cana Nutri", detail: "400 L", a: "R$ 38,90", b: "R$ 36,40" },
    { item: "dna G4", detail: "200 L", a: "R$ 52,00", b: null },
    { item: "dna Aderence Reduce", detail: "40 L", a: "R$ 61,50", b: "R$ 64,00" },
  ];
  const cols = "grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-3";
  return (
    <div
      className="overflow-hidden rounded-[2rem] border border-background/65 bg-background/45 text-sm shadow-soft backdrop-blur-xl"
      aria-label="Exemplo ilustrativo de comparação"
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-5 sm:px-5">
        <div>
          <p className="font-medium">Análise de propostas</p>
          <p className="mt-1 text-xs text-muted-foreground">3 produtos · 2 revendas</p>
        </div>
        <span className="rounded-full border px-2.5 py-1 text-xs whitespace-nowrap text-muted-foreground">
          Exemplo ilustrativo
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 px-4 py-5 sm:px-5">
        <div className="rounded-2xl border border-background/60 bg-background/35 p-4">
          <p className="text-xs font-medium text-muted-foreground">Revenda A</p>
          <p className="mt-3 text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
            Total com frete
          </p>
          <p className="mt-1 text-lg font-semibold tracking-[-0.02em] tabular-nums sm:text-xl">
            R$ 28.720,00
          </p>
          <p className="mt-2 text-xs text-muted-foreground">3 de 3 produtos</p>
        </div>
        <div className="relative rounded-2xl border border-primary/15 bg-primary/5 p-4">
          <p className="text-xs font-medium whitespace-nowrap text-primary">Revenda B</p>
          <span className="absolute -top-2.5 right-3 rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-primary-foreground">
            Menor total
          </span>
          <p className="mt-3 text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
            Total com frete
          </p>
          <p className="mt-1 text-lg font-semibold tracking-[-0.02em] text-primary tabular-nums sm:text-xl">
            R$ 17.120,00
          </p>
          <p className="mt-2 text-xs text-muted-foreground">2 de 3 produtos</p>
        </div>
      </div>

      <div className="border-t">
        <div className={`${cols} px-4 py-2.5 text-xs font-medium text-muted-foreground sm:px-5`}>
          <span>Produto</span>
          <span>Revenda A</span>
          <span>Revenda B</span>
        </div>
        {rows.map((r) => (
          <div key={r.item} className={`${cols} border-t px-4 py-3.5 sm:px-5`}>
            <span className="min-w-0">
              <span className="block text-[13px] leading-5">{r.item}</span>
              <span className="block text-xs text-muted-foreground">{r.detail}</span>
            </span>
            <span className="text-[13px] tabular-nums">{r.a}</span>
            {r.b ? (
              <span className="text-[13px] font-medium tabular-nums">{r.b}</span>
            ) : (
              <span className="text-xs text-muted-foreground">Não ofertado</span>
            )}
          </div>
        ))}
      </div>
      <p className="flex gap-2.5 border-t bg-background/25 px-4 py-3.5 text-[13px] leading-5 text-muted-foreground sm:px-5">
        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-caution" aria-hidden="true" />A
        Revenda B tem o menor total, mas deixou um produto de fora.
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
  const preview = useCursorDepth<HTMLDivElement>();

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
        <section ref={hero} className="group/hero relative isolate overflow-hidden">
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
                className="absolute -inset-3 h-[calc(100%+1.5rem)] w-[calc(100%+1.5rem)] max-w-none object-cover transition-transform duration-700 ease-out group-hover/hero:scale-[1.035] will-change-transform"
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

        <section className="group/sky relative isolate overflow-hidden bg-linear-to-b from-background via-background to-muted">
          {/* The same landscape carries the introduction into the ordering flow, without a white break. */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 -z-20 h-[1800px] [mask-image:linear-gradient(to_bottom,transparent,black_10%,black_82%,transparent)] lg:h-[1250px]"
          >
            <img
              src={ceuAsset.url}
              alt=""
              loading="lazy"
              width={1792}
              height={1008}
              className="absolute inset-0 size-full scale-[1.01] object-cover object-bottom transition-transform duration-700 ease-out group-hover/sky:scale-[1.04]"
            />
          </div>
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 -z-10 h-[1800px] bg-linear-to-b from-background via-background/55 via-45% to-muted lg:h-[1250px]"
          />
          <Reveal className="mx-auto grid max-w-7xl gap-10 px-4 pt-10 pb-28 sm:px-6 sm:pb-32 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16 lg:pt-14 lg:pb-32">
            <div>
              <Eyebrow>O que é a WeFarm</Eyebrow>
              <h2 className={`mt-5 max-w-xl ${sectionTitle}`}>
                Uma cotação, todas as revendas que atendem a sua região.
              </h2>
              <p className="mt-5 max-w-lg text-lg leading-7 text-foreground/70">
                A WeFarm conecta produtores rurais e revendas de insumos. O produtor descreve a
                compra uma única vez; as empresas da região respondem com preço, frete e condições.
              </p>
            </div>
            <dl className="self-start rounded-2xl border border-background/70 bg-background/35 px-6 shadow-soft backdrop-blur-xl">
              {PRINCIPLES.map((p, i) => (
                <div key={p.title} className={i ? "border-t py-5" : "py-5"}>
                  <dt className="font-medium">{p.title}</dt>
                  <dd className="mt-1 text-[15px] leading-6 text-muted-foreground">{p.text}</dd>
                </div>
              ))}
            </dl>
          </Reveal>

          <div
            id="como-funciona"
            className="mx-auto max-w-7xl scroll-mt-20 px-4 pb-20 sm:px-6 sm:pb-24"
          >
            <Reveal>
              <Eyebrow>Como funciona</Eyebrow>
              <h2 className={`mt-5 max-w-2xl ${sectionTitle}`}>
                Do pedido ao recebimento, em um só lugar.
              </h2>
            </Reveal>
            <Reveal className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-background/60 bg-background/40 shadow-soft backdrop-blur-xl md:grid-cols-3">
              <article className="group flex flex-col bg-card/35 backdrop-blur-xl">
                <div className="overflow-hidden">
                  <img
                    src={produtorAsset.url}
                    alt="Produtor consulta o celular ao lado do canavial"
                    loading="lazy"
                    width={1536}
                    height={1024}
                    className="aspect-16/9 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex flex-1 flex-col px-6 py-7">
                  <p className="text-xs font-medium text-muted-foreground">Produtor</p>
                  <h3 className="mt-2 text-lg font-semibold tracking-[-0.01em]">
                    O produtor pede a cotação
                  </h3>
                  <p className="mt-2.5 flex-1 text-[15px] leading-6 text-muted-foreground">
                    O município já basta para começar; cadastrar fazenda é opcional. A lista de
                    produtos é única, com quantidade e indicação de similares.
                  </p>
                  <Link to="/auth" search={{ destino: "produtor" }} className={arrowLink}>
                    Solicitar cotação
                    <ArrowRight className={arrow} aria-hidden="true" />
                  </Link>
                </div>
              </article>
              <article className="group flex flex-col bg-card/35 backdrop-blur-xl">
                <div className="overflow-hidden">
                  <img
                    src={revendaAsset.url}
                    alt="Funcionário de revenda confere o estoque de insumos"
                    loading="lazy"
                    width={1536}
                    height={1024}
                    className="aspect-16/9 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex flex-1 flex-col px-6 py-7">
                  <p className="text-xs font-medium text-muted-foreground">Revenda</p>
                  <h3 className="mt-2 text-lg font-semibold tracking-[-0.01em]">
                    As revendas respondem
                  </h3>
                  <p className="mt-2.5 flex-1 text-[15px] leading-6 text-muted-foreground">
                    As solicitações da região chegam direto à equipe da revenda, que responde com
                    produto, quantidade, preço e condições.
                  </p>
                  <Link to="/auth" search={{ destino: "empresa" }} className={arrowLink}>
                    Cadastrar minha empresa
                    <ArrowRight className={arrow} aria-hidden="true" />
                  </Link>
                </div>
              </article>
              <article className="group flex flex-col bg-card/35 backdrop-blur-xl">
                <div className="overflow-hidden">
                  <img
                    src={entregaAsset.url}
                    alt="Caminhão com insumos chega à porteira da fazenda"
                    loading="lazy"
                    width={1536}
                    height={1024}
                    className="aspect-16/9 w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex flex-1 flex-col px-6 py-7">
                  <p className="text-xs font-medium text-muted-foreground">Fechamento</p>
                  <h3 className="mt-2 text-lg font-semibold tracking-[-0.01em]">
                    O produtor compara e fecha
                  </h3>
                  <p className="mt-2.5 flex-1 text-[15px] leading-6 text-muted-foreground">
                    Ao aceitar uma proposta, o produtor confere o destino e confirma o pedido, com
                    entrega na fazenda ou retirada na revenda.
                  </p>
                  <a href="#comparacao" className={arrowLink}>
                    Ver um exemplo de comparação
                    <ArrowRight className={arrow} aria-hidden="true" />
                  </a>
                </div>
              </article>
            </Reveal>

            <Reveal className="mt-20">
              <h3 className="text-xl font-semibold tracking-[-0.015em]">
                A cotação em cinco passos
              </h3>
              <ol className="mt-8 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-5 lg:gap-x-0">
                {STEPS.map((s, i) => (
                  <li key={s.title}>
                    <div className="flex items-center gap-3" aria-hidden="true">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full border bg-background text-xs font-medium tabular-nums shadow-xs">
                        {i + 1}
                      </span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                    <h4 className="mt-4 font-semibold">{s.title}</h4>
                    <p className="mt-1.5 text-[15px] leading-6 text-muted-foreground lg:pr-6">
                      {s.text}
                    </p>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>

        <div
          ref={preview}
          data-testid="continuous-landscape"
          className="group/landscape relative isolate overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,transparent,black_12%,black_85%,transparent)]"
          >
            <img
              src={landscapeAsset.url}
              alt=""
              loading="lazy"
              width={1472}
              height={1104}
              className="absolute inset-0 size-full object-cover object-center transition-transform duration-700 ease-out motion-safe:group-hover/landscape:scale-[1.025]"
              style={depth(-6, 1.02)}
            />
            <div className="absolute inset-0 bg-linear-to-b from-background/60 via-background/20 to-background/15" />
          </div>
          <section id="comparacao" className="relative scroll-mt-20">
            <Reveal className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-20 sm:px-6 sm:py-24 lg:grid-cols-2 lg:gap-16">
              <GlassBubble>
                <Eyebrow>Para o produtor</Eyebrow>
                <h2 className={`mt-5 ${sectionTitle}`}>Compare antes de fechar.</h2>
                <p className="mt-5 max-w-lg text-lg leading-7 text-muted-foreground">
                  Todas as respostas chegam no mesmo formato, para que a diferença entre elas fique
                  evidente.
                </p>
                <CheckList
                  items={[
                    "O município já basta para começar; cadastrar fazenda é opcional.",
                    "Similares e respostas parciais ficam evidentes na comparação.",
                    "Ao aceitar, você confere o destino e confirma o pedido.",
                  ]}
                />
                <Button asChild size="lg" className="mt-8">
                  <Link to="/auth" search={{ destino: "produtor" }}>
                    Solicitar cotação
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </GlassBubble>
              <div className="will-change-transform" style={depth(-4)}>
                <ComparisonPreview />
              </div>
            </Reveal>
          </section>

          <section id="revendas" className="relative scroll-mt-20">
            <Reveal className="mx-auto grid max-w-7xl px-4 pt-4 pb-24 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:pt-8 lg:pb-28">
              <GlassBubble className="lg:col-start-2">
                <Eyebrow>Para a revenda</Eyebrow>
                <h2 className={`mt-5 ${sectionTitle}`}>Receba pedidos da sua região.</h2>
                <p className="mt-5 max-w-lg text-lg leading-7 text-muted-foreground">
                  Cadastre os municípios e estados atendidos e a sua equipe passa a receber as
                  cotações desses lugares.
                </p>
                <CheckList
                  items={[
                    "As solicitações da sua região chegam direto à sua equipe.",
                    "Responda com produto, quantidade, preço e condições.",
                    "Cada empresa vê apenas a própria proposta.",
                  ]}
                />
                <Button asChild size="lg" variant="outline" className="mt-8">
                  <Link to="/auth" search={{ destino: "empresa" }}>
                    Cadastrar minha empresa
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </GlassBubble>
            </Reveal>
          </section>
        </div>

        <section className="group/closing relative isolate overflow-hidden bg-muted">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 -z-10 h-[78%] [mask-image:linear-gradient(to_bottom,transparent,black_70%)]"
          >
            <img
              src={horizonteAsset.url}
              alt=""
              loading="lazy"
              width={1904}
              height={816}
              className="absolute inset-0 size-full scale-[1.01] object-cover object-bottom transition-transform duration-700 ease-out group-hover/closing:scale-[1.04]"
            />
          </div>
          <Reveal className="mx-auto flex max-w-3xl flex-col items-center px-4 pt-20 pb-72 text-center sm:px-6 sm:pt-24 sm:pb-96">
            <Eyebrow>Primeiros passos</Eyebrow>
            <h2 className={`mt-5 ${sectionTitle}`}>Comece pela primeira cotação.</h2>
            <p className="mt-4 max-w-lg text-lg leading-7 text-foreground/70">
              Crie a conta, informe a região e envie a lista de insumos. As revendas respondem
              dentro do prazo que você definir.
            </p>
            <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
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
          </Reveal>
        </section>
      </main>

      <footer>
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Logo />
            <nav
              className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground"
              aria-label="Rodapé"
            >
              <a href="#como-funciona" className="hover:text-foreground">
                Como funciona
              </a>
              <Link to="/auth" search={{ destino: "produtor" }} className="hover:text-foreground">
                Sou produtor
              </Link>
              <Link to="/auth" search={{ destino: "empresa" }} className="hover:text-foreground">
                Sou revenda
              </Link>
              <Link to="/auth" className="hover:text-foreground">
                Entrar
              </Link>
            </nav>
          </div>
          <div className="mt-8 border-t pt-6 text-[13px] leading-5 text-muted-foreground">
            <p>WeFarm — compras e gestão comercial do agronegócio.</p>
            <p className="mt-1.5 max-w-3xl">
              As fotos são ilustrativas. Os preços e as revendas do exemplo de comparação são
              fictícios e servem apenas para mostrar como a tela funciona.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
