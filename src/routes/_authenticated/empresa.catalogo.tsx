import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ProductEditor, type CompanyProduct } from "@/components/catalog/ProductEditor";
import { selectClass } from "@/components/fields";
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
  const { data: memberships } = useSuspenseQuery(myCompaniesQuery);
  const [selected, setSelected] = useState("");
  const companies = memberships
    .flatMap((m) => (m.companies ? [m.companies] : []))
    .filter((c, i, all) => all.findIndex((a) => a.id === c.id) === i);
  const company = companies.find((c) => c.id === selected) ?? companies[0];
  if (!company)
    return (
      <div>
        <h1 className="text-3xl font-bold">Catálogo comercial</h1>
        <Button asChild className="mt-6">
          <Link to="/empresa">Cadastrar empresa</Link>
        </Button>
      </div>
    );
  return (
    <div className="space-y-6">
      <Link to="/empresa" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
        <ArrowLeft className="size-4" />
        Voltar à empresa
      </Link>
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
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
        <div>
          <p className="text-sm text-muted-foreground">{companyName}</p>
          <h1 className="mt-1 text-3xl font-bold">Catálogo comercial</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {products.length} produtos · {products.filter((p) => p.available).length} disponíveis
          </p>
        </div>
        {canEdit ? (
          <Button onClick={() => setEditor({ product: null })}>
            <Plus aria-hidden="true" />
            Adicionar produto
          </Button>
        ) : null}
      </header>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="absolute top-3 left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Buscar produtos"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar produto, marca ou embalagem"
          />
        </div>
        <select
          aria-label="Filtrar disponibilidade"
          className={`${selectClass} sm:w-52`}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="todos">Todos os produtos</option>
          <option value="disponiveis">Disponíveis</option>
          <option value="indisponiveis">Indisponíveis</option>
        </select>
      </div>
      {filtered.length === 0 ? (
        <div className="py-14 text-center text-muted-foreground">
          {products.length === 0 ? "Nenhum produto cadastrado." : "Nenhum produto encontrado."}
        </div>
      ) : (
        <ul className="mt-5 divide-y border-y">
          {filtered.map((p) => (
            <li
              key={p.id}
              className="grid gap-4 py-5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center"
            >
              <div className="min-w-0">
                <h2 className="break-words font-semibold">{p.name}</h2>
                <p className="mt-1 break-words text-sm text-muted-foreground">
                  {[p.brand, p.package].filter(Boolean).join(" · ") || "—"}
                </p>
                <p
                  className={`mt-2 text-sm ${p.available ? "text-primary" : "text-muted-foreground"}`}
                >
                  {p.available ? "Disponível" : "Indisponível"}
                </p>
              </div>
              <p className="font-semibold">
                {formatBRL(Number(p.unit_price))}
                <span className="text-sm font-normal text-muted-foreground"> / {p.unit}</span>
              </p>
              {canEdit ? (
                <div className="flex gap-2">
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
                    variant="ghost"
                    aria-label={`Excluir ${p.name}`}
                    title="Excluir produto"
                    onClick={() => setRemoving(p)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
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
