import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { selectClass } from "@/components/fields";
import {
  DataTable,
  FilterField,
  PageHeader,
  RowActions,
  StatStrip,
  StatusTag,
  TabBar,
  Toolbar,
  recordCount,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { UNITS } from "@/lib/constants";
import { formatDate, formatQty } from "@/lib/format";
import { catalogQuery, myStockQuery, propertiesQuery } from "@/lib/queries";
import {
  STOCK_NOTE_LIMIT,
  buildStock,
  parseStockQuantity,
  stockKey,
  stockMovementError,
  type StockBalance,
} from "@/lib/stock";

const ABAS = ["saldo", "entradas", "saidas"] as const;
type Aba = (typeof ABAS)[number];

const HINTS: Record<Aba, string> = {
  saldo:
    "Quanto você tem de cada produto agora. Saldo = recebido em pedidos + entradas manuais − saídas.",
  entradas:
    "Tudo o que entrou. O que chega pelos pedidos entra sozinho quando você confirma o recebimento; o restante você registra em Registrar entrada.",
  saidas:
    "Tudo o que saiu do estoque, como aplicações na lavoura. Registre cada uso em Registrar saída para manter o saldo certo.",
};

export const Route = createFileRoute("/_authenticated/produtor/estoque")({
  validateSearch: (search: Record<string, unknown>): { aba?: Aba } => {
    const aba = ABAS.find((item) => item === search["aba"]);
    return aba ? { aba } : {};
  },
  head: () => ({
    meta: [
      { title: "Controle de estoque — WeFarm" },
      {
        name: "description",
        content: "Saldo, entradas e saídas dos insumos da sua fazenda em um só lugar.",
      },
      { property: "og:title", content: "Controle de estoque — WeFarm" },
      {
        property: "og:description",
        content: "Acompanhe o saldo de cada insumo e registre entradas e saídas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(myStockQuery),
      context.queryClient.ensureQueryData(propertiesQuery),
      context.queryClient.ensureQueryData(catalogQuery),
    ]);
  },
  component: ProducerStock,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Editor = { kind: "entrada" | "saida"; line?: StockBalance };

function ProducerStock() {
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const aba: Aba = Route.useSearch().aba ?? "saldo";
  const { data } = useSuspenseQuery(myStockQuery);
  const stock = buildStock(data.orders, data.movements);
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [removing, setRemoving] = useState<{ id: string; label: string } | null>(null);

  const wanted = search.trim().toLocaleLowerCase("pt-BR");
  const matches = (row: { product_name: string }) =>
    row.product_name.toLocaleLowerCase("pt-BR").includes(wanted);
  const balances = stock.balances.filter(matches);
  const entries = stock.entries.filter(matches);
  const exits = stock.exits.filter(matches);
  const available = stock.balances.filter((line) => line.balance > 0);
  const total = { saldo: stock.balances, entradas: stock.entries, saidas: stock.exits }[aba].length;
  const shown = { saldo: balances, entradas: entries, saidas: exits }[aba].length;

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("remove_stock_movement", { p_movement_id: id });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["stock"] });
      setRemoving(null);
      toast.success("Movimentação excluída.");
    },
    onError: (error) => toast.error(error.message || "Não foi possível excluir a movimentação."),
  });

  return (
    <div className="space-y-3">
      <PageHeader
        trail={[{ label: "Fazenda" }, { label: "Estoque" }]}
        title="Controle de estoque"
        summary="Saldo, entradas e saídas dos seus insumos."
        actions={
          <>
            <Button variant="outline" onClick={() => setEditor({ kind: "entrada" })}>
              <ArrowDownToLine aria-hidden="true" />
              Registrar entrada
            </Button>
            <Button onClick={() => setEditor({ kind: "saida" })} disabled={!available.length}>
              <ArrowUpFromLine aria-hidden="true" />
              Registrar saída
            </Button>
          </>
        }
      />
      <StatStrip
        stats={[
          { label: "Produtos com saldo", value: available.length },
          {
            label: "Produtos zerados",
            value: stock.balances.length - available.length,
            attention: stock.balances.length - available.length > 0,
          },
          { label: "Entradas registradas", value: stock.entries.length },
          { label: "Saídas registradas", value: stock.exits.length },
        ]}
      />
      <TabBar<Aba>
        label="Controle de estoque"
        value={aba}
        onChange={(key) => void navigate({ to: ".", search: key === "saldo" ? {} : { aba: key } })}
        tabs={[
          { key: "saldo", label: "Saldo atual", count: stock.balances.length },
          { key: "entradas", label: "Entradas", count: stock.entries.length },
          { key: "saidas", label: "Saídas", count: stock.exits.length },
        ]}
      />
      <p className="text-sm text-muted-foreground">{HINTS[aba]}</p>
      <Toolbar count={recordCount(shown, total)}>
        <FilterField label="Pesquisar produto" htmlFor="stock-search" className="sm:w-80">
          <Input
            id="stock-search"
            type="search"
            placeholder="Nome do produto"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </FilterField>
      </Toolbar>

      {aba === "saldo" ? (
        <DataTable
          caption="Saldo atual por produto"
          rows={balances}
          rowKey={(line) => line.key}
          empty={
            stock.balances.length
              ? "Nenhum produto com este nome."
              : "Seu estoque está vazio. Ele é preenchido quando você confirma o recebimento de um pedido ou registra uma entrada."
          }
          columns={[
            {
              key: "produto",
              header: "Produto",
              bare: true,
              cell: (line) => <span className="font-medium">{line.product_name}</span>,
            },
            { key: "unidade", header: "Unidade", cell: (line) => line.unit },
            {
              key: "pedidos",
              header: "Recebido em pedidos",
              align: "right",
              cell: (line) => <span className="tabular-nums">{formatQty(line.received)}</span>,
            },
            {
              key: "manuais",
              header: "Entradas manuais",
              align: "right",
              cell: (line) => <span className="tabular-nums">{formatQty(line.manual)}</span>,
            },
            {
              key: "saidas",
              header: "Saídas",
              align: "right",
              cell: (line) => <span className="tabular-nums">{formatQty(line.out)}</span>,
            },
            {
              key: "saldo",
              header: "Saldo",
              align: "right",
              cell: (line) => (
                <span className="font-semibold tabular-nums">
                  {formatQty(line.balance)} {line.unit}
                </span>
              ),
            },
            {
              key: "situacao",
              header: "Situação",
              cell: (line) =>
                line.balance > 0 ? (
                  <StatusTag tone="positive">Em estoque</StatusTag>
                ) : (
                  <StatusTag tone="warning">Zerado</StatusTag>
                ),
            },
            {
              key: "acao",
              header: "Ação",
              bare: true,
              align: "right",
              cell: (line) => (
                <RowActions>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={line.balance <= 0}
                    onClick={() => setEditor({ kind: "saida", line })}
                  >
                    Registrar saída
                  </Button>
                </RowActions>
              ),
            },
          ]}
        />
      ) : null}

      {aba === "entradas" ? (
        <DataTable
          caption="Entradas no estoque"
          rows={entries}
          rowKey={(entry) => entry.id}
          empty={
            stock.entries.length ? "Nenhuma entrada com este nome." : "Nenhuma entrada registrada."
          }
          columns={[
            {
              key: "data",
              header: "Data",
              cell: (entry) => (
                <span className="tabular-nums">
                  {entry.origin === "pedido"
                    ? new Date(entry.at).toLocaleDateString("pt-BR")
                    : formatDate(entry.at)}
                </span>
              ),
            },
            {
              key: "produto",
              header: "Produto",
              bare: true,
              cell: (entry) => <span className="font-medium">{entry.product_name}</span>,
            },
            {
              key: "quantidade",
              header: "Quantidade",
              align: "right",
              cell: (entry) => (
                <span className="font-medium tabular-nums">
                  {formatQty(entry.quantity)} {entry.unit}
                </span>
              ),
            },
            {
              key: "origem",
              header: "Origem",
              cell: (entry) =>
                entry.origin === "pedido" && entry.orderId ? (
                  <Link
                    to="/produtor/pedido/$id"
                    params={{ id: entry.orderId }}
                    className="underline underline-offset-2"
                  >
                    Pedido · {entry.supplier ?? "Revenda"}
                  </Link>
                ) : (
                  "Entrada manual"
                ),
            },
            { key: "obs", header: "Observação", cell: (entry) => entry.note ?? "—" },
            {
              key: "acao",
              header: "Ação",
              bare: true,
              align: "right",
              cell: (entry) =>
                entry.origin === "manual" ? (
                  <RowActions>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setRemoving({
                          id: entry.id,
                          label: `Entrada de ${formatQty(entry.quantity)} ${entry.unit} de ${entry.product_name}`,
                        })
                      }
                    >
                      Excluir
                    </Button>
                  </RowActions>
                ) : null,
            },
          ]}
        />
      ) : null}

      {aba === "saidas" ? (
        <DataTable
          caption="Saídas do estoque"
          rows={exits}
          rowKey={(exit) => exit.id}
          empty={stock.exits.length ? "Nenhuma saída com este nome." : "Nenhuma saída registrada."}
          columns={[
            {
              key: "data",
              header: "Data",
              cell: (exit) => <span className="tabular-nums">{formatDate(exit.at)}</span>,
            },
            {
              key: "produto",
              header: "Produto",
              bare: true,
              cell: (exit) => <span className="font-medium">{exit.product_name}</span>,
            },
            {
              key: "quantidade",
              header: "Quantidade",
              align: "right",
              cell: (exit) => (
                <span className="font-medium tabular-nums">
                  {formatQty(exit.quantity)} {exit.unit}
                </span>
              ),
            },
            {
              key: "propriedade",
              header: "Usado em",
              cell: (exit) => exit.property_name ?? "—",
            },
            { key: "obs", header: "Observação", cell: (exit) => exit.note ?? "—" },
            {
              key: "acao",
              header: "Ação",
              bare: true,
              align: "right",
              cell: (exit) => (
                <RowActions>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setRemoving({
                        id: exit.id,
                        label: `Saída de ${formatQty(exit.quantity)} ${exit.unit} de ${exit.product_name}`,
                      })
                    }
                  >
                    Excluir
                  </Button>
                </RowActions>
              ),
            },
          ]}
        />
      ) : null}

      <Dialog
        open={Boolean(editor)}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editor?.kind === "saida" ? "Registrar saída" : "Registrar entrada"}
            </DialogTitle>
            <DialogDescription>
              {editor?.kind === "saida"
                ? "Use quando aplicar ou retirar um produto do estoque. O saldo diminui."
                : "Use para produtos que você já tinha ou comprou fora da WeFarm. O que chega pelos pedidos entra sozinho."}
            </DialogDescription>
          </DialogHeader>
          {editor ? (
            <MovementForm
              key={`${editor.kind}-${editor.line?.key ?? ""}`}
              editor={editor}
              available={available}
              onClose={() => setEditor(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setRemoving(null);
        }}
      >
        <DialogContent className="w-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>Excluir movimentação?</DialogTitle>
            <DialogDescription>{removing?.label}. O saldo será recalculado.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={remove.isPending} onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (removing) remove.mutate(removing.id);
              }}
            >
              Excluir movimentação
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MovementForm({
  editor,
  available,
  onClose,
}: {
  editor: Editor;
  available: StockBalance[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: properties } = useSuspenseQuery(propertiesQuery);
  const { data: catalog } = useSuspenseQuery(catalogQuery);
  const today = new Date().toLocaleDateString("en-CA");
  const exit = editor.kind === "saida";
  const [lineKey, setLineKey] = useState(editor.line?.key ?? available[0]?.key ?? "");
  const [product, setProduct] = useState("");
  const [unit, setUnit] = useState<string>("L");
  const [quantity, setQuantity] = useState("");
  const [date, setDate] = useState(today);
  const [propertyId, setPropertyId] = useState("");
  const [note, setNote] = useState("");
  const line = available.find((item) => item.key === lineKey) ?? null;
  const chosen = exit
    ? { product: line?.product_name ?? "", unit: line?.unit ?? "" }
    : { product: product.trim(), unit };

  const save = useMutation({
    mutationFn: async () => {
      const amount = parseStockQuantity(quantity);
      if (amount === null) throw new Error("Informe uma quantidade maior que zero.");
      const { error } = await supabase.rpc("register_stock_movement", {
        p_kind: editor.kind,
        p_product_name: chosen.product,
        p_unit: chosen.unit,
        p_quantity: amount,
        p_occurred_on: date,
        // The database accepts no property; the generated type marks it as required text.
        p_property_id: (exit && propertyId ? propertyId : null) as unknown as string,
        p_note: note.trim(),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["stock"] });
      toast.success(exit ? "Saída registrada." : "Entrada registrada.");
      onClose();
    },
    onError: (error) => toast.error(error.message || "Não foi possível registrar."),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = stockMovementError(
      { kind: editor.kind, product: chosen.product, unit: chosen.unit, quantity, date, note },
      line?.balance ?? 0,
      today,
    );
    if (problem) {
      toast.error(problem);
      return;
    }
    save.mutate();
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3">
      {exit ? (
        <div className="space-y-1.5">
          <Label htmlFor="move-line">Produto</Label>
          <select
            id="move-line"
            className={selectClass}
            value={lineKey}
            onChange={(event) => setLineKey(event.target.value)}
          >
            {available.map((item) => (
              <option key={item.key} value={item.key}>
                {item.product_name} — saldo {formatQty(item.balance)} {item.unit}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="move-product">Produto</Label>
            <Input
              id="move-product"
              list="move-product-list"
              maxLength={160}
              value={product}
              onChange={(event) => {
                setProduct(event.target.value);
                const known = catalog.find((item) => item.name === event.target.value);
                if (known) setUnit(known.default_unit);
              }}
            />
            <datalist id="move-product-list">
              {[
                ...new Set([
                  ...available.map((i) => i.product_name),
                  ...catalog.map((i) => i.name),
                ]),
              ]
                .sort((a, b) => a.localeCompare(b, "pt-BR"))
                .map((name) => (
                  <option key={name} value={name} />
                ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="move-unit">Unidade</Label>
            <select
              id="move-unit"
              className={selectClass}
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
            >
              {[...new Set<string>([...UNITS, unit])].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="move-quantity">Quantidade{chosen.unit ? ` (${chosen.unit})` : ""}</Label>
          <Input
            id="move-quantity"
            inputMode="decimal"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
          {exit && line ? (
            <p className="text-xs text-muted-foreground">
              Saldo disponível: {formatQty(line.balance)} {line.unit}
            </p>
          ) : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="move-date">Data</Label>
          <Input
            id="move-date"
            type="date"
            max={today}
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
      </div>
      {exit && properties.length ? (
        <div className="space-y-1.5">
          <Label htmlFor="move-property">Usado em (opcional)</Label>
          <select
            id="move-property"
            className={selectClass}
            value={propertyId}
            onChange={(event) => setPropertyId(event.target.value)}
          >
            <option value="">Não informar</option>
            {properties.map((property) => (
              <option key={property.id} value={property.id}>
                {property.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="move-note">Observação (opcional)</Label>
        <Textarea
          id="move-note"
          rows={2}
          maxLength={STOCK_NOTE_LIMIT}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {exit ? "Registrar saída" : "Registrar entrada"}
        </Button>
      </div>
    </form>
  );
}
