import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Pencil, Plus, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { PropertyEditor, type Property } from "@/components/properties/PropertyEditor";
import { RouteError, RouteNotFound } from "@/components/RouteStates";
import {
  DataTable,
  FilterField,
  PageHeader,
  RowActions,
  Toolbar,
  recordCount,
} from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readPropertyFile, type ImportedProperty } from "@/lib/properties";
import { propertiesQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/produtor/propriedades")({
  head: () => ({
    meta: [
      { title: "Minhas propriedades — WeFarm" },
      {
        name: "description",
        content:
          "Cadastre propriedades rurais e revise pontos e contornos importados de KML ou KMZ para suas entregas.",
      },
      { property: "og:title", content: "Minhas propriedades — WeFarm" },
      {
        property: "og:description",
        content: "Propriedades e destinos de entrega do produtor na WeFarm.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(propertiesQuery),
  component: PropertiesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Editor =
  | { kind: "new" }
  | { kind: "edit"; property: Property }
  | { kind: "import"; index: number; property: ImportedProperty };

function PropertiesPage() {
  const { data: properties } = useSuspenseQuery(propertiesQuery);
  const fileInput = useRef<HTMLInputElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [imported, setImported] = useState<ImportedProperty[]>([]);
  const [saved, setSaved] = useState<number[]>([]);
  const [filename, setFilename] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const visible = properties.filter((p) =>
    `${p.name} ${p.city} ${p.state}`
      .toLocaleLowerCase("pt-BR")
      .includes(search.toLocaleLowerCase("pt-BR")),
  );

  async function importFile(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const results = await readPropertyFile(file);
      setImported(results);
      setSaved([]);
      setFilename(file.name);
      setEditor(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível ler o arquivo.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  function closeEditor() {
    if (editor?.kind === "import") setSaved((previous) => [...previous, editor.index]);
    setEditor(null);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        trail={[{ label: "Compras", to: "/produtor" }, { label: "Propriedades" }]}
        title="Minhas propriedades"
        summary={`${properties.length} ${
          properties.length === 1 ? "propriedade cadastrada" : "propriedades cadastradas"
        }`}
        actions={
          <>
            <Button
              variant="outline"
              disabled={busy || Boolean(editor)}
              onClick={() => fileInput.current?.click()}
            >
              <Upload />
              {busy ? "Lendo arquivo…" : "Importar KML/KMZ"}
            </Button>
            <Button disabled={Boolean(editor)} onClick={() => setEditor({ kind: "new" })}>
              <Plus />
              Nova propriedade
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".kml,.kmz"
              className="hidden"
              aria-label="Arquivo de propriedades"
              onChange={(e) => void importFile(e.target.files?.[0])}
            />
          </>
        }
      />
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {imported.length ? (
        <section className="border-b pb-6" aria-labelledby="importacao">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="importacao" className="text-lg font-semibold">
                Propriedades do arquivo
              </h2>
              <p className="mt-1 break-all text-sm text-muted-foreground">
                {filename} · {saved.length} de {imported.length} salvas
              </p>
            </div>
            <Button
              variant="outline"
              disabled={Boolean(editor)}
              onClick={() => {
                setImported([]);
                setSaved([]);
              }}
            >
              Encerrar revisão
            </Button>
          </div>
          <ul className="mt-4 divide-y">
            {imported.map((property, index) => (
              <li key={index} className="flex items-center justify-between gap-4 py-3">
                <span className="min-w-0 break-words font-medium">{property.name}</span>
                {saved.includes(index) ? (
                  <span className="flex shrink-0 items-center gap-2 text-sm text-primary">
                    <Check className="size-4" />
                    Salva
                  </span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={Boolean(editor)}
                    onClick={() => setEditor({ kind: "import", index, property })}
                  >
                    Revisar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className={editor ? "grid gap-8 lg:grid-cols-2" : ""}>
        <section className="min-w-0" aria-labelledby="propriedades-salvas">
          <h2 id="propriedades-salvas" className="sr-only">
            Propriedades cadastradas
          </h2>
          <div className="space-y-3">
            <Toolbar count={recordCount(visible.length, properties.length)}>
              <FilterField
                label="Pesquisar"
                htmlFor="property-search"
                className="sm:max-w-xl sm:flex-1"
              >
                <Input
                  id="property-search"
                  type="search"
                  placeholder="Nome ou município"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </FilterField>
            </Toolbar>
            <DataTable
              caption="Propriedades cadastradas"
              rows={visible}
              rowKey={(property) => property.id}
              empty={
                properties.length
                  ? "Nenhuma propriedade encontrada."
                  : "Você ainda não tem propriedades cadastradas."
              }
              columns={[
                {
                  key: "nome",
                  header: "Propriedade",
                  bare: true,
                  cell: (property) => <span className="font-medium">{property.name}</span>,
                },
                {
                  key: "municipio",
                  header: "Município",
                  cell: (property) => `${property.city}/${property.state}`,
                },
                {
                  key: "endereco",
                  header: "Endereço",
                  className: "md:max-w-xs",
                  cell: (property) =>
                    property.address || property.reference ? (
                      <>
                        {property.address ? (
                          <span className="block whitespace-pre-wrap">{property.address}</span>
                        ) : null}
                        {property.reference ? (
                          <span className="block text-xs whitespace-pre-wrap text-muted-foreground">
                            {property.reference}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      "—"
                    ),
                },
                {
                  key: "local",
                  header: "Coordenadas",
                  cell: (property) => (
                    <>
                      <span className="tabular-nums">
                        {property.latitude !== null && property.longitude !== null
                          ? `${property.latitude.toFixed(6)}, ${property.longitude.toFixed(6)}`
                          : "—"}
                      </span>
                      {property.source_filename ? (
                        <span className="block text-xs break-all text-muted-foreground">
                          Origem: {property.source_filename}
                        </span>
                      ) : null}
                    </>
                  ),
                },
                {
                  key: "acoes",
                  header: "Ações",
                  bare: true,
                  align: "right",
                  cell: (property) => (
                    <RowActions>
                      <Button
                        variant="outline"
                        size="icon"
                        disabled={Boolean(editor)}
                        title={`Editar ${property.name}`}
                        aria-label={`Editar ${property.name}`}
                        onClick={() => setEditor({ kind: "edit", property })}
                      >
                        <Pencil />
                      </Button>
                    </RowActions>
                  ),
                },
              ]}
            />
          </div>
        </section>
        {editor ? (
          <PropertyEditor
            key={
              editor.kind === "edit"
                ? editor.property.id
                : editor.kind === "import"
                  ? `import-${editor.index}`
                  : "new"
            }
            {...(editor.kind === "edit"
              ? { property: editor.property }
              : editor.kind === "import"
                ? { imported: editor.property, filename }
                : {})}
            onClose={() => setEditor(null)}
            onSaved={closeEditor}
          />
        ) : null}
      </div>
    </div>
  );
}
