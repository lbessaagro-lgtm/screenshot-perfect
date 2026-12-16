import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ProductEditor, type CompanyProduct } from "@/components/catalog/ProductEditor";
import { selectClass } from "@/components/fields";
import {
  DataTable,
  FilterField,
  PageHeader,
  RowActions,
  StatusTag,
  Toolbar,
  recordCount,
} from "@/components/layout";
import { useProfileMemberships } from "@/lib/workspace";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { anyRoleAllows } from "@/lib/hierarchy";
import { formatBRL } from "@/lib/format";
import {
  catalogQuery,
  companyCatalogQuery,
  companyPermissionsQuery,
  myCompaniesQuery,
} from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/empresa/catalogo")({
  head: () => ({
    meta: [
      { title: "Catálogo da revenda — WeFarm" },
      {
        name: "description",
        content: "Gerencie produtos, embalagens, disponibilidade e preços próprios da sua revenda.",
      },
      { property: "og:title", content: "Catálogo da revenda — WeFarm" },
      {
        property: "og:description",
        content: "Produtos e preços comerciais privados da sua empresa.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    const memberships = await context.queryClient.ensureQueryData(myCompaniesQuery);
    await context.queryClient.ensureQueryData(catalogQuery);
    await Promise.all(
      memberships.flatMap((m) =>
        m.companies
          ? [
              context.queryClient.ensureQueryData(companyCatalogQuery(m.companies.id)),
              context.queryClient.ensureQueryData(companyPermissionsQuery(m.companies.id)),
            ]
          : [],
      ),
    );
  },
  component: CatalogPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});
function CatalogPage() {
  const { data: memberships } = useProfileMemberships();
  const [selected, setSelected] = useState("");
  const companies = memberships
    .flatMap((m) => (m.companies ? [m.companies] : []))
    .filter((c, i, all) => all.findIndex((a) => a.id === c.id) === i);
  const company = companies.find((c) => c.id === selected) ?? companies[0];
  if (!company)
    return (
      <div>
        <h1 className="text-2xl font-semibold">Catálogo comercial</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Você ainda não faz parte de uma empresa.
        </p>
      </div>
    );
  return (
    <div className="space-y-4">
      {companies.length > 1 ? (
        <div className="max-w-sm space-y-2">
          <Label htmlFor="catalog-company">Empresa</Label>
          <select
            id="catalog-company"
            className={selectClass}
            value={company.id}
            onChange={(e) => setSelected(e.target.value)}
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <CompanyCatalog
        key={company.id}
        companyId={company.id}
        companyName={company.name}
        roles={memberships.filter((m) => m.companies?.id === company.id).map((m) => m.role)}
      />
    </div>
  );
}
function CompanyCatalog({
  companyId,
  companyName,
  roles,
}: {
  companyId: string;
  companyName: string;
  roles: string[];
}) {
  const client = useQueryClient();
  const { data: permissions } = useSuspenseQuery(companyPermissionsQuery(companyId));
  const canEdit = anyRoleAllows(permissions, roles, "catalogo");
  const { data: products } = useSuspenseQuery(companyCatalogQuery(companyId));
  const { data: references } = useSuspenseQuery(catalogQuery);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("todos");
  const [editor, setEditor] = useState<{ product: CompanyProduct | null } | null>(null);
  const [removing, setRemoving] = useState<CompanyProduct | null>(null);
  const remove = useMutation({
    mutationFn: async (product: CompanyProduct) => {
      const { error } = await supabase
        .from("company_products")
        .delete()
        .eq("id", product.id)
        .eq("company_id", companyId)
        .select("id")
        .single();
      if (error) throw error;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["company", companyId, "catalog"] });
      setRemoving(null);
      toast.success("Produto excluído.");
    },
    onError: () => toast.error("Não foi possível excluir o produto."),
  });
  const filtered = products.filter(
    (p) =>
      `${p.name} ${p.brand} ${p.package}`
        .toLocaleLowerCase("pt-BR")
        .includes(search.trim().toLocaleLowerCase("pt-BR")) &&
      (status === "todos" || p.available === (status === "disponiveis")),
  );
  return (
    <>
      <PageHeader
        trail={[{ label: "Comercial", to: "/empresa" }, { label: "Catálogo comercial" }]}
        contextLabel={companyName}
        title="Catálogo comercial"
        summary={`${products.length} ${products.length === 1 ? "produto" : "produtos"} · ${
          products.filter((p) => p.available).length
        } disponíveis para venda`}
        actions={
          canEdit ? (
            <Button onClick={() => setEditor({ product: null })}>
              <Plus aria-hidden="true" />
              Adicionar produto
            </Button>
          ) : null
        }
      />
      <div className="mt-4 space-y-3">
        <Toolbar count={recordCount(filtered.length, products.length)}>
          <FilterField label="Pesquisar" htmlFor="catalog-search" className="sm:flex-1 sm:max-w-xl">
            <div className="relative">
              <Search
                className="absolute top-3 left-3 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="catalog-search"
                type="search"
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Produto, marca ou embalagem"
              />
            </div>
          </FilterField>
          <FilterField label="Disponibilidade" htmlFor="catalog-status" className="sm:w-56">
            <select
              id="catalog-status"
              className={selectClass}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="todos">Todos os produtos</option>
              <option value="disponiveis">Disponíveis</option>
              <option value="indisponiveis">Indisponíveis</option>
            </select>
          </FilterField>
        </Toolbar>
        <DataTable
          caption="Produtos do catálogo"
          rows={filtered}
          rowKey={(p) => p.id}
          empty={
            products.length === 0 ? "Nenhum produto cadastrado." : "Nenhum produto encontrado."
          }
          columns={[
            {
              key: "produto",
              header: "Produto",
              bare: true,
              cell: (p) => <span className="font-medium">{p.name}</span>,
            },
            { key: "marca", header: "Marca", cell: (p) => p.brand || "—" },
            { key: "embalagem", header: "Embalagem", cell: (p) => p.package || "—" },
            {
              key: "situacao",
              header: "Situação",
              cell: (p) => <StatusTag>{p.available ? "Disponível" : "Indisponível"}</StatusTag>,
            },
            {
              key: "preco",
              header: "Preço",
              align: "right",
              cell: (p) => (
                <>
                  <span className="font-medium tabular-nums">
                    {formatBRL(Number(p.unit_price))}
                  </span>
                  <span className="text-muted-foreground"> / {p.unit}</span>
                </>
              ),
            },
            ...(canEdit
              ? [
                  {
                    key: "acoes",
                    header: "Ações",
                    bare: true,
                    align: "right" as const,
                    cell: (p: CompanyProduct) => (
                      <RowActions>
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={`Editar ${p.name}`}
                          title="Editar produto"
                          onClick={() => setEditor({ product: p })}
                        >
                          <Pencil aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={`Excluir ${p.name}`}
                          title="Excluir produto"
                          onClick={() => setRemoving(p)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </RowActions>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </div>
      <Dialog
        open={Boolean(editor)}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editor?.product ? "Editar produto" : "Adicionar produto"}</DialogTitle>
            <DialogDescription>{companyName}</DialogDescription>
          </DialogHeader>
          {editor ? (
            <ProductEditor
              companyId={companyId}
              product={editor.product}
              references={references}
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
            <DialogTitle>Excluir produto?</DialogTitle>
            <DialogDescription>
              {removing?.name}. Propostas e pedidos anteriores não serão alterados.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={remove.isPending} onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (removing) remove.mutate(removing);
              }}
            >
              Excluir produto
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
