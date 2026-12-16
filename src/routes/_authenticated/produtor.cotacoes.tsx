import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { PageHeader, TabBar } from "@/components/layout";
import { RequestsTable, acceptableProposals } from "@/components/producer/RequestsTable";
import { Button } from "@/components/ui/button";
import { hoursLeft } from "@/lib/format";
import { requestStage, type RequestStage } from "@/lib/proposals";
import { myRequestsQuery } from "@/lib/queries";

const ABAS = ["recebendo", "decidir", "aceita", "encerrada"] as const;

const TABS: Record<RequestStage, { label: string; hint: string; empty: string }> = {
  recebendo: {
    label: "Abertas",
    hint: "Prazo de resposta em aberto. As revendas ainda podem enviar propostas e você já pode aceitar uma.",
    empty: "Nenhuma cotação com prazo de resposta aberto.",
  },
  decidir: {
    label: "Em análise",
    hint: "Prazo de resposta encerrado, com propostas válidas. Compare e aceite uma para gerar o pedido.",
    empty: "Nenhuma cotação aguardando análise.",
  },
  aceita: {
    label: "Aceitas",
    hint: "Cotações com proposta aceita. Cada uma gerou um pedido.",
    empty: "Você ainda não aceitou nenhuma proposta.",
  },
  encerrada: {
    label: "Encerradas",
    hint: "Cotações canceladas ou encerradas sem proposta válida.",
    empty: "Nenhuma cotação encerrada.",
  },
};

export const Route = createFileRoute("/_authenticated/produtor/cotacoes")({
  validateSearch: (search: Record<string, unknown>): { aba?: RequestStage } => {
    const aba = ABAS.find((item) => item === search["aba"]);
    return aba ? { aba } : {};
  },
  head: () => ({
    meta: [
      { title: "Cotações — WeFarm" },
      {
        name: "description",
        content: "Cotações por situação: abertas, em análise, aceitas e encerradas.",
      },
      { property: "og:title", content: "Cotações — WeFarm" },
      {
        property: "og:description",
        content: "Acompanhe cada cotação de insumos pela situação em que ela está.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(myRequestsQuery),
  component: ProducerRequests,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ProducerRequests() {
  const navigate = Route.useNavigate();
  const { data: requests } = useSuspenseQuery(myRequestsQuery);
  const today = new Date().toLocaleDateString("en-CA");
  const byStage = (stage: RequestStage) =>
    requests.filter(
      (r) =>
        requestStage({
          status: r.status,
          hoursLeft: hoursLeft(r.expires_at),
          acceptable: acceptableProposals(r, today),
        }) === stage,
    );
  const lists = {
    recebendo: byStage("recebendo"),
    decidir: byStage("decidir"),
    aceita: byStage("aceita"),
    encerrada: byStage("encerrada"),
  };
  const aba: RequestStage =
    Route.useSearch().aba ?? (lists.decidir.length ? "decidir" : "recebendo");

  return (
    <div className="space-y-3">
      <PageHeader
        trail={[{ label: "Compras", to: "/produtor" }, { label: "Cotações" }]}
        title="Cotações"
        summary="Cada aba mostra uma situação."
        actions={
          <Button asChild>
            <Link to="/produtor/cotacao/nova">
              <Plus aria-hidden="true" />
              Solicitar cotação
            </Link>
          </Button>
        }
      />
      <TabBar<RequestStage>
        label="Situação das cotações"
        value={aba}
        onChange={(key) => void navigate({ to: ".", search: { aba: key } })}
        tabs={ABAS.map((key) => ({ key, label: TABS[key].label, count: lists[key].length }))}
      />
      <p className="text-sm text-muted-foreground">{TABS[aba].hint}</p>
      <RequestsTable
        caption={`Cotações: ${TABS[aba].label}`}
        rows={lists[aba]}
        today={today}
        empty={TABS[aba].empty}
      />
    </div>
  );
}
