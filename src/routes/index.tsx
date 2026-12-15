import { Link, createFileRoute } from "@tanstack/react-router";
import { Check, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

import heroAsset from "@/assets/campo-cana.jpg.asset.json";
import comoFuncionaIcon from "@/assets/icone-como-funciona.png.asset.json";
import produtorIcon from "@/assets/icone-produtor.png.asset.json";
import revendaIcon from "@/assets/icone-revenda.png.asset.json";
import entregaAsset from "@/assets/entrega-fazenda.jpg.asset.json";
import produtorAsset from "@/assets/produtor-campo.jpg.asset.json";
import revendaAsset from "@/assets/revenda-estoque.jpg.asset.json";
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
  { title: "Região", text: "Informe o município e o estado onde quer comprar." },
  { title: "Produtos", text: "Monte uma lista única, com quantidade e se aceita similares." },
  { title: "Condições", text: "Escolha o prazo de resposta e as formas de pagamento." },
  { title: "Entrega ou retirada", text: "Receba na fazenda, em um endereço ou retire na revenda." },
  { title: "Fornecedores", text: "Selecione as empresas que atendem a região e envie." },
];

const textLink = "font-semibold text-primary underline underline-offset-4 hover:no-underline";
const navItem =
  "-mb-px shrink-0 border-b-[3px] border-transparent px-1 py-3 text-base font-medium whitespace-nowrap hover:border-border";

function ComparisonPreview() {
  const rows = [
    { item: "dna Cana Nutri · 400 L", a: "R$ 38,90", b: "R$ 36,40" },
    { item: "dna G4 · 200 L", a: "R$ 52,00", b: "Não ofertado" },
    { item: "dna Aderence Reduce · 40 L", a: "R$ 61,50", b: "R$ 64,00" },
  ];
  return (
    <div className="rounded-lg border bg-card" aria-label="Exemplo ilustrativo de comparação">
      <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <p className="font-semibold">Comparar propostas</p>
        <span className="text-sm text-muted-foreground">Exemplo ilustrativo</span>
      </div>
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-3 px-5 py-4 text-sm">
        <span />
        <span className="font-semibold">Revenda A</span>
        <span className="font-semibold">Revenda B</span>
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
        <span className="border-t pt-3 font-semibold">Total com frete</span>
        <span className="border-t pt-3 text-base font-bold">R$ 28.720,00</span>
        <span className="border-t pt-3 text-base font-bold">R$ 17.120,00</span>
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

  const circles = [
    { label: "Sou produtor", img: produtorIcon.url, destino: "produtor" as const },
    { label: "Sou revenda", img: revendaIcon.url, destino: "empresa" as const },
  ];

  return (
    <div className="min-h-screen bg-background">
      <header>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Logo />
          {signedIn ? (
            <Button asChild>
              <Link to="/produtor">Abrir meu painel</Link>
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link to="/auth">Entrar</Link>
            </Button>
          )}
        </div>
        <div className="border-y">
          <nav
            className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-4 sm:px-6"
            aria-label="Seções"
          >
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
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
          <div className="relative isolate flex min-h-[460px] items-center overflow-hidden rounded-lg bg-ink sm:min-h-[520px]">
            <img
              src={heroAsset.url}
              alt=""
              fetchPriority="high"
              width={1792}
              height={1008}
              className="absolute inset-0 -z-20 size-full object-cover"
            />
            <div className="absolute inset-0 -z-10 bg-linear-to-r from-ink/80 via-ink/45 to-transparent" />
            <div className="max-w-2xl px-6 py-12 text-primary-foreground sm:px-12">
              <h1 className="text-4xl leading-tight font-bold text-balance sm:text-5xl">
                Peça uma vez. Compare todas as propostas.
              </h1>
              <p className="mt-5 max-w-xl text-lg">
                Descreva os insumos de que precisa, receba respostas das revendas que atendem a sua
                região e veja lado a lado preço, frete, prazo e pagamento antes de fechar.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button
                  asChild
                  size="lg"
                  className="bg-background text-foreground hover:bg-secondary"
                >
                  <Link to="/auth" search={{ destino: "produtor" }}>
                    Quero comprar como produtor
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-primary-foreground bg-transparent text-primary-foreground hover:bg-primary-foreground/15"
                >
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
              className="group w-24 text-center sm:w-40"
            >
              <img
                src={c.img}
                alt=""
                width={768}
                height={768}
                className="mx-auto size-24 object-contain sm:size-40"
              />
              <span className="mt-4 block font-semibold text-shortcut-foreground group-hover:underline sm:text-lg">
                {c.label}
              </span>
            </Link>
          ))}
          <a href="#como-funciona" className="group w-24 text-center sm:w-40">
            <img
              src={comoFuncionaIcon.url}
              alt=""
              width={768}
              height={768}
              className="mx-auto size-24 object-contain sm:size-40"
            />
            <span className="mt-4 block font-semibold text-shortcut-foreground group-hover:underline sm:text-lg">
              Como funciona
            </span>
          </a>
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6">
          <h2 className="max-w-4xl text-3xl font-bold sm:text-4xl">
            Uma cotação, todas as revendas que atendem a sua região.
          </h2>
          <p className="mt-4 max-w-3xl text-lg text-muted-foreground">
            A WeFarm conecta produtores rurais e revendas de insumos. O produtor descreve a compra
            uma única vez; as empresas da região respondem com preço, frete e condições.
          </p>
        </section>

        <section id="como-funciona" className="mx-auto max-w-7xl scroll-mt-4 px-4 sm:px-6">
          <div className="rounded-lg bg-secondary px-5 py-10 sm:px-10">
            <h2 className="text-3xl font-bold">Como funciona</h2>
            <div className="mt-8 grid gap-6 md:grid-cols-3">
              <article className="flex flex-col overflow-hidden rounded-lg border bg-card">
                <img
                  src={produtorAsset.url}
                  alt="Produtor consulta o celular ao lado do canavial"
                  loading="lazy"
                  width={1536}
                  height={1024}
                  className="aspect-16/9 w-full object-cover"
                />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-bold">O produtor pede a cotação</h3>
                  <p className="mt-3 flex-1 text-muted-foreground">
                    O município já basta para começar; cadastrar fazenda é opcional. A lista de
                    produtos é única, com quantidade e indicação de similares.
                  </p>
                  <Link to="/auth" search={{ destino: "produtor" }} className={`mt-5 ${textLink}`}>
                    Solicitar cotação
                  </Link>
                </div>
              </article>
              <article className="flex flex-col overflow-hidden rounded-lg border bg-card">
                <img
                  src={revendaAsset.url}
                  alt="Funcionário de revenda confere o estoque de insumos"
                  loading="lazy"
                  width={1536}
                  height={1024}
                  className="aspect-16/9 w-full object-cover"
                />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-bold">As revendas respondem</h3>
                  <p className="mt-3 flex-1 text-muted-foreground">
                    As solicitações da região chegam direto à equipe da revenda, que responde com
                    produto, quantidade, preço e condições.
                  </p>
                  <Link to="/auth" search={{ destino: "empresa" }} className={`mt-5 ${textLink}`}>
                    Cadastrar minha empresa
                  </Link>
                </div>
              </article>
              <article className="flex flex-col overflow-hidden rounded-lg border bg-card">
                <img
                  src={entregaAsset.url}
                  alt="Caminhão com insumos chega à porteira da fazenda"
                  loading="lazy"
                  width={1536}
                  height={1024}
                  className="aspect-16/9 w-full object-cover"
                />
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-bold">O produtor compara e fecha</h3>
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
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <h2 className="text-3xl font-bold">A cotação em cinco passos</h2>
          <ol className="mt-8 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t-[3px] border-primary pt-4">
                <span className="text-sm font-semibold text-muted-foreground">Passo {i + 1}</span>
                <h3 className="mt-1 text-lg font-bold">{s.title}</h3>
                <p className="mt-2 text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="comparacao" className="scroll-mt-4 border-y bg-secondary">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold">Para o produtor: compare antes de fechar</h2>
              <ul className="mt-6 space-y-3 text-lg">
                {[
                  "O município já basta para começar; cadastrar fazenda é opcional.",
                  "Similares e respostas parciais ficam evidentes na comparação.",
                  "Ao aceitar, você confere o destino e confirma o pedido.",
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <Check className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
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
          </div>
        </section>

        <section
          id="revendas"
          className="mx-auto grid max-w-7xl scroll-mt-4 items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2"
        >
          <img
            src={revendaAsset.url}
            alt="Estoque de uma revenda de insumos agrícolas"
            loading="lazy"
            width={1536}
            height={1024}
            className="aspect-3/2 w-full rounded-lg object-cover"
          />
          <div>
            <h2 className="text-3xl font-bold">Para a revenda: receba pedidos da sua região</h2>
            <ul className="mt-6 space-y-3 text-lg">
              {[
                "As solicitações da sua região chegam direto à sua equipe.",
                "Responda com produto, quantidade, preço e condições.",
                "Cada empresa vê apenas a própria proposta.",
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <Check className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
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
