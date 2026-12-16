import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { DataTable, RowActions, StatusTag } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { formatDateTime, hoursLeft } from "@/lib/format";
import type { MyRequest } from "@/lib/queries";

/** Proposals the producer can still accept: released, sent and inside their validity. */
export function acceptableProposals(request: MyRequest, today: string) {
  return request.status === "aberta"
    ? request.proposals.filter(
        (p) => p.status === "enviada" && (!p.valid_until || p.valid_until >= today),
      ).length
    : 0;
}

export function requestSituation(request: MyRequest, acceptable: number) {
  const left = hoursLeft(request.expires_at);
  if (request.status === "aceita") return "Proposta aceita";
  if (request.status === "cancelada") return "Cancelada";
  if (left > 0) return `Respostas por mais ${left} h`;
  return acceptable > 0 ? "Aguardando sua análise" : "Encerrada sem proposta";
}

/** One list of the producer's quote requests; the caller decides which situation it shows. */
export function RequestsTable({
  caption,
  rows,
  today,
  empty,
}: {
  caption: string;
  rows: readonly MyRequest[];
  today: string;
  empty: string;
}) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(r) => r.id}
      empty={empty}
      columns={[
        {
          key: "enviada",
          header: "Enviada em",
          cell: (r) => <span className="tabular-nums">{formatDateTime(r.created_at)}</span>,
        },
        {
          key: "regiao",
          header: "Município",
          bare: true,
          cell: (r) => (
            <span className="font-medium">
              {r.city}/{r.state}
            </span>
          ),
        },
        {
          key: "produtos",
          header: "Produtos",
          className: "md:max-w-xs",
          cell: (r) => (
            <>
              {r.quote_request_items.length}{" "}
              {r.quote_request_items.length === 1 ? "produto" : "produtos"}
              <span className="block text-xs text-muted-foreground">
                {r.quote_request_items.map((i) => i.product_name).join(", ")}
              </span>
            </>
          ),
        },
        {
          key: "respostas",
          header: "Respostas",
          cell: (r) => {
            const responded = new Set(r.proposals.map((p) => p.company_id));
            return (
              <>
                <strong>
                  {responded.size} de {r.quote_request_suppliers.length}
                </strong>{" "}
                {r.quote_request_suppliers.length === 1
                  ? "revenda respondeu"
                  : "revendas responderam"}
                <ul className="mt-0.5 text-xs text-muted-foreground">
                  {r.quote_request_suppliers.map((s) => (
                    <li key={s.company_id}>
                      {s.companies?.name ?? "Revenda"}
                      {responded.has(s.company_id) ? " · respondeu" : " · aguardando"}
                    </li>
                  ))}
                </ul>
              </>
            );
          },
        },
        {
          key: "situacao",
          header: "Situação",
          cell: (r) => <StatusTag>{requestSituation(r, acceptableProposals(r, today))}</StatusTag>,
        },
        {
          key: "acao",
          header: "Ação",
          bare: true,
          align: "right",
          cell: (r) => {
            const canAccept = acceptableProposals(r, today);
            return (
              <RowActions>
                <Button asChild size="sm" variant={canAccept > 0 ? "default" : "outline"}>
                  <Link to="/produtor/cotacao/$id" params={{ id: r.id }}>
                    {canAccept > 0
                      ? `Comparar ${canAccept} ${canAccept === 1 ? "proposta" : "propostas"}`
                      : "Ver solicitação"}
                    <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </RowActions>
            );
          },
        },
      ]}
    />
  );
}
