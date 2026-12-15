import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { DataTable, RowActions, StatusTag } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { DELIVERY_LABELS } from "@/lib/constants";
import { formatBRL, formatDate } from "@/lib/format";
import { canRegisterReceipt, orderSituationLabel } from "@/lib/orders";
import type { MyOrder } from "@/lib/queries";

/** One list of the producer's orders; the caller decides which situation it shows. */
export function OrdersTable({
  caption,
  rows,
  empty,
}: {
  caption: string;
  rows: readonly MyOrder[];
  empty: string;
}) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(o) => o.id}
      empty={empty}
      columns={[
        {
          key: "revenda",
          header: "Revenda",
          bare: true,
          cell: (o) => <span className="font-medium">{o.companies?.name ?? "Revenda"}</span>,
        },
        { key: "modalidade", header: "Modalidade", cell: (o) => DELIVERY_LABELS[o.delivery_type] },
        { key: "destino", header: "Município", cell: (o) => `${o.city}/${o.state}` },
        {
          key: "data",
          header: "Data desejada",
          cell: (o) => (
            <span className="tabular-nums">
              {o.desired_date ? formatDate(o.desired_date) : "—"}
            </span>
          ),
        },
        {
          key: "situacao",
          header: "Situação",
          cell: (o) => <StatusTag>{orderSituationLabel(o)}</StatusTag>,
        },
        {
          key: "valor",
          header: "Valor",
          align: "right",
          cell: (o) => (
            <span className="font-medium tabular-nums">{formatBRL(Number(o.total))}</span>
          ),
        },
        {
          key: "acao",
          header: "Ação",
          bare: true,
          align: "right",
          cell: (o) => {
            const receive = canRegisterReceipt(o.status);
            return (
              <RowActions>
                <Button asChild size="sm" variant={receive ? "default" : "outline"}>
                  <Link to="/produtor/pedido/$id" params={{ id: o.id }}>
                    {receive ? "Confirmar recebimento" : "Acompanhar"}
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
